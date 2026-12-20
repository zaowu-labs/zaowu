import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { afterEach, describe, expect, it } from 'vitest';
import { prepareWorkbook } from './workbook-archive';
import {
  analyzeData,
  cleanData,
  inferDataSchema,
  inspectData,
  listSheets,
  sampleData,
} from './index';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
const file = async (name: string, content: string | Buffer): Promise<string> => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-data-real-'));
  roots.push(root);
  const target = path.join(root, name);
  await writeFile(target, content);
  return target;
};

describe('real bounded data inputs', () => {
  it('keeps first-seen examples while profiling later mixed and missing cells', async () => {
    const input = await file('late.csv', 'id,x\n1,1\n2,2\n3,3\n4,1\n5,text\n6,\n');
    const schema = await inferDataSchema(input);
    expect(schema.columns[1]).toEqual({
      column: 'x',
      index: 1,
      type: 'mixed',
      nullable: true,
      examples: ['1', '2', '3'],
    });
  });
  it('reports missing and rejected numeric cells from a multi-sheet XLSX', async () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([['Ignored'], ['value']]),
      'Intro'
    );
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([
        ['name', 'amount'],
        ['A', 10],
        ['B', null],
        ['C', '20kg'],
        ['D', 30],
      ]),
      '销售'
    );
    const target = await file(
      'sales.xlsx',
      XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' })
    );
    await expect(analyzeData(target, { sheet: '销售' })).resolves.toMatchObject({
      numericColumns: [
        { column: 'amount', count: 2, average: 20, missingCount: 1, nonNumericCount: 1 },
      ],
    });
    await expect(inspectData(target, { sheet: '销售' })).resolves.toMatchObject({
      rowCount: 4,
      missingByColumn: { amount: 1 },
    });
    await expect(inferDataSchema(target, { sheet: '销售' })).resolves.toMatchObject({
      columns: [{ column: 'name' }, { column: 'amount', nullable: true, type: 'mixed' }],
    });
  });

  it('rejects a forged huge worksheet dimension before enumerating sparse cells', async () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['name'], ['A']]), 'Sheet1');
    const zip = await JSZip.loadAsync(XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }));
    const xml = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    zip.file(
      'xl/worksheets/sheet1.xml',
      xml.replace(/<dimension ref="[^"]+"\/>/, '<dimension ref="A1:XFD1048576"/>')
    );
    const target = await file('sparse.xlsx', await zip.generateAsync({ type: 'nodebuffer' }));
    await expect(inspectData(target)).rejects.toMatchObject({ code: 'DATA_INPUT_TOO_LARGE' });
  });

  it('selects worksheet names exactly as listed and reports trimmed XLSX cells', async () => {
    const workbook = XLSX.utils.book_new();
    for (const name of ['Sales', ' Sales ']) {
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([[' id '], [name]]), name);
    }
    const target = await file(
      'names.xlsx',
      XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' })
    );
    const { sheets } = await listSheets(target);
    expect(sheets).toEqual(['Sales', ' Sales ']);
    await expect(cleanData(target, { sheet: sheets[1] })).resolves.toMatchObject({
      sheetName: ' Sales ',
      trimmedCells: 2,
      content: 'id\nSales\n',
    });
    await expect(sampleData(target, { sheet: 'toString' })).rejects.toMatchObject({
      code: 'DATA_SHEET_NOT_FOUND',
    });
  });

  it('stops a highly compressed workbook at the actual inflation budget', async () => {
    const zip = new JSZip();
    zip.file('oversized.xml', 'a'.repeat(64 * 1024 * 1024 + 1));
    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 1 },
    });
    await expect(prepareWorkbook(buffer, 'large.xlsx')).rejects.toMatchObject({
      code: 'DATA_INPUT_TOO_LARGE',
    });
  }, 20_000);

  it('preserves values under unnamed extra CSV columns', async () => {
    const target = await file('extra.csv', 'name\nA,10,yes\n');
    expect((await sampleData(target)).rows).toEqual([
      { name: 'A', column_2: '10', column_3: 'yes' },
    ]);
  });

  it('keeps nested JSON values instead of replacing them with [object Object]', async () => {
    const target = await file('nested.json', '[{"nested":{"a":1},"list":[1,2]}]');
    expect((await sampleData(target)).rows).toEqual([{ nested: '{"a":1}', list: '[1,2]' }]);
  });

  it.each(['null', '42', '[1,2]', '[{"a":1},null]'])(
    'rejects unsupported JSON table shape %s',
    async (content) => {
      const target = await file('invalid.json', content);
      await expect(inspectData(target)).rejects.toMatchObject({
        code: 'DATA_READ_FAILED',
        fix: expect.stringContaining('records'),
      });
    }
  );

  it('rejects unclosed CSV quotes instead of silently merging rows', async () => {
    const target = await file('invalid.csv', 'name,amount\n"A,10\nB,20\n');
    await expect(inspectData(target)).rejects.toMatchObject({
      code: 'DATA_READ_FAILED',
      message: expect.stringContaining('unclosed'),
    });
  });

  it('rejects oversized files and wide tables', async () => {
    const target = await file('large.csv', '');
    const handle = await open(target, 'w');
    try {
      await handle.truncate(20 * 1024 * 1024 + 1);
    } finally {
      await handle.close();
    }
    await expect(inspectData(target)).rejects.toMatchObject({ code: 'DATA_INPUT_TOO_LARGE' });
    const wide = await file('wide.tsv', Array(1_025).fill('x').join('\t'));
    await expect(inspectData(wide)).rejects.toMatchObject({ code: 'DATA_INPUT_TOO_LARGE' });
  });

  it('computes a finite average when ordinary summation would overflow', async () => {
    const target = await file('extreme.csv', 'value\n1e308\n1e308\n1e999\n');
    expect((await analyzeData(target)).numericColumns[0]).toMatchObject({
      average: 1e308,
      count: 2,
      nonNumericCount: 1,
    });
  });

  it.each([
    [[Number.MAX_VALUE, Number.MAX_VALUE, Number.MAX_VALUE], Number.MAX_VALUE],
    [[Number.MAX_VALUE, Number.MAX_VALUE, -Number.MAX_VALUE], Number.MAX_VALUE / 3],
    [[Number.MAX_VALUE, -Number.MAX_VALUE, 4 * Number.MIN_VALUE], Number.MIN_VALUE],
    [[Number.MIN_VALUE, Number.MIN_VALUE, 0], Number.MIN_VALUE],
    [[1e16, 1, -1e16], 1 / 3],
  ] as const)('keeps the numeric average of %j representable', async (values, expected) => {
    const target = await file('mean.csv', 'value\n' + values.join('\n'));
    expect((await analyzeData(target)).numericColumns[0].average).toBe(expected);
  });
});

it('lets readers sample, classify and export formatted spreadsheet cells', async () => {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ['order', 'day', 'rate'],
    [7, 46023, 0.125],
  ]);
  sheet.A2.z = '00000';
  sheet.B2.z = 'yyyy-mm-dd';
  sheet.C2.z = '0.0%';
  XLSX.utils.book_append_sheet(workbook, sheet, 'Orders');
  const input = await file(
    'orders.xlsx',
    XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' })
  );
  const options = { displayValues: true };
  expect(await sampleData(input)).toMatchObject({ cellMode: 'stored', rows: [{ order: '7' }] });
  expect((await sampleData(input, options)).cellMode).toBe('display');
  expect((await sampleData(input, options)).rows[0]).toEqual({
    order: '00007',
    day: '2026-01-01',
    rate: '12.5%',
  });
  expect((await inferDataSchema(input, options)).columns.map((c) => c.type)).toEqual([
    'string',
    'date',
    'percent',
  ]);
  expect((await cleanData(input, options)).content).toContain('00007,2026-01-01,12.5%');
  expect((await analyzeData(input, options)).numericColumns).toEqual([]);
  const csv = await file('orders.csv', 'order\n7\n');
  await expect(inspectData(csv, options)).rejects.toMatchObject({ code: 'OPTION_VALUE_INVALID' });
});

async function workbookParts() {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      ['id', 'reading'],
      ['样例🌟�', 42],
    ]),
    '结果'
  );
  return JSZip.loadAsync(XLSX.write(book, { type: 'buffer', bookType: 'xlsx', bookSST: true }));
}
it.each(['le', 'be'])(
  'preserves UTF-16%s names, shared strings and worksheet rows',
  async (order) => {
    const zip = await workbookParts();
    for (const part of ['xl/workbook.xml', 'xl/sharedStrings.xml', 'xl/worksheets/sheet1.xml']) {
      const xml = (await zip.file(part)!.async('text')).replace(
        /encoding="UTF-8"/i,
        'encoding="UTF-16"'
      );
      const bytes = Buffer.from('\ufeff' + xml, 'utf16le');
      zip.file(part, order === 'le' ? bytes : bytes.swap16());
    }
    zip.file('xl/media/image.png', Buffer.from([0xff, 0, 0xfe]));
    const path = await file('unicode.xlsx', await zip.generateAsync({ type: 'nodebuffer' }));
    expect((await listSheets(path)).sheets).toEqual(['结果']);
    expect((await sampleData(path)).rows).toEqual([{ id: '样例🌟�', reading: '42' }]);
  }
);
it.each(['xl/worksheets/sheet1.xml', 'xl/sharedStrings.xml', 'xl/_rels/workbook.xml.rels'])(
  'fails closed on invalid bytes in %s',
  async (part) => {
    const zip = await workbookParts();
    const data = await zip.file(part)!.async('nodebuffer');
    zip.file(part, Buffer.concat([data, Buffer.from([0xc2])]));
    const path = await file('invalid.xlsx', await zip.generateAsync({ type: 'nodebuffer' }));
    await expect(sampleData(path, { rows: 1 })).rejects.toMatchObject({
      code: 'DATA_READ_FAILED',
      why: expect.stringContaining(part),
      fix: expect.stringContaining('UTF-8'),
    });
  }
);

it('checks XML text across the archive before listing or selecting sheets', async () => {
  const book = XLSX.utils.book_new();
  for (const name of ['First', 'Second'])
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['id'], ['A']]), name);
  const zip = await JSZip.loadAsync(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
  const original = await zip.generateAsync({ type: 'nodebuffer' });
  expect(await prepareWorkbook(original, 'valid.xlsx')).toBe(original);
  const name = 'xl/worksheets/sheet2.xml';
  zip.file(name, (await zip.file(name)!.async('text')).replace('>A<', '>A\u000b<'));
  const path = await file('second.xlsx', await zip.generateAsync({ type: 'nodebuffer' }));
  for (const check of [() => listSheets(path), () => sampleData(path, { sheet: 'First' })]) {
    await expect(check()).rejects.toMatchObject({ code: 'DATA_READ_FAILED' });
  }
});

it('does not print arbitrary archive entry names when diagnosing a bad workbook', async () => {
  const zip = await workbookParts();
  zip.file('customXml/internal-notes.xml', Buffer.from([0xff]));
  const path = await file('damaged.xlsx', await zip.generateAsync({ type: 'nodebuffer' }));
  await expect(sampleData(path)).rejects.toMatchObject({
    code: 'DATA_READ_FAILED',
    why: expect.stringMatching(/^(?!.*internal-notes).*damaged\.xlsx/),
  });
});

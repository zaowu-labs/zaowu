import { it, expect, beforeEach, afterEach } from 'vitest';
import JSZip from 'jszip';
import { mkdtemp, readdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import {
  compareData,
  cleanData,
  analyzeData,
  inspectData,
  inferDataSchema,
  sampleData,
} from './index.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'zw-cell-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});
async function input(
  name: string,
  cell: Partial<XLSX.CellObject>,
  address = 'D6',
  headers = ['id', 'n']
) {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(sheet, [headers, [], ['001', 1]], { origin: 'C4' });
  sheet['!ref'] = 'C4:D6';
  sheet[address] = cell;
  XLSX.utils.book_append_sheet(book, sheet, 'Run');
  const filePath = join(dir, name + '.xlsx');
  await writeFile(filePath, XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
  return { filePath };
}
it('refuses false equality and lossy cleaning while keeping an address for inspection', async () => {
  const a = await input('a', { t: 'n', f: '1+1' }),
    b = await input('b', { t: 'n', f: '1+2' });
  const expected = {
    formulas: 1,
    uncached: 1,
    errors: 0,
    examples: [{ address: 'D6', kind: 'uncached' }],
  };
  for (const report of [
    await inspectData(a.filePath),
    await sampleData(a.filePath),
    await analyzeData(a.filePath),
    await inferDataSchema(a.filePath),
  ]) {
    expect(report).toMatchObject({ cellEvidence: expected });
    expect(JSON.stringify(report)).not.toContain('1+1');
  }
  await expect(compareData(a, b, 'id')).rejects.toMatchObject({
    code: 'DATA_READ_FAILED',
    why: expect.stringContaining('D6'),
  });
  await expect(
    cleanData(a.filePath, { outputPath: join(dir, 'bad.csv'), yes: true })
  ).rejects.toMatchObject({ code: 'DATA_READ_FAILED' });
  expect(await readdir(dir)).not.toContain('bad.csv');
  const r = await compareData(a, b, 'id', { formulas: true });
  expect(r).toMatchObject({
    formulas: true,
    identical: false,
    counts: { changedCells: 1 },
    examples: {
      changed: [
        {
          cells: [
            {
              before: '=1+1',
              after: '=1+2',
              beforeFormula: true,
              afterFormula: true,
              beforeColumn: 4,
            },
          ],
        },
      ],
    },
  });
});
it('distinguishes cached zero, changed calculations and equal text entered as a literal', async () => {
  const a = await input('a', { t: 'n', f: '1-1', v: 0 }),
    b = await input('b', { t: 'n', f: '2-2', v: 0 });
  const c = await input('c', { t: 's', v: '=1-1' });
  expect(await compareData(a, b, 'id')).toMatchObject({
    identical: true,
    baseline: { cellEvidence: { formulas: 1, uncached: 0 } },
  });
  expect((await compareData(a, b, 'id', { formulas: true })).identical).toBe(false);
  const cell = (await compareData(a, c, 'id', { formulas: true })).examples.changed[0].cells[0];
  expect(cell).toMatchObject({
    before: '=1-1',
    after: '=1-1',
    beforeFormula: true,
    afterFormula: false,
  });
  const d = await input('d', { t: 'n', f: '1-1', v: 8 });
  expect((await compareData(a, d, 'id', { formulas: true })).identical).toBe(true);
  expect((await compareData(a, d, 'id')).identical).toBe(false);
});
it('reports errors, including #NULL!, without inventing a text value', async () => {
  for (const v of [0, 23]) {
    const a = await input('a', { t: 'e', v });
    const data = await sampleData(a.filePath);
    expect(data).toMatchObject({
      rows: [{ id: '001', n: '' }],
      cellEvidence: { errors: 1, examples: [{ address: 'D6', kind: 'error' }] },
    });
    await expect(compareData(a, a, 'id', { formulas: true })).rejects.toMatchObject({
      code: 'DATA_READ_FAILED',
    });
  }
});
it('requires literal headers and keys to align expressions', async () => {
  for (const cell of ['C4', 'D4', 'C6']) {
    const a = await input('a', { t: 's', f: '"id"', v: 'id' }, cell);
    await expect(compareData(a, a, 'id', { formulas: true })).rejects.toMatchObject({
      code: 'DATA_READ_FAILED',
      why: expect.stringContaining(cell),
    });
  }
});

it('rejects a formula in any component of a composite key and locates its worksheet cell', async () => {
  const a = await input('calc', { t: 'n', f: '1+2', v: 3 });
  const b = await input('literal', { t: 'n', v: 3 });
  for (const keys of [
    ['id', 'n'],
    ['n', 'id'],
  ]) {
    await expect(compareData(b, a, keys, { formulas: true })).rejects.toMatchObject({
      code: 'DATA_READ_FAILED',
      why: expect.stringContaining('D6'),
    });
    expect((await compareData(b, a, keys)).identical).toBe(true);
  }
});

it('retains the final column when an OOXML producer leaves an empty numeric cache', async () => {
  const src = await input('source', { t: 'n', f: '2+1' });
  const archive = await JSZip.loadAsync(await readFile(src.filePath));
  const sheet = 'xl/worksheets/sheet1.xml';
  const xml = await archive.file(sheet)!.async('string');
  const withEmptyValue = xml.replace(
    /<c r="D6"[^>]*>.*?<\/c>/,
    '<c r="D6" t="n"><f>2-1</f><v></v></c>'
  );
  expect(withEmptyValue).not.toBe(xml);
  archive.file(sheet, withEmptyValue);
  const other = { filePath: join(dir, 'other.xlsx') };
  await writeFile(other.filePath, await archive.generateAsync({ type: 'nodebuffer' }));
  const sample = await sampleData(other.filePath);
  expect(sample).toMatchObject({ rows: [{ id: '001', n: '' }], cellEvidence: { uncached: 1 } });
  expect(await compareData(src, other, 'id', { formulas: true })).toMatchObject({
    examples: {
      changed: [
        {
          cells: [{ before: '=2+1', after: '=2-1', afterColumn: 4 }],
          after: { location: { row: 6 } },
        },
      ],
    },
  });
});

it('distinguishes an error result from an uncached formula and refuses array edits', async () => {
  const a = await input('a', { t: 'e', v: 7, f: '1/0' });
  const b = await input('b', { t: 'n', v: 0, f: '0/1' });
  expect(await inspectData(a.filePath)).toMatchObject({
    cellEvidence: { formulas: 1, uncached: 0, errors: 1 },
  });
  await expect(compareData(a, b, 'id')).rejects.toMatchObject({ code: 'DATA_READ_FAILED' });
  expect((await compareData(a, b, 'id', { formulas: true })).counts.changed).toBe(1);
  const c = await input('array', { t: 'n', v: 2, f: 'SUM(C6:C6)', F: 'D6:D6' });
  await expect(compareData(c, b, 'id', { formulas: true })).rejects.toMatchObject({
    code: 'DATA_READ_FAILED',
    why: expect.stringContaining('independent formula'),
  });
});

it('uses revision headers to enforce literal mapped keys and preserve formula coordinates', async () => {
  const a = await input('original', { t: 'n', f: '1+2' });
  const headers = ['serial', 'total'];
  const b = await input('after', { t: 'n', f: '1+4' }, 'D6', headers);
  const options = {
    formulas: true,
    mapColumns: [
      { before: 'id', after: 'serial' },
      { before: 'n', after: 'total' },
    ],
  };
  const result = await compareData(a, b, 'id', options);
  expect(result.examples.changed[0].cells).toEqual([
    {
      before: '=1+2',
      after: '=1+4',
      column: 'n',
      beforeColumn: 4,
      afterColumn: 4,
      beforeFormula: true,
      afterFormula: true,
    },
  ]);
  const bad = await input('bad', { t: 'n', f: '1+1', v: 2 }, 'C6', headers);
  await expect(compareData(a, bad, 'id', options)).rejects.toMatchObject({
    code: 'DATA_READ_FAILED',
    why: expect.stringContaining('C6'),
  });
});

it('distinguishes unavailable filter cells from blanks at an offset on a sheet', async () => {
  for (const cell of [
    { t: 'n', f: '1+1' },
    { t: 'e', v: 7 },
  ] as const) {
    const { filePath } = await input('filter', cell);
    await expect(
      analyzeData(filePath, { where: [{ column: 'n', value: '' }] })
    ).rejects.toMatchObject({ code: 'DATA_READ_FAILED', why: expect.stringContaining('D6') });
    const result = await analyzeData(filePath, {
      where: [{ column: 'id', value: '001' }],
      trace: true,
    });
    expect(result.cellEvidence?.examples[0].address).toBe('D6');
    expect(result.filter?.examples[0].location).toEqual({ kind: 'sheet', row: 6 });
  }
  const { filePath } = await input('formatted', { t: 'n', v: 5, z: '000' });
  const where = [{ column: 'n', value: '005' }];
  await expect(analyzeData(filePath, { where })).rejects.toMatchObject({
    code: 'OPTION_VALUE_INVALID',
  });
  expect((await analyzeData(filePath, { where, displayValues: true })).filter?.matchedRecords).toBe(
    1
  );
});

it('rejects only filters touching merged ranges, accounting for worksheet offsets', async () => {
  const file = join(dir, 'groups.xlsx');
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(
    sheet,
    [
      ['series', 'run', 'n'],
      ['A', '01', 10],
      ['', '02', 14],
      ['B', '03', 30],
    ],
    { origin: 'C4' }
  );
  sheet['!ref'] = 'C4:E7';
  sheet['!merges'] = [XLSX.utils.decode_range('C5:C6')];
  XLSX.utils.book_append_sheet(wb, sheet, 'Readings');
  await writeFile(file, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  await expect(analyzeData(file, { metric: 'n', weight: 'series' })).rejects.toMatchObject({
    code: 'DATA_READ_FAILED',
    why: expect.stringContaining('row 5'),
  });
  for (const value of ['A', ''])
    await expect(analyzeData(file, { where: [{ column: 'series', value }] })).rejects.toMatchObject(
      { code: 'DATA_READ_FAILED', why: expect.stringContaining('row 5') }
    );
  const selected = await analyzeData(file, {
    metric: 'n',
    where: [{ column: 'run', value: '02' }],
    trace: true,
  });
  expect(selected.numericColumns[0].average).toBe(14);
  expect(selected.filter?.examples).toEqual([{ record: 2, location: { kind: 'sheet', row: 6 } }]);
  expect((await analyzeData(file)).quality.recordCount).toBe(3);
});

it('does not treat unresolved workbook weights as missing sample sizes', async () => {
  for (const cell of [
    { t: 'n' as const, f: '1+1' },
    { t: 'e' as const, v: 7 },
  ]) {
    const { filePath } = await input('weight', cell);
    await expect(analyzeData(filePath, { metric: 'id', weight: 'n' })).rejects.toMatchObject({
      code: 'DATA_READ_FAILED',
      why: expect.stringContaining('D6'),
    });
  }
});

it.each([
  { t: 'n', f: '1+1' },
  { t: 'e', v: 7 },
] as XLSX.CellObject[])('preserves a row whose only reading is unavailable ($t)', async (cell) => {
  const file = join(dir, 'measurements.xlsx');
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(sheet, [['series', 'signal'], ['A', 1], [], [], [null, 2], [null, 3]], {
    origin: 'C4',
  });
  sheet['!ref'] = 'C4:D9';
  sheet.D7 = cell;
  sheet['!merges'] = [XLSX.utils.decode_range('C5:C9')];
  XLSX.utils.book_append_sheet(book, sheet, 'Measurements');
  await writeFile(file, XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
  expect(await inspectData(file)).toMatchObject({ rowCount: 4, missingByColumn: { signal: 1 } });
  expect((await sampleData(file, { rows: 2 })).rows[1]).toEqual({ series: '', signal: '' });
  const selection = { metric: 'signal', trace: true, sequence: true };
  for (const result of [
    await analyzeData(file, selection),
    await analyzeData(file, {
      ...selection,
      where: [{ column: 'series', value: 'A' }],
      fillMerged: 'series',
    }),
  ]) {
    expect(result.quality.recordCount).toBe(4);
    expect(result.sequence).toMatchObject({
      observations: 3,
      adjacentPairs: 1,
      lag1: null,
      reason: 'gaps',
    });
    expect(result.trace?.items[0]).toMatchObject({
      record: 2,
      reason: 'missing',
      location: { kind: 'sheet', row: 7, column: 4 },
    });
    if (result.filter) expect(result.mergedCells?.filledRecords).toBe(3);
  }
});

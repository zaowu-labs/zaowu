import { afterEach, beforeEach, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as XLSX from 'xlsx';
import {
  analyzeData,
  cleanData,
  compareData,
  inspectData,
  inferDataSchema,
  sampleData,
} from './index.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'zw-headings-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const headerRows = 2;
const expected = ['batch', 'run', 'phase / start', 'phase / end'];
async function book(name: string, edit?: (sheet: XLSX.WorkSheet) => void) {
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(
    sheet,
    [
      ['batch', 'run', 'phase', null],
      [null, null, 'start', 'end'],
      ['A', '01', 1, 10],
      [],
      [null, '02', 2, 20],
      ['B', '03', 3, 30],
    ],
    { origin: 'AA4' }
  );
  sheet['!ref'] = 'AA4:AD9';
  sheet['!merges'] = ['AA4:AA5', 'AB4:AB5', 'AC4:AD4', 'AA6:AA8'].map((r) =>
    XLSX.utils.decode_range(r)
  );
  edit?.(sheet);
  XLSX.utils.book_append_sheet(wb, sheet, 'Records');
  const filePath = join(dir, name + '.xlsx');
  await writeFile(filePath, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  return { filePath, headerRows };
}

it('carries projected names through every worksheet reader and keeps blank rows distinct', async () => {
  const input = await book('groups');
  const { filePath } = input;
  const options = { headerRows };
  expect(await inspectData(filePath)).toMatchObject({ mergedHeader: 'AA4:AA5', rowCount: 4 });
  const shape = await inspectData(filePath, options);
  expect(shape).toMatchObject({
    headerRows,
    columns: expected,
    rowCount: 3,
    headerGrid: [
      ['batch', 'run', 'phase', ''],
      ['', '', 'start', 'end'],
    ],
  });
  expect(shape).not.toHaveProperty('mergedHeader');
  const sample = await sampleData(filePath, { ...options, rows: 2 });
  expect(sample).toMatchObject({ headerRows, rowCount: 2, columns: expected });
  expect(sample.rows[1]).toEqual({
    batch: '',
    run: '02',
    'phase / start': '2',
    'phase / end': '20',
  });
  const schema = await inferDataSchema(filePath, options);
  expect(schema.headerRows).toBe(2);
  expect(schema.columns.map((c) => c.column)).toEqual(expected);
  const clean = await cleanData(filePath, options);
  expect(clean.removedEmptyRows).toBe(1);
  expect(clean.content).toBe(
    'batch,run,phase / start,phase / end\nA,01,1,10\n,02,2,20\nB,03,3,30\n'
  );
  expect(
    await analyzeData(filePath, {
      ...options,
      metric: expected[3],
      groupBy: 'batch',
      fillMerged: 'batch',
      where: [{ column: 'batch', value: 'A' }],
      trace: true,
    })
  ).toMatchObject({
    headerRows,
    mergedCells: { filledRecords: 1, first: { column: 27, row: 6 } },
    numericColumns: [{ count: 2, average: 15 }],
    filter: {
      examples: [
        { record: 1, location: { row: 6 } },
        { record: 2, location: { row: 8 } },
      ],
    },
  });
});

it('reads stored calendar dates after headings and reports the physical row of an exception', async () => {
  const { filePath } = await book('calendar', (sheet) => {
    for (const [i, row] of [6, 8, 9].entries())
      sheet['AB' + row] = { t: 'n', v: 46023 + i, z: 'yyyy-mm-dd' };
    sheet.AD8 = { t: 's', v: 'pending' };
  });
  const result = await analyzeData(filePath, {
    headerRows,
    trend: 'run',
    metric: expected[3],
    trace: true,
  });
  expect(result.trend?.points.map((p) => p.key)).toEqual(['2026-01-01', '2026-01-03']);
  expect(result.trace?.items[0]).toMatchObject({
    record: 2,
    location: { kind: 'sheet', row: 8, column: 30 },
  });
});

it('compares formula expressions at physical positions and enforces renamed key columns', async () => {
  const key = expected[2];
  const a = await book('a', (s) => {
    s.AD8 = { t: 'n', f: 'AC8+1' };
  });
  const b = await book('b', (s) => {
    s.AC5 = { t: 's', v: 'initial' };
    s.AD8 = { t: 'n', f: 'AC8+2' };
  });
  const options = { formulas: true, mapColumns: [{ before: key, after: 'phase / initial' }] };
  const report = await compareData(a, b, key, options);
  expect(report.examples.changed[0]).toMatchObject({
    before: { record: 2, location: { row: 8 } },
    after: { record: 2, location: { row: 8 } },
    cells: [
      {
        column: expected[3],
        before: '=AC8+1',
        after: '=AC8+2',
        beforeFormula: true,
        afterFormula: true,
        beforeColumn: 30,
        afterColumn: 30,
      },
    ],
  });
  const bad = await book('bad', (s) => {
    s.AC5 = { t: 's', v: 'initial' };
    s.AC8 = { t: 'n', v: 2, f: '1+1' };
  });
  await expect(compareData(a, bad, key, options)).rejects.toMatchObject({
    code: 'DATA_READ_FAILED',
    why: expect.stringContaining('AC8'),
  });
});

it('keeps plain blanks independent and supports three heading levels', async () => {
  const { filePath } = await book('three', (s) => {
    s['!merges'] = [XLSX.utils.decode_range('AA4:AB4')];
    s.AA4 = { t: 's', v: 'id' };
    delete s.AB4;
    s.AD4 = { t: 's', v: '' };
  });
  const r = await inspectData(filePath, { headerRows: 3 });
  expect(r.columns).toEqual(['id / A', 'id / 01', 'phase / start / 1', 'end / 10']);
  expect(r.rowCount).toBe(2);
});

it.each([0, -1, 1.1, Infinity, 7])('refuses invalid depth %s before writing', async (depth) => {
  const { filePath } = await book('invalid');
  await expect(
    cleanData(filePath, { headerRows: depth, yes: true, outputPath: join(dir, 'data.csv') })
  ).rejects.toMatchObject({ code: 'OPTION_VALUE_INVALID' });
  expect(await readdir(dir)).toEqual(['invalid.xlsx']);
});

it('points to the revision depth when the baseline is already correct', async () => {
  const original = await book('reference');
  const latest = await book('latest', (s) => {
    s.AD5 = { t: 's', v: 'start' };
  });
  await expect(compareData(original, latest, 'run')).rejects.toMatchObject({
    code: 'OPTION_VALUE_INVALID',
    fix: expect.stringContaining('--against-header-rows'),
  });
});

it.each(['overlap', 'crossing', 'bounds', 'hidden', 'duplicate', 'empty', 'formula', 'error'])(
  'refuses %s heading ambiguity',
  async (kind) => {
    const { filePath } = await book(kind, (s) => {
      if (kind === 'overlap') s['!merges']!.push(XLSX.utils.decode_range('AC4:AC5'));
      if (kind === 'crossing') s['!merges']!.push(XLSX.utils.decode_range('AC5:AC6'));
      if (kind === 'bounds') s['!merges']!.push(XLSX.utils.decode_range('AD5:AE5'));
      if (kind === 'hidden') s.AD4 = { t: 'n', v: 0, z: ';;;' };
      if (kind === 'duplicate') s.AD5 = { t: 's', v: 'start' };
      if (kind === 'empty') delete s.AA4;
      if (kind === 'formula') s.AC5 = { t: 's', v: 'start', f: '"start"' };
      if (kind === 'error') s.AC5 = { t: 'e', v: 7 };
    });
    await expect(inspectData(filePath, { headerRows, displayValues: true })).rejects.toMatchObject({
      code: ['formula', 'error'].includes(kind) ? 'DATA_READ_FAILED' : 'OPTION_VALUE_INVALID',
      ...(kind === 'duplicate'
        ? {
            why: expect.stringContaining('row 4, column 30 · The combined name repeats column 29.'),
          }
        : {}),
      ...(kind === 'empty'
        ? { why: expect.stringContaining('row 4, column 27 · The combined name is blank.') }
        : {}),
    });
  }
);

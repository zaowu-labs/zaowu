import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, beforeEach, afterEach } from 'vitest';
import * as XLSX from 'xlsx';
import { analyzeData, loadDataTable } from './index.js';

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'zw-calendar-'));
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

async function workbook(epoch1904 = false) {
  const file = join(folder, 'observations.xlsx');
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ['day', 'reading'],
    [0, 0],
    [59, 2],
    [60, 3],
    [],
    [61.75, 4],
    [61.5, 6],
    [61, 7],
    [61, 8],
    [61, 9],
    [null, 10],
    ['2000-02-29', 11],
    ['2100-02-29', 12],
    ['bad', 'unknown'],
    [null, null],
    ['2000-02-29', null],
    [1, 13],
    [1, 14],
  ]);
  for (const addr of ['A2', 'A3', 'A4', 'A6', 'A7', 'A17', 'A18']) sheet[addr].z = 'm/d/yy h:mm';
  sheet.A8.z = '[h]:mm';
  sheet.A9.z = '0 "days"';
  sheet.A17 = { t: 'n', v: 1, z: 'yyyy-mm-dd', f: '1+999' };
  sheet.A18 = { t: 'n', z: 'yyyy-mm-dd', f: '1+999' };
  XLSX.utils.book_append_sheet(wb, sheet, 'Time');
  wb.Workbook = { WBProps: { date1904: epoch1904 } };
  await writeFile(file, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  return file;
}
it('maps calendar-formatted serials to real days without changing grouping or evaluating formulas', async () => {
  const file = await workbook();
  const options = { metric: 'reading', trend: 'day', groupBy: 'day', correlate: 'day' };
  const data = await analyzeData(file, options);
  expect(data.trend?.points).toEqual([
    { key: '1900-01-01', count: 1, average: 13 },
    { key: '1900-02-28', count: 1, average: 2 },
    { key: '1900-03-01', count: 2, average: 5 },
    { key: '2000-02-29', count: 1, average: 11 },
  ]);
  expect(data.grouping?.groups.some((g) => g.key === '61.75')).toBe(true);
  expect((await loadDataTable(file)).rows[3][0]).toBe('61.75');
  expect(data.trend).toMatchObject({
    excluded: 10,
    exclusions: { invalidKey: 6, missingKey: 2, invalidMetric: 1, missingMetric: 1 },
    excludedRecords: [1, 3, 6, 7, 8, 9, 11, 12, 13, 15],
  });
  for (const selection of [data.grouping!, data.trend!, data.correlation!]) {
    expect(Object.values(selection.exclusions).reduce((n, v) => n + v, 0)).toBe(selection.excluded);
  }
  expect(
    (await analyzeData(file, { ...options, displayValues: true })).trend?.points.map((p) => p.key)
  ).toEqual(['1900-01-01', '2000-02-29']);
});
it('honors a 1904 workbook including serial zero and leap day', async () => {
  const result = await analyzeData(await workbook(true), { metric: 'reading', trend: 'day' });
  expect(result.trend?.points.map((p) => p.key)).toEqual([
    '1904-01-01',
    '1904-01-02',
    '1904-02-29',
    '1904-03-01',
    '1904-03-02',
    '2000-02-29',
  ]);
});
it('tracks worksheet origins and intervening empty rows', async () => {
  const file = join(folder, 'offset.xlsx');
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(
    ws,
    [['day', 'n'], [], [45292, 5], ['2024-01-02', 'bad'], ['unknown', 7]],
    { origin: 'C4' }
  );
  ws['!ref'] = 'C4:D8';
  ws.C6.z = 'yyyy-mm-dd';
  XLSX.utils.book_append_sheet(wb, ws, 'Observations');
  await writeFile(file, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  const analysis = await analyzeData(file, { metric: 'n', trend: 'day', trace: true });
  expect(analysis.trace?.items).toMatchObject([
    { record: 2, reason: 'invalidNumber', location: { kind: 'sheet', row: 7, column: 4 } },
    { record: 3, reason: 'invalidKey', location: { kind: 'sheet', row: 8, column: 3 } },
  ]);
  expect(analysis.trend?.points).toEqual([{ key: '2024-01-01', average: 5, count: 1 }]);
});
it('reports one reason per record and bounds the example list', async () => {
  const file = join(folder, 'observations.csv');
  await writeFile(file, 'reading,other\n1,2\n2,3\n3,4\nbad,\n,2\n3,\n' + '3,none\n'.repeat(20));
  const data = await analyzeData(file, { metric: 'reading', correlate: 'other' });
  expect(data.correlation).toMatchObject({
    pairs: 3,
    coefficient: 1,
    excluded: 23,
    exclusions: { missingKey: 1, invalidKey: 20, missingMetric: 1, invalidMetric: 1 },
    excludedRecords: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
  });
});

it('maps the original Excel date serials when filtering the readings', async () => {
  const file = await workbook();
  const result = await analyzeData(file, {
    trend: 'day',
    metric: 'reading',
    trace: true,
    where: ['4', '6', '13'].map((value) => ({ column: 'reading', value })),
  });
  expect(result.trend?.points).toEqual([
    { key: '1900-01-01', count: 1, average: 13 },
    { key: '1900-03-01', count: 2, average: 5 },
  ]);
  expect(result.filter?.examples.map((e) => e.location)).toEqual(
    [6, 7, 17].map((row) => ({ kind: 'sheet', row }))
  );
});

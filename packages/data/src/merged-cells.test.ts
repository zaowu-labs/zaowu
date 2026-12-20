import { it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import { analyzeData, analyzePipedData, compareData, sampleData } from './index.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'zw-groups-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function book(merges: string[], extra: Record<string, XLSX.CellObject> = {}) {
  const wb = XLSX.utils.book_new(),
    sheet = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(
    sheet,
    [
      ['team', 'run', 'score', 'day', 'n'],
      ['A', 1, 10, '2026-01-01', 3],
      [],
      [null, 2, 30, '2026-01-02', 1],
      [null, 3, 40, '2026-01-03', 2],
    ],
    { origin: 'AA4' }
  );
  sheet['!ref'] = 'AA4:AE8';
  sheet['!merges'] = merges.map((name) => XLSX.utils.decode_range(name));
  Object.assign(sheet, extra);
  XLSX.utils.book_append_sheet(wb, sheet, 'Trials');
  const file = join(dir, 'trials.xlsx');
  await writeFile(file, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  return file;
}

const options = { metric: 'score', groupBy: 'team', fillMerged: 'team' };
it.each([true, false])(
  'preserves offsets, empty rows, unrelated blanks and the original bytes (display %s)',
  async (displayValues) => {
    const file = await book(['AA5:AA7']);
    const before = await readFile(file);
    const raw = await analyzeData(file, { metric: 'score', groupBy: 'team', displayValues });
    expect(raw.mergedCells).toEqual({
      regions: 1,
      filledRecords: 0,
      unfilledGroup: 'team',
      first: { row: 5, column: 27, rowSpan: 3, columnSpan: 1 },
    });
    expect(raw.grouping?.groups).toEqual([{ key: 'A', average: 10, count: 1 }]);
    const result = await analyzeData(file, { ...options, displayValues, trace: true });
    expect(result.grouping).toMatchObject({
      groups: [{ key: 'A', average: 20, count: 2 }],
      excludedRecords: [3],
    });
    expect(result.mergedCells).toMatchObject({
      regions: 1,
      filledRecords: 1,
      filledColumn: 'team',
    });
    expect(result.trace?.items).toMatchObject([{ record: 3, location: { kind: 'sheet', row: 8 } }]);
    expect(result.quality.missingByColumn.team).toBe(1);
    const selected = await analyzeData(file, {
      ...options,
      weight: 'n',
      where: [{ column: 'team', value: 'A' }],
      trace: true,
    });
    expect(selected.weighted).toMatchObject({ count: 2, average: 15, rowAverage: 20 });
    expect(selected.filter?.examples.map((v) => v.location)).toEqual([
      { kind: 'sheet', row: 5 },
      { kind: 'sheet', row: 7 },
    ]);
    expect((await sampleData(file)).rows[1].team).toBe('');
    expect(await readFile(file)).toEqual(before);
  }
);

it.each([
  ['AA4:AA5', 'heading'],
  ['AA4:AB4', 'heading'],
  ['AA5:AB5', 'multiple columns'],
  ['AA5:AA9', 'beyond'],
  ['AC5:AC7', 'measurement'],
  ['AB5:AC5', 'measurement'],
])('refuses ambiguous region %s', async (region, reason) => {
  await expect(analyzeData(await book([region]), options)).rejects.toMatchObject({
    code: 'DATA_READ_FAILED',
    why: expect.stringContaining(reason),
  });
});

it('requires independent dates and correlation inputs even when no weights are selected', async () => {
  const file = await book(['AD5:AD7', 'AB5:AB7']);
  for (const selection of [{ trend: 'day' }, { correlate: 'run' }]) {
    await expect(analyzeData(file, { metric: 'score', ...selection })).rejects.toMatchObject({
      code: 'DATA_READ_FAILED',
    });
  }
  expect((await analyzeData(file, { metric: 'score' })).numericColumns[0].count).toBe(3);
});

it('rejects overlaps and never overwrites a populated continuation', async () => {
  const overlapping = await book(['AA5:AA7', 'AA6:AA7']);
  await expect(analyzeData(overlapping, options)).rejects.toMatchObject({
    why: expect.stringContaining('overlap'),
  });
  const file = await book(['AA5:AA7'], { AA7: { t: 's', v: 'private placeholder' } });
  await expect(analyzeData(file, options)).rejects.toMatchObject({
    code: 'DATA_READ_FAILED',
    why: expect.not.stringContaining('private placeholder'),
  });
  await expect(
    compareData({ filePath: file, fillMerged: 'team' }, { filePath: file }, ['team', 'run'])
  ).rejects.toMatchObject({ code: 'DATA_READ_FAILED' });
});

it('refuses unverified labels including ambiguous headers and unavailable anchor cells', async () => {
  for (const edit of [{ AB4: { t: 's', v: 'team' } }, { AA4: { t: 's', v: '' } }] as Record<
    string,
    XLSX.CellObject
  >[]) {
    await expect(analyzeData(await book(['AA5:AA7'], edit), options)).rejects.toMatchObject({
      code: 'OPTION_VALUE_INVALID',
    });
  }
  const file = await book(['AA5:AA7'], { AA5: { t: 'n', f: '1+1' } });
  await expect(analyzeData(file, options)).rejects.toMatchObject({
    code: 'DATA_READ_FAILED',
    why: expect.stringContaining('AA5'),
  });
});

it('validates flat input before reading and does not report a filled record for a plain worksheet', async () => {
  await expect(analyzeData(join(dir, 'missing.csv'), options)).rejects.toMatchObject({
    code: 'OPTION_VALUE_INVALID',
  });
  await expect(analyzePipedData(undefined, 'csv', options)).rejects.toMatchObject({
    code: 'OPTION_VALUE_INVALID',
  });
  const file = await book([]);
  expect((await analyzeData(file, options)).mergedCells).toEqual({
    regions: 0,
    filledColumn: 'team',
    filledRecords: 0,
  });
  await expect(
    compareData({ filePath: file, fillMerged: 'team' }, { filePath: file }, 'team')
  ).rejects.toMatchObject({ code: 'OPTION_VALUE_INVALID' });
});

it('does not overwrite an existing value that Excel formats as blank', async () => {
  const file = await book(['AA5:AA7'], { AA7: { t: 'n', v: 0, z: ';;;' } });
  expect((await sampleData(file, { displayValues: true })).rows[1].team).toBe('');
  await expect(analyzeData(file, { ...options, displayValues: true })).rejects.toMatchObject({
    code: 'DATA_READ_FAILED',
    why: expect.stringContaining('continuation'),
  });
});

it('explains the worksheet character budget separately from the table size', async () => {
  const file = join(dir, 'budget.xlsx');
  for (const length of [10000, 10001]) {
    const wb = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([
      ['team', 'score'],
      ['g'.repeat(length), 1],
      ...Array.from({ length: 200 }, (_, i) => [null, i + 2]),
    ]);
    sheet['!merges'] = [XLSX.utils.decode_range('A2:A202')];
    XLSX.utils.book_append_sheet(wb, sheet, 'Trials');
    await writeFile(file, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
    const reading = analyzeData(file, options);
    if (length === 10000) {
      expect((await reading).grouping?.groups[0]).toMatchObject({ count: 201, average: 101 });
    } else {
      await expect(reading).rejects.toMatchObject({
        code: 'DATA_INPUT_TOO_LARGE',
        why: expect.stringContaining('2,000,000 characters'),
        fix: expect.stringContaining('shorter labels'),
      });
    }
  }
});

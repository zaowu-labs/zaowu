import { it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {
  analyzeData,
  compareData,
  cleanData,
  sampleData,
  inspectData,
  listSheets,
} from './index.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'zw-ranges-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

// Change only the producer's saved rectangle. The literal cells stay in the ZIP.
async function fixture(ref: string, cell: XLSX.CellObject = { t: 'n', v: 0 }, address = 'B3') {
  const book = XLSX.utils.book_new();
  const grid = () =>
    XLSX.utils.aoa_to_sheet([
      ['id', 'value'],
      ['A', 10],
      ['B', 20],
    ]);
  const first = grid();
  if (address !== 'B3') delete first.A3;
  first.B3 = cell;
  XLSX.utils.book_append_sheet(book, first, 'Stale');
  XLSX.utils.book_append_sheet(book, grid(), 'Valid');
  const zip = await JSZip.loadAsync(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
  const part = 'xl/worksheets/sheet1.xml';
  const xml = await zip.file(part)!.async('text');
  zip.file(
    part,
    xml
      .replace('dimension ref="A1:B3"', 'dimension ref="' + ref + '"')
      .replace('<row r="3">', '<row r="' + address.slice(1) + '">')
      .replace('r="B3"', 'r="' + address + '"')
  );
  const filePath = join(dir, 'selection.xlsx');
  await writeFile(filePath, await zip.generateAsync({ type: 'nodebuffer' }));
  return filePath;
}

it('never derives results or exports from an incomplete rectangle', async () => {
  const filePath = await fixture('A1:B2');
  const invalid = { code: 'DATA_READ_FAILED', why: expect.stringContaining('Stale!A3') };
  await expect(analyzeData(filePath, { metric: 'value' })).rejects.toMatchObject(invalid);
  await expect(sampleData(filePath, { rows: 1 })).rejects.toMatchObject(invalid);
  await expect(
    cleanData(filePath, { yes: true, outputPath: join(dir, 'partial.csv') })
  ).rejects.toMatchObject(invalid);
  expect(await readdir(dir)).toEqual(['selection.xlsx']);
  await expect(compareData({ filePath, sheet: 'Valid' }, { filePath }, 'id')).rejects.toMatchObject(
    { ...invalid, message: expect.stringContaining('revision') }
  );
  expect((await listSheets(filePath)).sheets).toEqual(['Stale', 'Valid']);
  expect(
    (await analyzeData(filePath, { sheet: 'Valid', metric: 'value' })).numericColumns[0].average
  ).toBe(15);
});

it.each(['A1:A3', 'B1:B3', 'A2:B3'])('checks every edge of %s', async (ref) => {
  await expect(inspectData(await fixture(ref))).rejects.toMatchObject({
    code: 'DATA_READ_FAILED',
    why: expect.stringContaining(ref),
  });
});

it.each<XLSX.CellObject>([
  { t: 'n', v: 0 },
  { t: 'b', v: false },
  { t: 'e', v: 7 },
  { t: 'n', f: '1+2' },
])('detects a stored $t cell past the old physical read limit', async (cell) => {
  const file = await fixture('A1:B3', cell, 'B300003');
  await expect(inspectData(file)).rejects.toMatchObject({
    code: 'DATA_READ_FAILED',
    why: expect.stringContaining('B300003'),
  });
});

it('applies input limits to dimensions, preserving an offset worksheet position', async () => {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(
    sheet,
    [
      ['run', 'phase'],
      [null, 'end'],
      ['r', 'pending'],
      ['s', 14],
    ],
    { origin: 'XFC999991' }
  );
  sheet['!ref'] = 'XFC999991:XFD999994';
  XLSX.utils.book_append_sheet(book, sheet, 'Offset');
  const file = join(dir, 'offset.xlsx');
  await writeFile(file, XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
  const report = await analyzeData(file, { headerRows: 2, metric: 'phase / end', trace: true });
  expect(report.numericColumns[0].average).toBe(14);
  expect(report.trace?.items[0]).toMatchObject({
    record: 1,
    location: { kind: 'sheet', row: 999993, column: 16384 },
  });
});

it('includes headers in cell bounds but excludes them from data row bounds', async () => {
  for (const [ref, ok] of [
    ['A1:B250002', true],
    ['A1:B250003', false],
    ['A1:H250002', false],
  ] as const) {
    const read = inspectData(await fixture(ref), { headerRows: 2 });
    if (ok) expect(await read).toMatchObject({ rowCount: 1, headerRows: 2 });
    else await expect(read).rejects.toMatchObject({ code: 'DATA_INPUT_TOO_LARGE' });
  }
});

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { compareData } from './index.js';

const table = (rows: string[][], headers = ['id', 'value']) => ({
  filePath: 'readings.pdf',
  headers,
  rows,
  documentTable: { number: 1, page: 1, format: 'pdf' as const },
});
it('counts beyond the example limits, compares full strings and avoids partial characters', async () => {
  const prefix = 'a'.repeat(159) + '🙂';
  const headers = ['id', ...Array.from({ length: 9 }, (_, i) => String(i))];
  const grid = (n: number) =>
    table(
      Array.from({ length: 48 }, (_, i) => [prefix + (i + n), ...Array(9).fill(prefix + n)]),
      headers
    );
  const r = await compareData(grid(0), grid(16), 'id');
  expect(r.counts).toEqual({
    added: 16,
    removed: 16,
    changed: 32,
    unchanged: 0,
    changedCells: 288,
  });
  for (const examples of Object.values(r.examples)) expect(examples).toHaveLength(10);
  expect(r.examples.changed[0]).toMatchObject({
    key: 'a'.repeat(159),
    keyTruncated: true,
    omittedCells: 4,
  });
  expect(r.examples.changed[0].cells).toHaveLength(5);
  expect(r.examples.changed[0].cells[0]).toMatchObject({
    before: 'a'.repeat(159),
    after: 'a'.repeat(159),
    difference: {
      before: { start: 161, count: 1, text: '0' },
      after: { start: 161, count: 2, text: '16' },
    },
    truncated: true,
  });
  expect(JSON.stringify(r)).not.toContain('\\ud83d');
});
it('handles literal keys and columns that overlap object prototype names', async () => {
  const names = ['__proto__', 'constructor', 'toString'];
  const a = table(
    [
      ['001', 'old', '1'],
      ['1', 'ok', '5'],
    ],
    names
  );
  const b = table(
    [
      ['1', 'ok', '5'],
      ['001', 'new', '1'],
    ],
    names
  );
  expect((await compareData(a, b, '__proto__')).examples.changed).toMatchObject([
    { key: '001', cells: [{ column: 'constructor', before: 'old', after: 'new' }] },
  ]);
  expect(a.rows[0][1]).toBe('old');
});
it('accepts header-only tables and rejects missing or oversized key selectors', async () => {
  const base = table([]);
  const changed = table([['1', 'ok']]);
  expect((await compareData(base, base, 'id')).identical).toBe(true);
  expect((await compareData(base, changed, 'id')).counts.added).toBe(1);
  for (const key of ['', '   ', 'a'.repeat(257), 'missing'])
    await expect(compareData(base, changed, key)).rejects.toMatchObject({
      code: 'OPTION_VALUE_INVALID',
    });
  await expect(compareData(table([], ['id', 'a'.repeat(257)]), changed, 'id')).rejects.toThrow(
    /baseline/
  );
});
it('resolves offset worksheet columns and skipped blank rows compared to JSON', async () => {
  const root = await mkdtemp(join(tmpdir(), 'zw-compare-xlsx-'));
  try {
    const json = join(root, 'a.json'),
      xlsx = join(root, 'a.xlsx');
    await writeFile(json, '[{"id":"A","value":"first"},{"id":"B","value":2}]');
    const workbook = XLSX.utils.book_new(),
      sheet = XLSX.utils.aoa_to_sheet([]);
    XLSX.utils.sheet_add_aoa(sheet, [['value', 'id'], ['first', 'A'], [], [3, 'B']], {
      origin: 'C4',
    });
    sheet['!ref'] = 'C4:D7';
    XLSX.utils.book_append_sheet(workbook, sheet, 'Readings');
    await writeFile(xlsx, XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' }));
    const result = await compareData(
      { filePath: json },
      { filePath: xlsx, sheet: 'Readings' },
      'id'
    );
    expect(result.examples.changed).toMatchObject([
      {
        key: 'B',
        before: { record: 2, location: { kind: 'json', index: 1 } },
        after: { record: 2, location: { kind: 'sheet', row: 7 } },
        cells: [{ beforeColumn: 2, afterColumn: 3, before: '2', after: '3' }],
      },
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('validates library mappings and retains full paired names independently of the caller', async () => {
  const a = table([['1', 'yes']], ['__proto__', 'a=b']);
  const b = table([['yes', '1']], ['constructor', 'id']);
  const mapColumns = [
    { before: '__proto__', after: 'id' },
    { before: 'a=b', after: 'constructor' },
  ];
  const result = await compareData(a, b, '__proto__', { mapColumns });
  mapColumns[0].after = 'new';
  expect(result.identical).toBe(true);
  expect(result.columns.mapped?.[0].after).toBe('id');
  for (const pairs of [
    Array(1025).fill(mapColumns[0]),
    [null],
    [{ before: 12, after: 'id' }],
    null,
  ]) {
    await expect(
      compareData(a, b, '__proto__', { mapColumns: pairs as typeof mapColumns })
    ).rejects.toMatchObject({ code: 'OPTION_VALUE_INVALID' });
  }
});

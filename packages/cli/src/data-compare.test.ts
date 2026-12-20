import { mkdtemp, writeFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, beforeEach, afterEach } from 'vitest';
import { executeCli } from './run.js';

let cwd: string;
const write = (file: string, text: string) => writeFile(join(cwd, file), text);
const run = (...args: string[]) => executeCli(['data', 'compare', ...args, '--json'], { cwd });
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'zw-compare-'));
  await write('a.csv', 'id,value,note\n001,1,"line\nbreak"\n002,2,\n003,3,\n');
  await write('b.tsv', 'note\tid\tvalue\nok\t001\t1.0\n\t003\t3\n\t1\t2\n');
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});

it('uses exact identifiers and text with multiline record positions and per-side column numbers', async () => {
  const files = await readdir(cwd);
  const args = ['a.csv', 'b.tsv', '--key', 'id'];
  const r = await run(...args);
  expect(r.exitCode).toBe(0);
  expect(r.stderr).toBe('');
  const result = JSON.parse(r.stdout);
  expect(result).toMatchObject({
    status: 'ok',
    identical: false,
    key: 'id',
    counts: { added: 1, removed: 1, changed: 1, unchanged: 1, changedCells: 2 },
    columns: { added: [], removed: [] },
    examples: {
      added: [{ key: '1', record: 3, location: { kind: 'lines', start: 4, end: 4 } }],
      removed: [{ key: '002', record: 2, location: { kind: 'lines', start: 4, end: 4 } }],
      changed: [
        {
          key: '001',
          before: { location: { start: 2, end: 3 } },
          after: { location: { start: 2, end: 2 } },
          cells: [
            { column: 'value', beforeColumn: 2, afterColumn: 3, before: '1', after: '1.0' },
            { column: 'note', beforeColumn: 3, afterColumn: 1, before: 'line\nbreak', after: 'ok' },
          ],
        },
      ],
    },
  });
  const strict = await run(...args, '--strict');
  expect(strict.exitCode).toBe(1);
  expect(strict.stderr).toBe('');
  expect(JSON.parse(strict.stdout)).toEqual({ ...result, strictPassed: false });
  const human = await executeCli(['data', 'compare', ...args], { cwd });
  expect(human.stdout).toContain('lines 2–3 → line 2');
  expect(human.stdout).toContain('"line\\nbreak" → "ok"');
  expect(await readdir(cwd)).toEqual(files);
});
it('ignores row and column order while separating schema drift from row changes', async () => {
  await write(
    'moved.json',
    '[{"value":2,"id":"002"},{"value":3,"id":"003"},{"value":1,"note":"line\\nbreak","id":"001"}]'
  );
  const clean = await run('a.csv', 'moved.json', '--key=id', '--strict');
  expect(clean.exitCode).toBe(0);
  expect(JSON.parse(clean.stdout)).toMatchObject({
    strictPassed: true,
    identical: true,
    counts: { unchanged: 3, changedCells: 0 },
  });
  await write('other.csv', 'new,id,value\nx,001,1\ny,003,3\nz,002,2\n');
  const drift = await run('a.csv', 'other.csv', '--key', 'id', '--strict');
  expect(drift.exitCode).toBe(1);
  expect(JSON.parse(drift.stdout)).toMatchObject({
    identical: false,
    columns: { added: ['new'], removed: ['note'] },
    counts: { changed: 0, unchanged: 3 },
  });
});
it('tracks distinct document table numbers and root JSON locations', async () => {
  await write('a.md', 'id|value\n---|---\n001|2\n');
  await write(
    'b.html',
    '<table><tr><th>ignore</th></tr></table><table><tr><th>value</th><th>id</th></tr><tr><td>3</td><td>001</td></tr></table>'
  );
  const r = await run('a.md', 'b.html', '--key', 'id', '--table', '1', '--against-table', '2');
  expect(JSON.parse(r.stdout).examples.changed[0]).toMatchObject({
    before: { location: { table: 1, row: 2, line: 3 } },
    after: { location: { table: 2, row: 2 } },
    cells: [{ beforeColumn: 2, afterColumn: 1 }],
  });
  await write('row.json', '{"id":"001","value":2}');
  expect(
    JSON.parse((await run('row.json', 'b.tsv', '--key', 'id')).stdout).examples.changed[0].before
      .location
  ).toEqual({ kind: 'json', index: null });
});
it.each([
  ['duplicate.csv', 'id,name\n001,A\n 001 ,B', 'Records 1 and 2'],
  ['blank.csv', 'id,name\n,A', 'blank key'],
  ['bad.csv', 'id,id\n1,1', 'column 2'],
  ['wide.csv', 'id\n1,2', 'column 2'],
  ['dup.json', '[{"id":"a","\\u0069d":"b"}]', 'Repeated JSON field'],
  ['collision.json', '[{"id":"a"," id ":"b"}]', 'column 2'],
  ['missing.csv', 'code\nx', 'key column is missing'],
])('refuses ambiguous matches in %s without leaking records', async (name, text, reason) => {
  await write(name, text);
  for (const pair of [
    [name, 'a.csv'],
    ['a.csv', name],
  ]) {
    const r = await run(...pair, '--key', 'id');
    expect(r.exitCode).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain(reason);
    expect(r.stderr).toContain(pair[0] === name ? 'baseline' : 'revision');
  }
});
it.each([
  [],
  ['a.csv'],
  ['a.csv', 'b.tsv'],
  ['a.csv', 'b.tsv', '--key', ' '],
  ['a.csv', 'b.tsv', '--key', 'id', '--borderless'],
  ['a.csv', 'b.tsv', '--key', 'id', '--against-sheet', 's'],
  ['a.csv', 'b.tsv', '--key', 'id', '--formulas'],
  ['a.csv', 'notes.md', '--key', 'id', '--against-table', '1', '--formulas'],
  ['a.csv', 'notes.pdf', '--key', 'id'],
  ['notes.md', 'b.tsv', '--key', 'id'],
  ['a.csv', 'b.tsv', '--table', '1', '--sheet', 's', '--key', 'id'],
  ['missing.csv', 'b.tsv', '--key', 'id'],
  ['a.csv', 'b.tsv', 'extra', '--key', 'id'],
])('reports missing files, selectors or invalid flags for %s', async (...args: string[]) => {
  const result = await run(...args);
  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe('');
  expect(JSON.parse(result.stderr).error.fix).toBeTruthy();
});

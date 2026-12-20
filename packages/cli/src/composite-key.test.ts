import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, beforeEach, afterEach } from 'vitest';
import { executeCli } from './run.js';

let cwd: string;
const put = (file: string, text: string) => writeFile(join(cwd, file), text);
const run = (...args: string[]) => executeCli(['data', 'compare', ...args], { cwd });
const keys = ['--key=device', '--key', 'run'];
const a = 'runs.csv',
  b = 'next.tsv';
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'zw-keys-'));
  await put(a, 'device,run,v\nA,01,1\nA,1,2\nB,01,3');
  await put(b, 'v\trun\tdevice\n3\t01\tB\n4\t01\tA\n2\t2\tA');
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});

it('matches reordered records by multiple exact keys and retains both source columns', async () => {
  const r = await run(a, b, ...keys, '--strict', '--json');
  expect(r.stderr).toBe('');
  expect(r.exitCode).toBe(1);
  const j = JSON.parse(r.stdout);
  expect(j.key).toEqual(['device', 'run']);
  expect(j.strictPassed).toBe(false);
  expect(j.counts).toEqual({ added: 1, removed: 1, changed: 1, unchanged: 1, changedCells: 1 });
  expect(j.examples).toMatchObject({
    added: [{ key: ['A', '2'], record: 3 }],
    removed: [{ key: ['A', '1'], record: 2 }],
    changed: [
      {
        key: ['A', '01'],
        before: { record: 1 },
        after: { record: 2 },
        cells: [{ beforeColumn: 3, afterColumn: 1, column: 'v', before: '1', after: '4' }],
      },
    ],
  });
  const human = await run(a, b, ...keys);
  expect(human.stdout).toContain('device="A" · run="01"');
  expect((await run(a, a, ...keys, '--strict')).exitCode).toBe(0);
});

it('keeps commas in a header and distinguishes tuple boundaries, newlines and long keys', async () => {
  const prefix = '🌱'.repeat(90);
  await put(a, '"tag,x",id,v\nA|B,C,1\nA,B|C,2\n"line\none",C,3\n' + prefix + ',C,4');
  await put(b, 'id\ttag,x\tv\nB|C\tA\t2\nC\tA|B\t1\nC\t' + prefix + '\t5');
  const args = [a, b, '--key', 'tag,x', '--key=id'];
  const report = JSON.parse((await run(...args, '--json')).stdout);
  expect(report.counts.unchanged).toBe(2);
  expect(report.examples.changed[0]).toMatchObject({
    key: ['🌱'.repeat(80), 'C'],
    keyTruncated: true,
  });
  const stream = await run(...args, '--jsonl', '--strict');
  expect(stream.stderr).toBe('');
  expect(stream.exitCode).toBe(1);
  const rows = stream.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  expect(rows).toMatchObject([
    { type: 'start', key: ['tag,x', 'id'] },
    { type: 'removed', key: ['line\none', 'C'], location: { start: 4, end: 5 } },
    { type: 'changed', key: [prefix, 'C'] },
    { type: 'summary', counts: report.counts, strictPassed: false },
  ]);
});

it('uses only selected vertical merges on document sides of a compound key', async () => {
  const doc = 'grid.html';
  const row = '<tr><th>run</th><th>device</th><th>v</th></tr>';
  await put(
    doc,
    '<table>' +
      row +
      '<tr><td>1</td><td rowspan="2">A</td><td>2</td></tr><tr><td>01</td><td>1</td></tr><tr><td>01</td><td>B</td><td>3</td></tr></table>'
  );
  const args = [a, doc, ...keys, '--against-table', '1'];
  expect((await run(...args, '--jsonl')).stderr).toContain('blank key');
  const fill = ['--fill-merged', 'device'];
  const r = await run(...args, ...fill, '--strict', '--json');
  expect(r.stderr).toBe('');
  expect(JSON.parse(r.stdout)).toMatchObject({
    identical: true,
    revision: { documentTable: { filledColumn: 'device' } },
  });
  expect((await run(...args, ...fill)).stdout).toContain('merged labels in device');
  const swapped = await run(doc, a, '--table', '1', ...keys, ...fill, '--json');
  expect(JSON.parse(swapped.stdout).identical).toBe(true);
  await put(
    doc,
    '<table>' +
      row +
      '<tr><td>1</td><td>A</td><td>2</td></tr><tr><td>01</td><td></td><td>1</td></tr></table>'
  );
  expect((await run(...args, ...fill, '--jsonl')).stderr).toContain('table 1 · row 3');
});

it.each([
  ['device,run,v\n"private\nvalue",01,foo\n"private\nvalue",01,bar', 'lines 2–3', 'lines 4–5'],
  ['device,run,v\nprivate,,foo', 'blank key', 'component 2'],
  ['device,v\nprivate,1', 'key column is missing', 'component 2'],
])(
  'locates bad identities before emitting a stream without disclosing cell values',
  async (text, expected, where) => {
    await put(a, text);
    const r = await run(b, a, ...keys, '--jsonl');
    expect(r.exitCode).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).not.toContain('private');
    expect(r.stderr).toContain('revision');
    expect(r.stderr).toContain(expected);
    expect(r.stderr).toContain(where);
  }
);
it.each([
  ['--key', 'id', '--key=id'],
  ['--key', ' ', '--key', 'run'],
  [...keys, '--fill-merged', 'device'],
  [...keys, '--fill-merged', 'v', '--table', '1'],
  ['--key', 'run', '--fill-merged', 'run', '--table', '1'],
])('validates key selection before reading files', async (...args) => {
  const r = await run('absent.csv', 'missing.csv', ...args, '--json');
  expect(JSON.parse(r.stderr).error.code).toBe('OPTION_VALUE_INVALID');
  expect(r.stdout).toBe('');
});

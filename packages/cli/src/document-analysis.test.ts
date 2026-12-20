import { mkdtemp, writeFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, beforeEach, afterEach } from 'vitest';
import { executeCli } from './run.js';

let root: string;
const run = (...options: string[]) =>
  executeCli(['data', 'analyze', ...options, '--json'], { cwd: root });
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'zw-document-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it('retains original table and line numbers past a fenced table, a separator and a short row', async () => {
  const file = 'notes.md';
  await writeFile(
    join(root, file),
    [
      '# Items',
      '```',
      '| skip | me |',
      '| --- | --- |',
      '```',
      '',
      'a|b',
      '---|---',
      '1|2',
      '',
      'series | value',
      '---|---',
      'a|3',
      'b|',
      'c|pending',
    ].join('\r\n')
  );
  const flags = [file, '--table', '2', '--metric', 'value', '--trace'];
  const r = await run(...flags);
  expect(r.stderr).toBe('');
  const report = JSON.parse(r.stdout);
  expect(report.inputFormat).toBeUndefined();
  expect(report.documentTable).toEqual({ format: 'markdown', number: 2, line: 11 });
  expect(report.trace.items.map((i: { location: unknown }) => i.location)).toEqual([
    { kind: 'table', table: 2, row: 3, column: 2, line: 14 },
    { kind: 'table', table: 2, row: 4, column: 2, line: 15 },
  ]);
  const human = await executeCli(['data', 'analyze', ...flags, '--human'], { cwd: root });
  expect(human.stdout).toContain('line 15 · table 2 · row 4 · column 2');
  expect(await readdir(root)).toEqual([file]);
});
it('fills only marked labels and never re-numbers rows at an embedded newline', async () => {
  const file = 'samples.html';
  await writeFile(
    join(root, file),
    '<table><tr><th>name</th><th>x</th><th>note</th></tr>' +
      '<tr><td rowspan="2">A</td><td>3</td><td>first<br>note</td></tr>' +
      '<tr><td>7</td><td></td></tr><tr><td></td><td>8</td><td></td></tr>' +
      '<tr><td>q</td><td>invalid</td><td></td></tr></table>'
  );
  const flags = [file, '--table', '1', '--metric', 'x', '--group-by', 'name'];
  const raw = JSON.parse((await run(...flags)).stdout);
  expect(raw.grouping.groups[0].average).toBe(3);
  expect(raw.trace).toBeUndefined();
  expect(raw.mergedCells).toEqual({
    regions: 1,
    first: { table: 1, row: 2, column: 1, rowSpan: 2, columnSpan: 1 },
    filledRecords: 0,
    unfilledGroup: 'name',
  });
  const human = await executeCli(['data', 'analyze', ...flags, '--human'], { cwd: root });
  expect(human.stdout).toContain('table 1 row 2, column 1');
  expect(human.stdout).toContain('--fill-merged name');
  const report = JSON.parse((await run(...flags, '--trace', '--fill-merged', 'name')).stdout);
  expect(report.documentTable).toEqual({ format: 'html', number: 1, filledColumn: 'name' });
  expect(report.grouping.groups).toMatchObject([{ key: 'A', average: 5 }]);
  expect(report.mergedCells).toMatchObject({ filledColumn: 'name', filledRecords: 1 });
  expect(report.mergedCells.unfilledGroup).toBeUndefined();
  expect(report.quality.missingByColumn.name).toBe(1);
  expect(report.trace.items).toMatchObject([
    { reason: 'missingKey', location: { row: 4, column: 1 } },
    { reason: 'invalidNumber', location: { row: 5, column: 2 } },
  ]);
});
it.each([
  ['--table', '0'],
  ['--table', '201'],
  ['--table', '1-1'],
  ['--table', '2-1'],
  ['--table', '1-201'],
  ['--table', '0-1'],
  ['--table', '1-'],
  ['--table', '1..3'],
  ['--table', '1-2-3'],
  ['--table', '1-02'],
  ['--table', '1e1'],
  ['--table', '1,3'],

  ['--stdin', '--table', '1'],
  ['--table', '1', '--format', 'csv'],
  ['--table', '1', '--sheet', 'A'],
  ['--table', '1', '--display-values'],
  ['--fill-merged', 'name'],
  ['--table', '1', '--metric', 'x', '--fill-merged', 'x'],
  ['--table', '1', '--group-by', 'x', '--fill-merged', 'x', '--correlate', 'x'],
])(
  'rejects conflicting document options before opening a file %s %s',
  async (...flags: string[]) => {
    const r = await run('missing.pdf', ...flags);
    expect(r.stdout).toBe('');
    expect(JSON.parse(r.stderr).error.code).toBe('OPTION_VALUE_INVALID');
  }
);
it('requires a file and refuses invalid tables or ambiguous headers', async () => {
  expect((await run('--table', '1')).exitCode).toBe(1);
  for (const headers of ['x|x', '|x| |']) {
    await writeFile(join(root, 'dup.md'), headers + '\n---|---\n1|2\n');
    for (const table of ['1', '2']) {
      const r = await run('dup.md', '--table', table);
      expect(JSON.parse(r.stderr).error.code).toBe('OPTION_VALUE_INVALID');
      expect(r.stderr).toContain('zw doc tables');
    }
  }
});

it('rejects alignment inference on other sources and checks sequence flags', async () => {
  await writeFile(join(root, 'data.md'), 'x|y\n---|---\n1|2');
  await writeFile(join(root, 'data.csv'), 'x,y\n1,2');
  for (const args of [
    ['data.md', '--table', '1', '--borderless'],
    ['data.csv', '--borderless'],
    ['data.csv', '--sequence'],
  ]) {
    const r = await run(...args);
    expect(r.stdout).toBe('');
    expect(JSON.parse(r.stderr).error.code).toBe('OPTION_VALUE_INVALID');
  }
});

it.each([
  ['--metric', 'shared'],
  ['--metric', 'score', '--correlate', 'shared'],
  ['--metric', 'score', '--trend', 'shared'],
  ['--metric', 'shared', '--sequence'],
])(
  'reports the shared source position before treating a cell as independent (%s %s)',
  async (...flags) => {
    await writeFile(
      join(root, 'shared.html'),
      '<table><tr><th>score<th>shared<tr><td>1<td rowspan=2>123456<tr><td>3</table>'
    );
    const result = await run('shared.html', '--table', '1', ...flags);
    expect(result).toMatchObject({ stdout: '', exitCode: 1 });
    expect(JSON.parse(result.stderr).error).toMatchObject({
      code: 'OPTION_VALUE_INVALID',
      why: expect.stringContaining('row 2, column 2'),
      fix: expect.stringContaining('unmerged'),
    });
    expect(result.stderr).not.toContain('123456');
  }
);

it('keeps raw cells and rejects an implicit split across heading and data rows', async () => {
  const file = 'shared.html';
  await writeFile(
    join(root, file),
    '<table><tr><th rowspan=2>run<th>score<tr><th>end<tr><td>1<td>10</table>'
  );
  const raw = await executeCli(['doc', 'tables', file, '--raw'], { cwd: root });
  expect(raw.stdout).toContain('"","end"');
  const split = await run(file, '--table', '1', '--metric', 'score');
  expect(JSON.parse(split.stderr).error.fix).toContain('--header-rows');
  const report = JSON.parse(
    (await run(file, '--table', '1', '--header-rows', '2', '--metric', 'score / end')).stdout
  );
  expect(report.numericColumns[0]).toMatchObject({ count: 1, average: 10 });
  expect(report.mergedCells).toBeUndefined();
});

it('rejects multiple projections before opening any input and before reading a pipe', async () => {
  const fill = ['--fill-merged', 'a', '--fill-merged', 'b'];
  for (const args of [
    ['doc', 'tables', 'missing.html', '--raw', ...fill],
    ['data', 'analyze', 'missing.xlsx', ...fill],
    ['data', 'analyze', '--stdin', '--fill-merged', 'a', '--group-by', 'a', '--metric', 'b'],
  ]) {
    const r = await executeCli(args, { cwd: root });
    expect(r).toMatchObject({ exitCode: 1, stdout: '' });
    expect(r.stderr).toContain('--fill-merged');
  }
});

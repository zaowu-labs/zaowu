import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { it, expect, beforeEach, afterEach } from 'vitest';
import { executeCli } from './run.js';

let cwd: string;
const save = (text: string) => writeFile(join(cwd, 'note.md'), text);
const run = (...args: string[]) => executeCli(args, { cwd });
const search = (term: string, ...args: string[]) =>
  run('doc', 'search', 'note.md', term, '--whole-word', ...args);
const summary = async (term: string) =>
  JSON.parse(
    (await run('doc', 'summary', 'note.md', '--focus', term, '--whole-word', '--json')).stdout
  );
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'zw-status-'));
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});

it('shares literal Unicode boundaries and original line positions across outputs', async () => {
  const bad = [
    'inactive',
    'pre_active',
    'active1',
    'active中文',
    'active\u20dd',
    '\u200dactive',
    'active\u200c',
    'active‿other',
    '𐐀active',
    'active𐐀',
    'active²',
  ];
  const lines = [...bad, 'inactive (ＡＣＴＩＶＥ).', '“active”', 'active-ready', '⚡active⚡'];
  await save(lines.join('\n'));
  const defaults = JSON.parse((await run('doc', 'search', 'note.md', 'active', '--json')).stdout);
  expect(defaults.wholeWord).toBeUndefined();
  expect(defaults.matches).toHaveLength(lines.length);
  const report = JSON.parse((await search('active', '--context', '1', '--json')).stdout);
  expect(report.wholeWord).toBe(true);
  expect(report.matches).toEqual(
    lines.slice(bad.length).map((text, i) => ({ line: bad.length + i + 1, text }))
  );
  const stream = (await search('active', '--context', '1', '--jsonl')).stdout
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s));
  expect(stream[0]).toMatchObject({ type: 'start', wholeWord: true, radius: 1 });
  expect(stream.at(-1)).toMatchObject({ matches: 4, context: 5 });
  expect((await search('active')).stdout).toContain('Match: whole word');
  expect(JSON.parse((await search('.+', '--json')).stdout).matches).toEqual([]);
  await save(bad.join('\n\n'));
  expect(await summary('active')).toMatchObject({ wholeWord: true, evidence: [] });
});

it('enforces both ends of a wrapped phrase including compact CJK text', async () => {
  await save(
    'inactive\nmode.\n\nactive\nmode2.\n\nSelect active\nmode!\n\n旧发布\n日期。\n\n发布\n日期。'
  );
  for (const [term, line] of [
    ['active mode', 7],
    ['发布日期', 13],
  ] as const) {
    const r = JSON.parse((await search(term, '--join-lines', '--json')).stdout);
    expect(r.matches).toMatchObject([{ line, endLine: line + 1 }]);
    expect((await summary(term)).evidence).toEqual(r.matches);
  }
});

it('does not manufacture a whole word at either edge of a clipped source excerpt', async () => {
  const line = 'x'.repeat(250) + 'active ' + 'x'.repeat(236) + ' active2' + 'y'.repeat(1100);
  await save(line);
  expect((await summary('active')).evidence).toEqual([]);
  await save(line + ' Use ＡＣＴＩＶＥ today.');
  const result = await summary('active');
  expect(result.evidence).toMatchObject([
    { line: 1, partial: true, text: expect.stringContaining('Use ＡＣＴＩＶＥ today.') },
  ]);
});

it('rejects ambiguous selections before reading inputs and keeps error messages actionable', async () => {
  for (const args of [
    ['doc', 'summary', 'missing.md', '--whole-word'],
    ['data', 'analyze', 'missing.csv', '--where', '=private'],
    ['data', 'analyze', '--stdin', '--where', 'private'],
  ]) {
    const r = await run(...args, '--json');
    expect(JSON.parse(r.stderr).error).toMatchObject({
      code: 'OPTION_VALUE_INVALID',
      fix: expect.any(String),
    });
    expect(r.stdout).toBe('');
    expect(r.stderr).not.toContain('private');
  }
  const missing = await run('data', 'analyze', '--stdin', '--where', '--json');
  expect(JSON.parse(missing.stderr).error.code).toBe('OPTION_VALUE_REQUIRED');
});

it('accepts equals signs and repeated alternatives, and filters JSON Lines by parsed text', async () => {
  const logs =
    '{"phase":"a=b","id":"001","n":4}\n\n{"phase":"a","id":"001","n":8}\n{"phase":"a","id":1,"n":555}\n';
  const query = (...args: string[]) =>
    executeCli(
      ['data', 'analyze', '--stdin', '--format', 'jsonl', '--trace', '--metric', 'n', ...args],
      { cwd, stdin: Readable.from([logs]) }
    );
  const args = ['--where=phase=a=b', '--where', 'phase=a', '--where', 'id=001'];
  const report = JSON.parse((await query(...args, '--json')).stdout);
  expect(report.filter).toMatchObject({
    inputRecords: 3,
    matchedRecords: 2,
    examples: [
      { record: 1, location: { start: 1 } },
      { record: 2, location: { start: 3 } },
    ],
  });
  expect(report.numericColumns[0].average).toBe(6);
  const text = (await query(...args)).stdout;
  expect(text).toContain('Selected 2 of 3');
  expect(text).toContain('phase = "a=b" or "a"');
  expect(text).toContain('Record 2 · line 3');
  for (const raw of ['unknown=private', 'phase=private']) {
    const r = await query('--where', raw, '--json');
    expect(JSON.parse(r.stderr).error.code).toBe('OPTION_VALUE_INVALID');
    expect(r.stderr).not.toContain('private');
  }
});

it('selects missing table values without renumbering the Markdown source', async () => {
  await save('# Runs\n\n|phase|n|\n|---|---|\n|skip|1|\n| |3|\n| |unknown|');
  const result = await run(
    'data',
    'analyze',
    'note.md',
    '--table',
    '1',
    '--where',
    'phase=',
    '--metric',
    'n',
    '--trace',
    '--json'
  );
  expect(JSON.parse(result.stdout)).toMatchObject({
    filter: {
      matchedRecords: 2,
      examples: [
        { record: 2, location: { line: 6 } },
        { record: 3, location: { line: 7 } },
      ],
    },
    trace: { items: [{ record: 3, location: { line: 7, column: 2 } }] },
  });
});

it('requires opt-in on merged filter labels and keeps unrelated blanks missing', async () => {
  const file = join(cwd, 'grid.html');
  const header = '<table><tr><th>series</th><th>n</th><th>run</th></tr>';
  await writeFile(
    file,
    header +
      '<tr><td rowspan="2">A</td><td>10</td><td>1</td></tr><tr><td>14</td><td>2</td></tr><tr><td></td><td>4</td><td>3</td></tr></table>'
  );
  const base = [
    'data',
    'analyze',
    'grid.html',
    '--table',
    '1',
    '--metric',
    'n',
    '--json',
    '--trace',
  ];
  const denied = await run(...base, '--where', 'series=A');
  expect(denied.stdout).toBe('');
  expect(JSON.parse(denied.stderr).error).toMatchObject({
    code: 'OPTION_VALUE_INVALID',
    fix: expect.stringContaining('--fill-merged'),
  });
  const fill = ['--fill-merged', 'series'];
  const report = JSON.parse(
    (await run(...base, ...fill, '--where', 'series=A', '--group-by', 'run')).stdout
  );
  expect(report.filter.matchedRecords).toBe(2);
  expect(report.grouping.groups).toMatchObject([
    { key: '1', average: 10 },
    { key: '2', average: 14 },
  ]);
  expect(report.numericColumns[0].average).toBe(12);
  const blank = JSON.parse((await run(...base, ...fill, '--where', 'series=')).stdout);
  expect(blank.filter.examples).toMatchObject([{ record: 3, location: { row: 4 } }]);
  const other = JSON.parse((await run(...base, '--where', 'run=2')).stdout);
  expect(other.numericColumns[0].average).toBe(14);
  await writeFile(file, header + '<tr><td colspan="2">A</td><td>1</td></tr></table>');
  for (const condition of ['series=A', 'n=']) {
    const result = await run(...base, '--where', condition);
    expect(JSON.parse(result.stderr).error).toMatchObject({
      code: 'OPTION_VALUE_INVALID',
      why: expect.stringContaining('multiple headers'),
    });
  }
});

it('rejects projections that would duplicate the measured value or an unrelated label', async () => {
  const flags = [
    'data',
    'analyze',
    'missing.html',
    '--json',
    '--table',
    '1',
    '--fill-merged',
    'series',
    '--where',
    'series=A',
  ];
  for (const args of [
    [],
    ['--metric', 'series'],
    ['--metric', 'n', '--correlate', 'series'],
    ['--metric', 'n', '--trend', 'series'],
    ['--metric', 'n', '--fill-merged', 'other'],
  ]) {
    expect(JSON.parse((await run(...flags, ...args)).stderr).error.code).toBe(
      'OPTION_VALUE_INVALID'
    );
  }
});

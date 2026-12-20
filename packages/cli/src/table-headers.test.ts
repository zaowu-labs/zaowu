import { afterEach, beforeEach, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { executeCli } from './run.js';
let cwd: string;
const run = (...args: string[]) => executeCli(args, { cwd });
const html = 'trials.html';
const doc = ['doc', 'tables', html, '--header-rows', '2'];
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'zw-headers-'));
  await copyFile(new URL('../../../examples/docs/trials.html', import.meta.url), join(cwd, html));
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});
it('shares explicit headers and retains original coordinates for inspection, export and trace', async () => {
  const r = await run(...doc, '--json');
  expect(r.stderr).toBe('');
  const t = JSON.parse(r.stdout).tables[0];
  expect(t.headers).toEqual(['series', 'run', 'phase / start', 'phase / end']);
  expect(t.headerGrid).toEqual([
    ['series', 'run', 'phase', ''],
    ['', '', 'start', 'end'],
  ]);
  expect(t.rowCount).toBe(4);
  expect(t.rows[1]).toEqual(['', '02', '9', '14']);
  expect(t.spans).toContainEqual({ row: 3, column: 1, rowSpan: 2, columnSpan: 1 });
  expect((await run(...doc)).stdout).toContain('2 header rows');
  const csv = await run(...doc, '--fill-merged', 'series', '--raw');
  expect(csv.stderr).toBe('');
  expect(csv.stdout.trim().split(/\r?\n/)).toEqual([
    '"series","run","phase / start","phase / end"',
    '"A","01","7","10"',
    '"A","02","9","14"',
    '"B","01","12","16"',
    '"B","02","15","pending"',
  ]);
  const analysis = await run(
    'data',
    'analyze',
    html,
    '--table',
    '1',
    '--header-rows=2',
    '--metric',
    'phase / end',
    '--group-by',
    'series',
    '--fill-merged',
    'series',
    '--trace',
    '--json'
  );
  expect(analysis.stderr).toBe('');
  expect(JSON.parse(analysis.stdout)).toMatchObject({
    documentTable: { headerRows: 2, filledColumn: 'series' },
    quality: { recordCount: 4 },
    grouping: {
      groups: [
        { key: 'A', average: 12 },
        { key: 'B', average: 16 },
      ],
    },
    trace: { items: [{ record: 4, location: { table: 1, row: 6, column: 4 } }] },
  });
});
it('preserves source positions with different header depths on each side', async () => {
  await writeFile(
    join(cwd, 'old.csv'),
    'series,run,phase / start,phase / end\nA,01,7,10\nA,02,9,12\nB,01,12,16\nB,02,15,pending\n'
  );
  const keys = ['--key', 'series', '--key', 'run', '--fill-merged', 'series'];
  const forward = await run(
    'data',
    'compare',
    'old.csv',
    html,
    '--against-table',
    '1',
    '--against-header-rows',
    '2',
    ...keys,
    '--jsonl'
  );
  expect(forward.stderr).toBe('');
  expect(
    forward.stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
  ).toMatchObject([
    { type: 'start', revision: { documentTable: { headerRows: 2 } } },
    {
      type: 'changed',
      key: ['A', '02'],
      after: { location: { row: 4 } },
      cells: [{ column: 'phase / end', before: '12', after: '14' }],
    },
    { type: 'summary', counts: { unchanged: 3, changed: 1 } },
  ]);
  const back = await run(
    'data',
    'compare',
    html,
    'old.csv',
    '--table',
    '1',
    '--header-rows',
    '2',
    ...keys,
    '--json'
  );
  expect(JSON.parse(back.stdout).examples.changed[0].before.location.row).toBe(4);
});
it('counts the Markdown separator in addition to all header rows', async () => {
  await writeFile(
    join(cwd, 'grid.md'),
    '# Run\n\n| key | value |\n| --- | --- |\n| id | mm |\n| a | 2 |\n| b | pending |'
  );
  const report = await run(
    'data',
    'analyze',
    'grid.md',
    '--table',
    '1',
    '--header-rows',
    '2',
    '--metric',
    'value / mm',
    '--trace',
    '--json'
  );
  expect(JSON.parse(report.stdout).trace.items[0].location).toMatchObject({ line: 7, row: 4 });
});
it.each([
  ['doc', 'tables', html, '--header-rows', '0'],
  ['doc', 'tables', html, '--header-rows', '2.0'],
  ['doc', 'tables', html, '--header-rows', '7'],
  ['doc', 'tables', html, '--header-rows', '3'],
  ['data', 'analyze', 'absent.csv', '--header-rows', '2'],
  [
    'data',
    'compare',
    html,
    'absent.csv',
    '--table',
    '1',
    '--key',
    'run',
    '--against-header-rows',
    '2',
  ],
])('rejects an invalid header selection', async (...args) => {
  const r = await run(...args, '--json');
  expect(r.stdout).toBe('');
  expect(JSON.parse(r.stderr).error.code).toBe('OPTION_VALUE_INVALID');
});

it.each([
  [[], '--against-table'],
  [['--against-table', '7'], '--against-table'],
  [['--against-table', '0'], '--against-table'],
  [['--against-table', '1', '--against-header-rows', '3'], '--against-header-rows'],
] as const)(
  'suggests revision options for an invalid document selection %j',
  async (selection, expected) => {
    const r = await run(
      'data',
      'compare',
      html,
      html,
      '--key',
      'run',
      '--table',
      '1',
      '--header-rows',
      '2',
      '--jsonl',
      ...selection
    );
    expect(r.exitCode).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain(expected);
    expect(r.stderr).not.toMatch(/--(table|header-rows)\b/);
  }
);
it.each(['sample', 'inspect', 'clean', 'schema'])(
  'does not suggest a document selector for data %s',
  async (action) => {
    const r = await run('data', action, 'absent.csv', '--header-rows', '2', '--json');
    expect(r.stdout).toBe('');
    const { error } = JSON.parse(r.stderr);
    expect(error.fix).toContain('--header-rows');
    expect(error.fix).not.toContain('--table');
  }
);

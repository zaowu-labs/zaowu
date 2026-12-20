import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, beforeEach, afterEach } from 'vitest';
import { executeCli } from './run.js';

let cwd: string;
const write = (path: string, text: string) => writeFile(join(cwd, path), text);
const run = (...args: string[]) => executeCli(['data', 'compare', ...args], { cwd });
const key = ['--key', 'device', '--key', 'run'];
const mapping = ['--map-column=device=rig', '--map-column', ' value = reading '];
const args = ['a.csv', 'b.tsv', ...key, ...mapping];
const mapped = [
  { before: 'device', after: 'rig' },
  { before: 'value', after: 'reading' },
];

beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'zw-mapping-'));
  await write('a.csv', 'device,run,value,old\nA,01,2,x\nB,01,4,x\nA,1,5,x');
  await write('b.tsv', 'run\treading\trig\tnew\n01\t4\tB\tx\n1\t6\tA\tx\n02\t3\tA\tx');
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});

it('retains physical layout, added and removed fields, and a mapped compound key', async () => {
  const result = await run(...args, '--strict', '--json');
  expect(result.stderr).toBe('');
  expect(result.exitCode).toBe(1);
  const j = JSON.parse(result.stdout);
  expect(j).toMatchObject({
    key: ['device', 'run'],
    strictPassed: false,
    columns: { mapped, added: ['new'], removed: ['old'] },
    counts: { added: 1, removed: 1, changed: 1, unchanged: 1, changedCells: 1 },
    examples: {
      changed: [
        {
          key: ['A', '1'],
          cells: [{ column: 'value', beforeColumn: 3, afterColumn: 2, before: '5', after: '6' }],
        },
      ],
    },
  });
  const stream = await run(...args, '--strict', '--jsonl');
  expect(stream.exitCode).toBe(1);
  expect(stream.stdout.split('\n').map((s) => JSON.parse(s))).toMatchObject([
    {
      type: 'start',
      columns: j.columns,
      layout: {
        baseline: { headers: ['device', 'run', 'value', 'old'] },
        revision: { headers: ['run', 'reading', 'rig', 'new'] },
      },
    },
    { type: 'removed', key: ['A', '01'], values: ['A', '01', '2', 'x'] },
    { type: 'changed', key: ['A', '1'], cells: j.examples.changed[0].cells },
    { type: 'added', key: ['A', '02'], values: ['02', '3', 'A', 'x'] },
    { type: 'summary', counts: j.counts, strictPassed: false },
  ]);
  const text = (await run(...args)).stdout;
  expect(text).toContain('device → rig');
  expect(text).toContain('value → reading');
});

it('maps a projected label on the document side only when explicitly approved', async () => {
  await write('a.csv', 'device,run,value\nA,1,2\nA,2,3\n');
  await write(
    'a.html',
    '<table><tr><th>reading</th><th>rig</th><th>run</th></tr>' +
      '<tr><td>2</td><td rowspan="2">A</td><td>1</td></tr><tr><td>3</td><td>2</td></tr></table>'
  );
  const files = [
    'a.csv',
    'a.html',
    '--against-table',
    '1',
    ...key,
    ...mapping,
    '--json',
    '--strict',
  ];
  expect((await run(...files)).stderr).toContain('blank key');
  const result = await run(...files, '--fill-merged', 'device');
  expect(result.exitCode).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    identical: true,
    revision: { documentTable: { filledColumn: 'rig' } },
    columns: { mapped },
  });
});

it('resolves swaps simultaneously and permits Unicode and commas', async () => {
  await write('a.csv', '"站点,编号",x,y\n001,2,3');
  await write('b.tsv', 'id\ty\tx\n001\t2\t3');
  const r = await run(
    'a.csv',
    'b.tsv',
    '--key',
    '站点,编号',
    '--map-column',
    '站点,编号=id',
    '--map-column',
    'x=y',
    '--map-column',
    'y=x',
    '--strict',
    '--json'
  );
  expect(r.stderr).toBe('');
  expect(JSON.parse(r.stdout)).toMatchObject({ identical: true, counts: { unchanged: 1 } });
});

it.each([
  '',
  'no-pair',
  ' =b',
  'c=',
  'a=b=c',
  'x=x',
  'x'.repeat(257) + '=b',
  'value=run',
  'run=reading',
  'missing=abc',
  'value=missing',
  'device=abc',
  'old=rig',
])('rejects invalid or colliding pair %s before starting a stream', async (option) => {
  const r = await run(...args, '--map-column', option, '--jsonl');
  expect(r.exitCode).toBe(1);
  expect(r.stdout).toBe('');
  expect(JSON.parse(r.stderr).error.code).toMatch(/^OPTION_/);
});

it('does not steal a same-name match on either side', async () => {
  for (const pair of ['old=run', 'run=new']) {
    const r = await run(
      'a.csv',
      'b.tsv',
      ...key,
      '--map-column=device=rig',
      '--map-column',
      pair,
      '--jsonl'
    );
    expect(r.stdout).toBe('');
    expect(JSON.parse(r.stderr).error.why).toContain('shared');
  }
});

import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { executeCli } from './run.js';

let cwd: string;
beforeEach(async () => {
  cwd = await mkdtemp(path.join(tmpdir(), 'zw-insights-'));
  await writeFile(
    path.join(cwd, 'notes.md'),
    [
      '# 交付',
      '[![CI](badge)](link)',
      '~~~',
      'Risk: delay',
      '~~~',
      '## Plan',
      'The ＢＵＤＧＥＴ covers',
      'two deliveries.',
      'Risk: April delays.',
      'Risk: April delays.',
      'End.',
    ].join('\n')
  );
  await writeFile(
    path.join(cwd, 'orders.csv'),
    'day,team,price,qty\n2024-02-29,A,5,1\n2024-02-28,B,2,2\n2024-02-30,A,8,0\n2024-02-28,B,2,2\n2024-02-28,B,n/a,8\n'
  );
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});
const invoke = (...args: string[]) => executeCli(args, { cwd });
const json = async (...args: string[]) => {
  const r = await invoke(...args, '--json');
  expect(r.exitCode).toBe(0);
  expect(r.stderr).toBe('');
  return JSON.parse(r.stdout);
};
it('grounds evidence inside the correct section across soft wraps', async () => {
  const data = await json('doc', 'summary', 'notes.md', '--points', '2');
  expect(data.evidence).toEqual([
    { line: 7, endLine: 8, section: 'Plan', text: 'The ＢＵＤＧＥＴ covers\ntwo deliveries.' },
    { line: 9, section: 'Plan', text: 'Risk: April delays.' },
  ]);
  expect(
    (await json('doc', 'summary', 'notes.md', '--focus', 'budget covers two')).evidence
  ).toEqual([data.evidence[0]]);
  expect((await json('doc', 'summary', 'notes.md', '--focus', 'absent')).evidence).toEqual([]);
  expect((await invoke('doc', 'summary', 'notes.md', '--focus', 'budget')).stdout).toContain(
    '[L7–8 · Plan]'
  );
});
it('merges overlapping context without changing the matching lines', async () => {
  const result = await json('doc', 'search', 'notes.md', 'april', '--context', '1');
  expect(result.matches).toHaveLength(2);
  expect(result.context.map((item: { line: number }) => item.line)).toEqual([8, 9, 10, 11]);
  expect((await json('doc', 'search', 'notes.md', 'budget')).matches).toEqual([
    { text: 'The ＢＵＤＧＥＴ covers', line: 7 },
  ]);
});
it('marks partial long passages and never invents the quote', async () => {
  const text = '今日事项'.repeat(500) + '决定：订单于下周交付。';
  await writeFile(path.join(cwd, 'long.txt'), text);
  const { evidence } = await json('doc', 'summary', 'long.txt', '--focus', '订单');
  expect(evidence[0].partial).toBe(true);
  expect(evidence[0].text).toContain('订单');
  expect(text).toContain(evidence[0].text);
  const wide = 'x'.repeat(9000) + 'ＡＢＣ  订单';
  await writeFile(path.join(cwd, 'long.txt'), wide);
  const normalized = await json('doc', 'summary', 'long.txt', '--focus', 'abc 订单');
  expect(normalized.summary).toContain('ＡＢＣ  订单');
  expect(normalized.summary.length).toBeLessThanOrEqual(500);
  expect(wide).toContain(normalized.summary);
  await writeFile(path.join(cwd, 'long.txt'), '9'.repeat(9000) + 'Decision: check invoices.');
  expect((await json('doc', 'summary', 'long.txt')).summary).toContain('Decision: check invoices.');
});
it('explains different populations for groups, dates and complete pairs', async () => {
  const args = [
    'data',
    'analyze',
    'orders.csv',
    '--metric',
    'price',
    '--trend',
    'day',
    '--group-by',
    'team',
    '--correlate',
    'qty',
  ];
  const original = await readFile(path.join(cwd, 'orders.csv'));
  const data = await json(...args);
  expect(data.quality).toMatchObject({ duplicateCount: 1, duplicateRecords: [4] });
  expect(data.distributions[0].invalidRecords).toEqual([5]);
  expect(data.grouping).toMatchObject({
    groups: [
      { key: 'A', average: 6.5 },
      { key: 'B', average: 2 },
    ],
    excluded: 1,
  });
  expect(data.trend).toMatchObject({
    direction: 'up',
    excluded: 2,
    points: [
      { key: '2024-02-28', count: 2 },
      { key: '2024-02-29', count: 1 },
    ],
  });
  expect(data.correlation).toMatchObject({
    pairs: 4,
    coefficient: -1,
    rankCoefficient: -1,
    excluded: 1,
  });
  const human = await invoke(...args);
  expect(human.stdout).toContain('First to last: up');
  expect(human.stdout).toContain('Spearman ρ · -1');
  expect(human.stdout).toContain('invalid metric 1, invalid key 1 · 2 (records 3, 5)');
  expect(human.stdout).toContain('▁█');
  expect(human.stdout).toContain('Highest daily mean: 2024-02-29 (5, n=1)');
  expect(await readFile(path.join(cwd, 'orders.csv'))).toEqual(original);
});
it.each([
  ['doc', 'summary', 'notes.md', '--points', '0'],
  ['doc', 'summary', 'notes.md', '--points', '11'],
  ['doc', 'summary', 'notes.md', '--focus', ' '],
  ['doc', 'search', 'notes.md', 'risk', '--context', '6'],
  ['data', 'analyze', 'orders.csv', '--metric', 'missing'],
  ['data', 'analyze', 'orders.csv', '--metric', 'team'],
  ['data', 'analyze', 'orders.csv', '--group-by', 'team'],
  ['data', 'analyze', 'orders.csv', '--metric', 'price', '--correlate', 'price'],
])('diagnoses invalid options for %s %s', async (...args) => {
  const r = await invoke(...args, '--json');
  expect(r.exitCode).not.toBe(0);
  expect(r.stdout).toBe('');
  expect(JSON.parse(r.stderr)).toMatchObject({
    error: { code: 'OPTION_VALUE_INVALID', fix: expect.any(String) },
  });
});

it('keeps task-related prose ahead of badges and command examples', async () => {
  await writeFile(
    path.join(cwd, 'guide.md'),
    [
      '# Fleet',
      '[![CI](a.png)](b)',
      'Fleet tracks deliveries to local shops.',
      '',
      '## Usage',
      'Each action has its own help.',
      '',
      'The option `--dry=true` is rejected.',
    ].join('\n')
  );
  const result = await json('doc', 'summary', 'guide.md', '--points', '1');
  expect(result.summary).toBe('Fleet tracks deliveries to local shops.');
});

it('reports a small trend even if endpoint means display identically, with no flat chart', async () => {
  const base = 9007199254740990;
  await writeFile(
    path.join(cwd, 'large.csv'),
    ['day,score', '2024-02-27,' + base, '2024-03-01,' + base, '2024-03-01,' + (base + 1)].join('\n')
  );
  const args = ['data', 'analyze', 'large.csv', '--metric', 'score', '--trend', 'day'];
  const r = await invoke(...args);
  expect(r.stdout).toContain('First to last: up');
  expect(r.stdout).toContain('Mean change · +0.5');
  expect(r.stdout).toContain('2 of 4 calendar days');
  expect(r.stdout).toContain('round to the same value');
  expect(r.stdout).not.toContain('──');
  expect((await json(...args)).trend.change).toMatchObject({
    difference: 0.5,
    highestDay: '2024-03-01',
    missingDays: 2,
  });
});

it.each([
  ['0', '1', 'zero starting mean'],
  ['-1', '2', 'negative starting mean'],
  ['1e-300', '1e308', 'percentage outside numeric range'],
  ['1e308', '-1e308', 'outside numeric range · -200%'],
])('explains an unavailable comparison from %s to %s', async (a, b, expected) => {
  await writeFile(path.join(cwd, 'change.csv'), 'day,v\n2025-04-01,' + a + '\n2025-04-02,' + b);
  const r = await invoke('data', 'analyze', 'change.csv', '--metric', 'v', '--trend', 'day');
  expect(r.exitCode).toBe(0);
  expect(r.stdout).toContain(expected);
  expect(r.stdout).not.toMatch(/NaN|Infinity/);
});

it('explains the direction reversal and exposes both contributions', async () => {
  const rows = ['date,name,value', '2024-01-01,b,5', '2024-01-02,a,51'];
  for (let i = 0; i < 4; i++) rows.push('2024-01-01,a,50', '2024-01-02,b,6');
  await writeFile(path.join(cwd, 'mix.csv'), rows.join('\n'));
  const args = [
    'data',
    'analyze',
    'mix.csv',
    '--metric',
    'value',
    '--trend',
    'date',
    '--group-by',
    'name',
  ];
  const r = await invoke(...args);
  expect(r.stdout).toContain('Direction reversed');
  expect(r.stdout).toContain('first-day shares · +1');
  expect(r.stdout).toContain('change from group shares · -27');
  expect((await json(...args)).trend).toMatchObject({
    change: { difference: -26 },
    byGroup: { effects: { withinGroups: 1, mix: -27 } },
  });
  const guide = await json('help', '--search', '占比变化');
  expect(guide.matches[0].example).toContain('bench-series.csv');
});

it('explains rounded changes even when only groups lose precision', async () => {
  const file = path.join(cwd, 'groups.csv');
  const args = ['data', 'analyze', 'groups.csv', '--metric', 'v', '--trend', 'day'];
  const sample = (n: number, sign = 1, group = 'A') => [
    'day,g,v',
    `2025-02-01,${group},${sign * n}`,
    `2025-02-01,${group},${sign * (n - 1)}`,
    `2025-02-02,${group},${sign * n}`,
  ];
  const rows = sample(Number.MAX_SAFE_INTEGER);
  const note = 'Changes use means before rounding';
  await writeFile(file, rows.join('\n'));
  const overall = (await invoke(...args)).stdout;
  expect(overall).toContain('Mean change · +0.5');
  expect(overall).toContain(note);

  await writeFile(file, [...rows, ...sample(Number.MAX_SAFE_INTEGER, -1, 'B').slice(1)].join('\n'));
  expect((await invoke(...args)).stdout).not.toContain(note);
  const grouped = (await invoke(...args, '--group-by', 'g')).stdout;
  expect(grouped).toContain('First to last: flat');
  expect(grouped).toContain('up (+0.5)');
  expect(grouped).toContain('down (-0.5)');
  expect(grouped).toContain(note);

  await writeFile(file, sample(10).join('\n'));
  expect((await invoke(...args, '--group-by', 'g')).stdout).not.toContain(note);
});

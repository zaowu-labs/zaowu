import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { it, expect, beforeEach, afterEach } from 'vitest';
import { executeCli } from './run.js';

let cwd: string;
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'zw-weights-'));
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});
const args = ['data', 'analyze', '--metric', 'score', '--weight', 'n'];
const table = ['input.html', '--table', '1'];

it('reports both directions without attributing a cause', async () => {
  const source =
    'day,bench,score,n\n2025-02-01,A,80,5\n2025-02-01,B,10,1\n2025-02-02,A,90,1\n2025-02-02,B,20,5\n';
  const output = await executeCli([...args, '--stdin', '--trend', 'day', '--group-by', 'bench'], {
    cwd,
    stdin: Readable.from([source]),
  });
  expect(output).toMatchObject({ exitCode: 0, stderr: '' });
  for (const part of [
    'Weight column n · total 12 · 4 contributing rows',
    'Row statistics before weighting',
    'First to last: down',
    'Equal-row trend on the same records · up · 45 → 55',
    'Weighting reverses',
    'Weight shares changed',
    '80 (n=1 · weight 5)',
  ])
    expect(output.stdout).toContain(part);
});

it('reports invalid weights at the original line without revealing text', async () => {
  const source = 'score,n\n1,2\n2,secret\n3,-2\n4,0\n5,\n6,1e400';
  const output = await executeCli([...args, '--trace', '--stdin'], {
    cwd,
    stdin: Readable.from([source]),
  });
  expect(output).toMatchObject({ exitCode: 0, stderr: '' });
  expect(output.stdout).toContain('Excluded from weighting · 5');
  expect(output.stdout).toContain('Record 2 · line 3 · invalid weight in n');
  expect(output.stdout).not.toContain('secret');
});

it('fills a grouping label while retaining the weight location and original table row', async () => {
  await writeFile(
    join(cwd, table[0]),
    '<table><tr><th>team</th><th>score</th><th>n</th></tr>' +
      '<tr><td rowspan="3">A</td><td>10</td><td>3</td></tr><tr><td>50</td><td>1</td></tr>' +
      '<tr><td>100</td><td>0</td></tr></table>'
  );
  const flags = [...args, ...table, '--where', 'team=A', '--group-by', 'team', '--json', '--trace'];
  const rejected = await executeCli(flags, { cwd });
  expect(rejected.exitCode).toBe(1);
  const result = await executeCli([...flags, '--fill-merged', 'team'], { cwd });
  expect(result).toMatchObject({ exitCode: 0, stderr: '' });
  expect(JSON.parse(result.stdout)).toMatchObject({
    grouping: {
      weight: 'n',
      groups: [{ key: 'A', average: 20, rowAverage: 30, weightSum: 4, count: 2 }],
    },
    trace: {
      items: [
        {
          record: 3,
          reason: 'zeroWeight',
          column: 'n',
          location: { kind: 'table', table: 1, row: 4, column: 3 },
        },
      ],
    },
  });
});

it.each([
  '<tr><td>2</td><td rowspan="2">4</td></tr><tr><td>4</td></tr>',
  '<tr><td rowspan="2">4</td><td>2</td></tr><tr><td>4</td></tr>',
  '<tr><td colspan="2">4</td></tr><tr><td>4</td><td>1</td></tr>',
])('refuses shared measurements and weights in %s', async (rows) => {
  await writeFile(
    join(cwd, table[0]),
    '<table><tr><th>score</th><th>n</th></tr>' + rows + '</table>'
  );
  const result = await executeCli([...args, ...table, '--json'], { cwd });
  expect(result).toMatchObject({ exitCode: 1, stdout: '' });
  expect(JSON.parse(result.stderr).error).toMatchObject({
    code: 'OPTION_VALUE_INVALID',
    fix: expect.stringContaining('unmerged'),
  });
});

it.each([
  ['--weight'],
  ['--weight', 'n'],
  ['--metric', 'score', '--weight', 'score'],
  ['--metric', 'score', '--weight', 'n', '--correlate', 'other'],
])('preserves the error channel on %j', async (...flags) => {
  const r = await executeCli(['data', 'analyze', '--stdin', '--json', ...flags], {
    cwd,
    stdin: Readable.from(['score,n,other\n5,1,10']),
  });
  expect(r).toMatchObject({ exitCode: 1, stdout: '' });
  expect(JSON.parse(r.stderr).error.fix).toBeTruthy();
});

it('uses the last weight selector and discloses the column used', async () => {
  const result = await executeCli([...args, '--weight=other', '--stdin', '--json'], {
    cwd,
    stdin: Readable.from(['score,n,other\n10,1,3\n30,3,1']),
  });
  expect(JSON.parse(result.stdout).weighted).toMatchObject({ column: 'other', average: 15 });
});

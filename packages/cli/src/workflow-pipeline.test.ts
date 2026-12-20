import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { it, expect, beforeEach, afterEach } from 'vitest';
import { executeCli } from './run.js';

let cwd: string;
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'zw-pipeline-'));
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});

it('passes quoted and multiline table cells through raw stdout without metadata', async () => {
  await writeFile(
    join(cwd, 'a.html'),
    '<table><tr><th>team</th><th>v</th><th>note</th></tr><tr><td rowspan="2">甲</td><td>3</td><td>1,2<br>"3"</td></tr><tr><td>x</td><td></td></tr></table>'
  );
  const raw = await executeCli(['doc', 'tables', 'a.html', '--raw', '--fill-merged', 'team'], {
    cwd,
  });
  expect(raw).toMatchObject({ exitCode: 0, stderr: '' });
  const data = await executeCli(
    ['data', 'analyze', '--stdin', '--metric', 'v', '--group-by', 'team', '--trace', '--json'],
    { cwd, stdin: Readable.from([raw.stdout]) }
  );
  expect(data).toMatchObject({ exitCode: 0, stderr: '' });
  expect(JSON.parse(data.stdout)).toMatchObject({
    grouping: { groups: [{ key: '甲', average: 3 }] },
    trace: { items: [{ location: { start: 4, end: 4 } }] },
  });
});
it('selects one table for CSV and rejects ambiguous exports', async () => {
  await writeFile(join(cwd, 'a.md'), 'x|y\n---|---\na|b\n\nc|d\n---|---\n1|2');
  const cmd = ['doc', 'tables', 'a.md', '--raw'];
  expect(await executeCli(cmd, { cwd })).toMatchObject({ exitCode: 1, stdout: '' });
  expect((await executeCli([...cmd, '--table', '2'], { cwd })).stdout).toContain('"1","2"');
});
it.each([
  'data analyze --stdin a.csv',
  'data analyze --stdin --sheet All',
  'data analyze --format csv a.csv',
  'data analyze --stdin --format xlsx',
  'doc tables a.md --table 0',
  'doc tables a.md --fill-merged label',
  'dev review --strict --ai',
])('rejects conflicting flags before reading input for %s', async (command) => {
  const r = await executeCli([...command.split(' '), '--json'], { cwd });
  expect(r).toMatchObject({ exitCode: 1, stdout: '' });
  expect(JSON.parse(r.stderr).error.code).toBe('OPTION_VALUE_INVALID');
});
it('keeps the report on stdout when a CI gate fails or coverage is incomplete', async () => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  const put = (file: string, text: string) => writeFile(join(cwd, file), text);
  await put('api.ts', 'export function f(value:number){}');
  await put('caller.ts', 'import {f} from "./api";\nf(42);');
  git('init', '--quiet');
  git('add', '--', 'api.ts', 'caller.ts');
  const human = async () =>
    (await executeCli(['dev', 'review', '--worktree', '--impact', '--strict', '--human'], { cwd }))
      .stdout;
  const check = async (code: number) => {
    const r = await executeCli(['dev', 'review', '--worktree', '--impact', '--strict', '--json'], {
      cwd,
    });
    expect(r).toMatchObject({ exitCode: code, stderr: '' });
    const report = JSON.parse(r.stdout);
    expect(report.strictPassed).toBe(code === 0);
    return report.reviewChecks;
  };
  await put('api.ts', 'export function f(value:string){}');
  const broken = await human();
  expect(broken).toContain('caller.ts:2:3 TS2345');
  expect(broken).toContain('Compare call arguments');
  expect(broken).toContain('Upstream changes · api.ts');
  expect(await check(1)).toEqual({ callerErrors: 1, incompleteConsumers: 0, warnings: 0 });
  await put('api.ts', 'export function f(value:number|string){}');
  expect(await check(0)).toEqual({ callerErrors: 0, incompleteConsumers: 0, warnings: 0 });
  await put('caller.ts', 'import "./missing";\nimport {f} from "./api";\nf(42);');
  git('add', '--', 'caller.ts');
  expect(await check(1)).toMatchObject({ incompleteConsumers: 1 });
  expect(await human()).toContain('Missing local modules limited these callers to import checks.');
}, 20000);

it('uses Git versions of tsconfig paths even if only the config changed', async () => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  const config = (target: string) =>
    writeFile(
      join(cwd, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { paths: { '@/lib': [target] } } })
    );
  await writeFile(join(cwd, 'use.ts'), 'import {f} from "@/lib";\nf(1);');
  await writeFile(join(cwd, 'api.ts'), 'export function f(n:number){}');
  await writeFile(join(cwd, 'next.ts'), 'export function f(n:string){}');
  await config('api.ts');
  git('init', '--quiet');
  git('add', '--', 'api.ts', 'use.ts', 'next.ts', 'tsconfig.json');
  await config('next.ts');
  const r = await executeCli(['dev', 'review', '--worktree', '--impact', '--strict', '--json'], {
    cwd,
  });
  expect(r).toMatchObject({ exitCode: 1, stderr: '' });
  expect(JSON.parse(r.stdout).impact).toMatchObject({
    changedSources: 0,
    project: { changedConfigs: 1, aliasImports: 1 },
    issues: [{ filePath: 'use.ts', line: 2, column: 3, code: 2345, sources: ['tsconfig.json'] }],
  });
}, 15000);

it('bounds terminal untracked previews while retaining the full JSON inventory', async () => {
  execFileSync('git', ['init', '--quiet'], { cwd });
  for (let i = 0; i < 23; i++)
    await writeFile(join(cwd, 'untracked-' + String(i).padStart(2, '0')), 'content');
  const command = ['dev', 'review', '--worktree'];
  const human = await executeCli([...command, '--human'], { cwd });
  expect(human.stdout).toContain('3 more paths');
  expect(human.stdout).not.toContain('untracked-22');
  const json = await executeCli([...command, '--json'], { cwd });
  expect(JSON.parse(json.stdout).summary.untrackedFiles).toHaveLength(23);
});

it('reviews a complete patch larger than the default process buffer and reports overflow explicitly', async () => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  git('init', '--quiet');
  const doc = join(cwd, 'note.md');
  await writeFile(doc, ('x'.repeat(110) + '\n').repeat(10000));
  git('add', '--', 'note.md');
  const command = ['dev', 'review', '--staged', '--json'];
  const result = await executeCli(command, { cwd });
  expect(result.exitCode).toBe(0);
  expect(JSON.parse(result.stdout).summary.additions).toBe(10000);
  await writeFile(doc, 'private input\n' + 'x'.repeat(8 * 1024 * 1024));
  git('add', '--', 'note.md');
  const fail = await executeCli(command, { cwd });
  expect(fail).toMatchObject({ exitCode: 1, stdout: '' });
  expect(fail.stderr).not.toContain('private input');
  expect(JSON.parse(fail.stderr).error.message).toContain('read limit');
});

it('groups repeated advice without hiding a high priority finding or reducing CI counts', async () => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  git('init', '--quiet');
  for (let n = 0; n < 22; n++)
    await writeFile(join(cwd, 'path' + n + '.ts'), 'writeFile("example", "text");\n');
  await writeFile(join(cwd, 'zzz.ts'), 'execFileSync("git", ["status"]);');
  git('add', '--', '.');
  const cmd = ['dev', 'review', '--strict', '--staged'];
  const human = await executeCli([...cmd, '--human'], { cwd });
  expect(human.exitCode).toBe(1);
  expect(human.stdout).toContain('Shell execution added');
  expect(human.stdout).toContain('19 more with this guidance');
  expect(human.stdout).toContain('3 more hunks');
  const report = JSON.parse((await executeCli([...cmd, '--json'], { cwd })).stdout);
  expect(report.reviewChecks.warnings).toBe(
    report.findings.filter((item: { severity: string }) => item.severity === 'warning').length
  );
  expect(report.diffHunks).toHaveLength(23);
});

it('shows selected table dimensions, sample limits and merge or padding guidance before export', async () => {
  await writeFile(
    join(cwd, 'report.md'),
    'a|a|c|d|e|f|g\n---|---|---|---|---|---|---\na\\|b|x\n2|3|4|5|6|7|8\n2|3|4|5|6|7|8\n2|3|4|5|6|7|8'
  );
  const inspect = async (file: string) =>
    (await executeCli(['doc', 'tables', file, '--human'], { cwd })).stdout;
  const report = await inspect('report.md');
  for (const part of [
    '4 data rows × 7 columns',
    'lines 1–6',
    '"a|b"',
    '1 more row',
    '1 short row padded',
    'Check blank or repeated headers',
  ])
    expect(report).toContain(part);
  await writeFile(join(cwd, 'notes.md'), 'No rows');
  expect(await inspect('notes.md')).toContain('No structured tables');
  await writeFile(
    join(cwd, 'report.html'),
    '<table><tr><th colspan=2>Name<tr><td>one<td>two</table>'
  );
  expect(await inspect('report.html')).toContain('1 merged region.');
});
it('explains a missing value with its physical location without disclosing other cells', async () => {
  const r = await executeCli(
    ['data', 'analyze', '--stdin', '--metric', 'x', '--group-by', 'region', '--trace', '--human'],
    { cwd, stdin: Readable.from(['x,region,note\n1,A,"two\nlines"\n,B,private-note']) }
  );
  expect(r.stdout).toContain('missing metric 1 (record 2)');
  expect(r.stdout).toContain('Record 2 · line 4 · missing value in x');
  expect(r.stdout).not.toContain('private-note');
});

it('distinguishes changed conditions from generic size reminders in the first locations', async () => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  git('init', '--quiet');
  const file = join(cwd, 'limits.py');
  await writeFile(file, 'def accept(n):\n    return n >= 42\n');
  git('add', '--', 'limits.py');
  await writeFile(file, 'def accept(n):\n    return n > 42\n');
  const r = await executeCli(['dev', 'review', '--worktree', '--human'], { cwd });
  expect(r.stdout.split('Categories:')[0]).toContain('limits.py:2 · Comparison boundary changed');
});

it('puts caller and application locations before repeated test advice in large reviews', async () => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  git('init', '--quiet');
  for (let n = 0; n < 24; n++)
    await writeFile(join(cwd, 'alpha' + n + '.test.ts'), 'writeFile("demo","");\n');
  await writeFile(join(cwd, 'run.ts'), 'execFileSync("git",["status"]);\n');
  await writeFile(join(cwd, 'zzzz.ts'), 'writeFile("second","");');
  await writeFile(join(cwd, 'zzz.ts'), 'export const n:number = "bad";\nwriteFile("demo","");');
  git('add', '--', '.');
  const cmd = ['dev', 'review', '--staged', '--impact', '--strict'];
  const human = await executeCli([...cmd, '--human'], { cwd });
  const json = JSON.parse((await executeCli([...cmd, '--json'], { cwd })).stdout);
  expect(human.exitCode).toBe(1);
  const top = human.stdout.split('\n').slice(0, 16).join('\n');
  expect(top).toContain('Warnings ' + json.reviewChecks.warnings);
  expect(top).toContain('TS2322');
  expect(top).toContain('run.ts:1');
  expect(top).toContain('zzz.ts:2');
  expect(top).toContain('zzzz.ts:1');
  expect(top).not.toContain('.test.ts');
  expect(
    json.findings.filter((f: { category: string }) => f.category === 'filesystem')
  ).toHaveLength(26);
  expect(human.stdout).not.toContain('"bad"');
}, 15000);

it('rejects newly optional calls in strict review and suggests how to check the receiver', async () => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  git('init', '--quiet');
  const api = join(cwd, 'api.ts');
  await writeFile(api, 'export interface Api { load:()=>string }');
  await writeFile(
    join(cwd, 'client.ts'),
    'import {Api} from "./api";\nexport function run(privateApi:Api){return privateApi.load()}'
  );
  git('add', '--', 'api.ts', 'client.ts');
  await writeFile(api, 'export interface Api { load?:()=>string }');
  const args = ['dev', 'review', '--worktree', '--impact', '--strict'];
  const json = await executeCli([...args, '--json'], { cwd });
  expect(json).toMatchObject({ exitCode: 1, stderr: '' });
  expect(JSON.parse(json.stdout)).toMatchObject({
    strictPassed: false,
    reviewChecks: { callerErrors: 1 },
    impact: { issues: [{ code: 2722, filePath: 'client.ts', line: 2, kind: 'nullability' }] },
  });
  const human = await executeCli([...args, '--human'], { cwd });
  expect(human.stdout).toContain('TS2722');
  expect(human.stdout).toContain('Guard the optional call');
  expect(human.stdout).not.toContain('privateApi');
}, 15000);

it('distinguishes dynamic Python skips from broken expanded calls in the strict report', async () => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  git('init', '--quiet');
  const api = join(cwd, 'api.py');
  await writeFile(api, 'def take(*args, **kwargs): pass\n');
  const lines = [
    'from api import take',
    'take(*(1, 2))',
    'take(*[1], **{"privateKey": 3})',
    'take(**{})',
    'take(*dynamicValue)',
    'take(value for key, value in rows)',
    'def fn(take): take()',
  ];
  await writeFile(join(cwd, 'use.py'), lines.join('\n') + '\n');
  git('add', '--', 'api.py', 'use.py');
  await writeFile(api, 'def take(value): pass\n');
  const args = ['dev', 'review', '--worktree', '--impact', '--strict'];
  const r = await executeCli([...args, '--json'], { cwd });
  expect(r.stderr).toBe('');
  expect(r.exitCode).toBe(1);
  expect(JSON.parse(r.stdout)).toMatchObject({
    strictPassed: false,
    reviewChecks: { callerErrors: 3 },
    impact: {
      python: {
        checkedCalls: 4,
        skippedCalls: 2,
        issues: [{ line: 2 }, { line: 3 }, { line: 4 }],
        skippedExamples: [
          { line: 5, reason: 'dynamicArguments' },
          { line: 7, reason: 'shadowed' },
        ],
      },
    },
  });
  const human = await executeCli(args, { cwd });
  expect(human.stdout).toContain('Python calls needing manual review · 2');
  expect(human.stdout).toContain('use.py:5:1 · The expanded arguments');
  expect(human.stdout).toContain('A local binding shadows');
  expect(r.stdout + human.stdout).not.toMatch(/privateKey|dynamicValue/);
  await writeFile(join(cwd, 'use.py'), [lines[0], lines[4], lines[5], lines[6]].join('\n') + '\n');
  const repaired = await executeCli([...args, '--json'], { cwd });
  expect(JSON.parse(repaired.stdout)).toMatchObject({
    strictPassed: true,
    impact: { python: { skippedCalls: 2, issues: [] } },
  });
});
it('explains definite runtime spread regressions and leaves ambiguous calls visible after repair', async () => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  git('init', '-q');
  const api = join(cwd, 'api.py');
  const caller = join(cwd, 'wrapper.py');
  const body = (extra: string) =>
    'def process(*privateRows, **options):\n    from api import report as emit\n    emit(*privateRows' +
    extra +
    ')\n    emit(*privateRows, **options)\n';
  await writeFile(api, 'def report(*rows, unit=None): pass\n');
  await writeFile(caller, body(''));
  git('add', '--', 'api.py', 'wrapper.py');
  await writeFile(api, 'def report(*rows, unit): pass\n');
  const args = ['dev', 'review', '--worktree', '--impact', '--strict'];
  const issue = await executeCli(args, { cwd });
  expect(issue.exitCode).toBe(1);
  expect(issue.stdout).toContain('Runtime spreads with a definite outcome · 1');
  expect(issue.stdout).toContain(
    'wrapper.py:3:5 (missing-argument) · No expansion can fix this call.'
  );
  expect(issue.stdout).toContain('wrapper.py:4:5 · The expanded arguments');
  await writeFile(caller, body(', unit="privateUnit"'));
  const repair = await executeCli([...args, '--json'], { cwd });
  expect(repair.exitCode).toBe(0);
  expect(JSON.parse(repair.stdout)).toMatchObject({
    strictPassed: true,
    impact: { python: { checkedCalls: 1, dynamicCallsChecked: 1, skippedCalls: 1, issues: [] } },
  });
  expect(issue.stdout + repair.stdout).not.toMatch(/privateRows|privateUnit/);
});

it('prioritizes the requested metric and preserves all assigned names without annotating raw CSV', async () => {
  const source =
    Array(8).fill('').concat(['test', 'test', 'test_2']).join(',') +
    '\n' +
    Array(8).fill('0').concat(['4', '10', '30']).join(',') +
    '\n';
  await writeFile(join(cwd, 'header.csv'), source);
  const cmd = ['data', 'analyze', 'header.csv', '--metric', 'test_3'];
  const human = await executeCli([...cmd, '--human'], { cwd });
  expect(human.stdout).toContain('Column 10 → test_3 (test kept by column 9)');
  expect(human.stdout).toContain('3 more');
  const report = JSON.parse((await executeCli([...cmd, '--json'], { cwd })).stdout);
  expect(report.headerAdjustments).toHaveLength(9);
  expect(report.numericColumns[0].average).toBe(10);
  const raw = await executeCli(['data', 'clean', 'header.csv', '--raw'], { cwd });
  expect(raw.stderr).toBe('');
  expect(raw.stdout.split('\n')[0]).toBe(
    [...Array.from({ length: 8 }, (_, i) => 'column_' + (i + 1)), 'test', 'test_3', 'test_2'].join(
      ','
    )
  );
});

it('locates ambiguous headers in a comparison while preserving the original table and raw pipe', async () => {
  await writeFile(join(cwd, 'source.csv'), 'id,ms\nx,1\n');
  await writeFile(join(cwd, 'other.md'), 'id|ms|ms|ms_2\n---|---|---|---\nx|1|999|12\n');
  const original = ['doc', 'tables', 'other.md', '--table', '1'];
  expect((await executeCli([...original, '--human'], { cwd })).stdout).toContain(
    'Column 3 repeats column 2'
  );
  const stream = await executeCli(
    ['data', 'compare', 'source.csv', 'other.md', '--against-table', '1', '--key', 'id', '--jsonl'],
    { cwd }
  );
  expect(stream).toMatchObject({ stdout: '', exitCode: 1 });
  expect(JSON.parse(stream.stderr).error).toMatchObject({
    why: expect.stringContaining('Table 1 · column 3 repeats column 2'),
    fix: expect.stringContaining('--against-header-rows'),
  });
  const raw = await executeCli([...original, '--raw'], { cwd });
  const report = await executeCli(['data', 'analyze', '--stdin', '--metric', 'ms_2', '--json'], {
    cwd,
    stdin: Readable.from([raw.stdout]),
  });
  expect(JSON.parse(report.stdout)).toMatchObject({
    numericColumns: [{ average: 12 }],
    headerAdjustments: [{ column: 3, name: 'ms_3' }],
  });
});

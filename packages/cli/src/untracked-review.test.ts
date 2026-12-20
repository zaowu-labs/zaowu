import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile, link, symlink, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, beforeEach, afterEach } from 'vitest';
import { executeCli } from './run.js';
import { runSystemCommand } from './system-command.js';

let root: string;
const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: root, stdio: 'pipe', encoding: 'utf8' });
const put = (name: string, text: string | Buffer) => writeFile(join(root, name), text);
const run = (...flags: string[]) =>
  executeCli(['dev', 'review', ...flags, '--json'], { cwd: join(root, 'src') });
const include = ['--worktree', '--impact', '--include-untracked'];

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'zw-untracked-'));
  await mkdir(join(root, 'src'));
  git('init', '--quiet');
  await put('api.ts', 'export function f(n:number) { return n; }\n');
  await put('api.py', 'def f(n): pass\n');
  await put('.gitignore', 'ignored.ts\n');
  git('add', '--', 'api.ts', 'api.py', '.gitignore');
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it('compares new direct callers once from a nested directory without writing the index or objects', async () => {
  await put('src/new file.ts', 'import {f} from "../api";\r\nf("private-value");');
  await put('调用.py', 'from api import f\nf()\n');
  await put('ignored.ts', Buffer.from([0, 255]));
  await put('notes.md', Buffer.from([0, 255]));
  const index = join(root, '.git', 'index'),
    objects = join(root, '.git', 'objects');
  const before = await readFile(index),
    paths = await readdir(objects, { recursive: true });
  const listed = JSON.parse((await run('--worktree', '--impact')).stdout);
  expect(listed.impact.untracked).toBeUndefined();
  expect(listed.impact.issues).toEqual([]);
  expect(listed.summary.additions).toBe(0);
  const result = await run(...include, '--strict');
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toBe('');
  expect(result.stdout).not.toContain('private-value');
  const report = JSON.parse(result.stdout);
  expect(report.summary.additions).toBe(4);
  expect(report.reviewChecks).toMatchObject({ callerErrors: 2, incompleteConsumers: 0 });
  expect(report.impact.untracked).toEqual({
    included: ['src/new file.ts', '调用.py'],
    listedOnly: 1,
  });
  expect(report.impact.issues).toMatchObject([
    { filePath: 'src/new file.ts', line: 2, code: 2345 },
  ]);
  expect(report.impact.python.issues).toMatchObject([
    { filePath: '调用.py', line: 2, kind: 'missing-argument' },
  ]);
  expect(report.diffHunks).toHaveLength(2);
  expect(await readFile(index)).toEqual(before);
  expect(await readdir(objects, { recursive: true })).toEqual(paths);
});

it('accepts a directory alias for the working tree and rejects a different physical root', async () => {
  const parent = await mkdtemp(join(tmpdir(), 'zw-repo-identity-'));
  const alias = join(parent, 'my checkout');
  try {
    await symlink(root, alias, process.platform === 'win32' ? 'junction' : 'dir');
    await put('src/addition.ts', 'export const x = 1;\n');
    const review = (top: string) =>
      executeCli(['dev', 'review', ...include, '--json'], {
        cwd: join(alias, 'src'),
        commandRunner: (name, args, options) =>
          name === 'git' && args.includes('--show-toplevel')
            ? top + '\r\n'
            : runSystemCommand(name, args, options),
      });
    const same = await review(root);
    expect(same.stderr).toBe('');
    expect(JSON.parse(same.stdout).impact.untracked.included).toEqual(['src/addition.ts']);
    const other = await review(parent);
    expect(other.exitCode).toBe(1);
    expect(other.stdout).toBe('');
    expect(JSON.parse(other.stderr).error.why).toContain('outside the reported working tree');
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

it('uses a new dependency for an edited caller and keeps the staging warning', async () => {
  await put('user.ts', 'export const n=1;\n');
  git('add', '--', 'user.ts');
  await put('user.ts', 'import {f} from "./new";\nf(5);\n');
  await put('new.ts', 'export function f(x:number){return x;}\n');
  await put('empty.ts', '');
  const without = JSON.parse((await run('--worktree', '--impact')).stdout);
  expect(without.impact.incompleteConsumers).toBe(1);
  const report = JSON.parse((await run(...include)).stdout);
  expect(report.impact).toMatchObject({
    incompleteConsumers: 0,
    issues: [],
    unresolvedRelativeImports: 0,
  });
  expect(
    report.findings.some((f: { title: string }) => f.title === 'Untracked files detected')
  ).toBe(true);
  const human = await executeCli(['dev', 'review', ...include], { cwd: root });
  expect(human.stdout).toContain('[included] new.ts');
  expect(human.stdout).not.toContain('Untracked files are listed by name only');
});
it('fails closed for binary, malformed and excessive sources', async () => {
  for (const data of [
    Buffer.from([0]),
    Buffer.from([255]),
    'x\n'.repeat(250001),
    'x'.repeat(8 * 1024 * 1024),
  ]) {
    await put('new.ts', data);
    const r = await run(...include);
    expect(r.stdout).toBe('');
    expect(JSON.parse(r.stderr).error.code).toBe('GIT_COMMAND_FAILED');
  }
});
it.skipIf(process.platform === 'win32')(
  'never follows links or reads multiply linked files',
  async () => {
    for (const create of [symlink, link]) {
      const path = join(root, 'new.ts');
      await create(join(root, 'api.ts'), path);
      const result = await run(...include);
      expect(JSON.parse(result.stderr).error.code).toBe('GIT_COMMAND_FAILED');
      await rm(path);
    }
  }
);
it.each([
  [],
  ['--impact'],
  ['--worktree'],
  ['--staged', '--impact'],
  ['--base', 'main', '--impact'],
  ['--worktree', '--ai', '--impact'],
])('rejects implicit or incompatible modes %s', async (...flags: string[]) => {
  const r = await run('--include-untracked', ...flags);
  expect(JSON.parse(r.stderr).error.code).toBe('OPTION_VALUE_INVALID');
});

it('rejects standalone type regressions without inflating the caller count or leaking values', async () => {
  await put('src/alone.ts', 'export const score:number = 3;\n');
  await put('src/old.ts', 'export const old:number = "existing";\n');
  git('add', '--', 'src/alone.ts', 'src/old.ts');
  await put('src/alone.ts', 'export const score:number = "invalid-literal";\n');
  await put('src/old.ts', '// moved\nexport const old:number = "existing";\n');
  await put('src/fresh.ts', 'function read(n:number){};\nread(false);\n');
  const r = await run(...include, '--strict');
  expect(r.stderr).toBe('');
  const data = JSON.parse(r.stdout);
  expect(data.impact).toMatchObject({ consumers: 0, standaloneChecks: 3, incompleteConsumers: 0 });
  expect(data.impact.issues).toMatchObject([
    { filePath: 'src/alone.ts', line: 1, code: 2322, sources: ['src/alone.ts'] },
    { filePath: 'src/fresh.ts', line: 2, code: 2345 },
  ]);
  expect(data.reviewChecks.callerErrors).toBe(2);
  expect(r.stdout).not.toContain('invalid-literal');
  const tracked = await run('--worktree', '--impact', '--strict');
  expect(JSON.parse(tracked.stdout).impact.issues).toHaveLength(1);
  await put('src/alone.ts', 'export const score:number = 5;\n');
  await put('src/fresh.ts', 'export const value = 0;\n');
  await put('src/old.ts', 'export const old:number = 4;\n');
  git('add', '--', 'src');
  expect((await run('--staged', '--impact', '--strict')).exitCode).toBe(0);
}, 15000);

it('includes new re-export targets only when requested, preserving old and new public paths', async () => {
  await put('package.json', JSON.stringify({ name: 'clock', exports: './src/index.ts' }));
  await put('src/index.ts', 'export function read(offset=0){return offset}');
  git('add', '--', '.');
  await put('src/index.ts', 'export {read} from "./new";');
  await put('src/new.ts', 'export function read(offset:number){return offset}');
  const flags = ['--worktree', '--public-api'];
  const hidden = JSON.parse((await run(...flags)).stdout);
  expect(hidden.impact.publicApi).toMatchObject({
    issues: [],
    gaps: 1,
    examples: [{ reason: 'incomplete-surface' }],
  });
  const includeNew = [...flags, '--include-untracked'];
  const r = await run(...includeNew, '--strict');
  expect(r).toMatchObject({ exitCode: 1, stderr: '' });
  expect(JSON.parse(r.stdout)).toMatchObject({
    reviewChecks: { apiBreaks: 1, apiGaps: 0 },
    impact: {
      publicApi: {
        entries: [
          { entry: 'clock', before: 'src/index.ts', after: 'src/index.ts', checkedExports: 1 },
        ],
        issues: [{ kind: 'call-arity', argumentCount: 0, after: { filePath: 'src/new.ts' } }],
      },
    },
  });
  const text = await executeCli(['dev', 'review', ...includeNew, '--human'], { cwd: root });
  expect(text.stdout).toContain('Calls with 0 arguments');
  expect(text.stdout).toContain('Before src/index.ts:1:1 → now src/new.ts:1:1');
  expect(text.stdout).not.toContain('offset:number');
  expect(text.exitCode).toBe(0);
});
it('keeps an unavailable baseline visible and separates public checks from AI', async () => {
  await put('src/only.ts', 'export const n=0');
  git('add', '--', '.');
  await put('src/only.ts', 'export const n=1');
  const flags = ['--worktree', '--public-api'];
  const r = await run(...flags, '--strict');
  expect(r).toMatchObject({ exitCode: 1, stderr: '' });
  expect(JSON.parse(r.stdout)).toMatchObject({
    reviewChecks: { warnings: 0, apiBreaks: 0, apiGaps: 1 },
    strictPassed: false,
    impact: { publicApi: { entries: [], examples: [{ reason: 'no-public-entry' }] } },
  });
  const invalid = await run(...flags, '--ai');
  expect(invalid).toMatchObject({ exitCode: 1, stdout: '' });
  expect(JSON.parse(invalid.stderr).error.code).toBe('OPTION_VALUE_INVALID');
});

it('identifies the public parameter without printing code or changing ordinary caller checks', async () => {
  await put('package.json', JSON.stringify({ name: 'clock', exports: './api.ts' }));
  await put(
    'api.ts',
    'export function f(n:{id:number}){return n.id}\nexport declare function batch():Promise<string[]>;'
  );
  git('add', '--', '.');
  await put(
    'api.ts',
    'export function f(n:{id:1}) {return n.id;}\nexport declare function batch():Promise<(string|null)[]>;\nexport const hidden="private-value";'
  );
  const flags = ['--worktree', '--public-api', '--strict'];
  const result = await run(...flags);
  expect(result).toMatchObject({ exitCode: 1, stderr: '' });
  expect(JSON.parse(result.stdout)).toMatchObject({
    reviewChecks: { apiBreaks: 2, apiGaps: 0, callerErrors: 0 },
    impact: {
      publicApi: {
        checkedCallables: 2,
        issues: [
          { kind: 'parameter-type', parameter: 1, memberPath: ['id'] },
          { kind: 'return-type', memberPath: ['[]'] },
        ],
      },
    },
  });
  const text = await executeCli(['dev', 'review', ...flags, '--human'], { cwd: root });
  expect(text.stdout).toContain('Parameter 1 rejects');
  expect(text.stdout).toContain('Check id.');
  expect(text.stdout).toContain('callable types checked 2');
  expect(text.stdout).toContain('Check the array elements.');
  expect(text.stdout + result.stdout).not.toContain('private-value');
  const plain = await run('--worktree', '--impact', '--strict');
  expect(plain.exitCode).toBe(0);
  expect(JSON.parse(plain.stdout).impact).not.toHaveProperty('publicApi');
}, 15000);

it('explains type and value changes to consumers without exposing project data', async () => {
  await put('package.json', JSON.stringify({ name: 'series', exports: './index.ts' }));
  const original = [
    'export type Options={book:{limit?:number}};',
    'export type Result<T>={rows:{key:T}[]};',
    'export type Page<T=string>=T[];',
    'export type Metric<T>={v:T};',
    'export interface Row {id:string;note?:string}',
    'export const defaults={label:"private-text"};',
  ].join('\n');
  await put('index.ts', original);
  git('add', '--', '.');
  await put(
    'index.ts',
    original
      .replace('limit?', 'limit')
      .replace('key:', 'key?:')
      .replace('T=string', 'T')
      .replace('Metric<T>', 'Metric<T extends number>')
      .replace(';note?:string', '')
      .replace('label:"private-text"', '')
  );
  const text = await executeCli(
    ['dev', 'review', '--worktree', '--public-api', '--strict', '--human'],
    { cwd: root }
  );
  expect(text).toMatchObject({ exitCode: 1, stderr: '' });
  for (const fragment of [
    'Type-only exports checked 3',
    'non-callable values checked 1',
    'Check book.limit.',
    'Check rows[].key.',
    'Check note.',
    'requires type arguments',
    'Type parameter 1 rejects',
    'previous value type',
    'Type environments',
  ])
    expect(text.stdout).toContain(fragment);
  expect(text.stdout).not.toMatch(/private-text|__zwTypeProbe/);
}, 15000);

it('resolves distant aliases in the selected local scope and keeps source private', async () => {
  const context =
    "import {rename as move} from 'node:fs/promises';\nimport * as worker from 'child_process';\n" +
    '// unchanged context\n'.repeat(12);
  await put('actions.ts', context);
  git('add', '--', 'actions.ts');
  await put('actions.ts', context + "move('private-source', 'target');\nworker.fork('entry');\n");
  const plain = await run('--worktree', '--strict');
  expect(plain.exitCode).toBe(0);
  for (const flags of [['--worktree', '--impact'], include, ['--worktree', '--public-api']]) {
    const result = await run(...flags, '--strict');
    expect(result.exitCode).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.reviewChecks.warnings).toBe(2);
    expect(report.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: 'execution', line: 16 }),
        expect.objectContaining({ category: 'filesystem', line: 15 }),
      ])
    );
    expect(result.stdout).not.toMatch(/private-source|resolvedCalls|unchanged context/);
  }
});

it('uses source and test edits symmetrically for missing-test warnings', async () => {
  const dir = 'packages/app/src';
  await mkdir(join(root, dir), { recursive: true });
  const source = dir + '/config.ts',
    test = dir + '/config.test.ts';
  const text = 'export const value=1;\n';
  const assertion = 'check(1);\n';
  await put(source, text);
  await put(test, assertion);
  git('add', '--', source, test);
  const check = async () => {
    const result = await run('--worktree', '--impact', '--strict');
    return JSON.parse(result.stdout)
      .findings.filter((f: { category: string }) => f.category === 'test')
      .map((f: { title: string }) => f.title);
  };
  await put(source, text + '\n// 说明默认值');
  expect(await check()).toEqual([]);
  await put(source, text + 'export const other=2;\n');
  await put(test, '// Another case\n' + assertion);
  expect(await check()).toContain('Package tests not detected');
  await put(test, assertion + 'check(2);\n');
  expect(await check()).toEqual([]);
});

it('retains missing-test warnings when a line resembling a comment is data or a directive', async () => {
  const dir = 'packages/lib/src';
  await mkdir(join(root, dir), { recursive: true });
  const source = dir + '/template.ts';
  const text = 'export const value=`\n// old\n`;\n';
  await put(source, text);
  git('add', '--', source);
  for (const edited of [
    text.replace('old', 'new'),
    '// @ts-nocheck\n' + text,
    '// eslint-disable-next-line\n' + text,
  ]) {
    await put(source, edited);
    const result = await run('--worktree', '--impact', '--strict');
    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout).findings).toContainEqual(
      expect.objectContaining({ title: 'Package tests not detected' })
    );
  }
});

it('requires an included test edit before crediting a new file as a package test', async () => {
  const dir = 'packages/domain/src';
  await mkdir(join(root, dir), { recursive: true });
  const source = dir + '/read.ts',
    test = dir + '/read.test.ts';
  await put(source, 'export const count=1;\n');
  git('add', '--', source);
  await put(source, 'export const count=2;\n');
  const missing = async (...flags: string[]) => {
    const result = await run(...flags);
    return JSON.parse(result.stdout).findings.some(
      (f: { title: string }) => f.title === 'Package tests not detected'
    );
  };
  await put(test, '// To do\n');
  expect(await missing(...include)).toBe(true);
  await put(test, 'check(2);\n');
  expect(await missing('--worktree', '--impact')).toBe(true);
  expect(await missing(...include)).toBe(false);
});

import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, beforeEach, afterEach } from 'vitest';
import { executeCli } from './run.js';

let root: string;
const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
const put = (file: string, text: string) => writeFile(join(root, file), text);
const run = (...flags: string[]) =>
  executeCli(['dev', 'review', ...flags, '--json'], { cwd: join(root, 'nested') });

// Only create objects in an isolated test repository. Leave synthetic
// upstream edits, the index and the worktree deliberately different.
const snapshot = (parent?: string) =>
  git('commit-tree', git('write-tree'), ...(parent ? ['-p', parent] : []), '-m', 'fixture');
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'zw-range-'));
  await mkdir(join(root, 'nested'));
  git('init', '--quiet');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'test');
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function diverge() {
  await put('api.ts', 'export function read(n:number){}');
  await put('nested/use.ts', 'import {read} from "../api";\nread(42);');
  git('add', '--', 'api.ts', 'nested/use.ts');
  const mergeBase = snapshot();
  await put('upstream.md', 'base only');
  git('add', '--', 'upstream.md');
  const baseCommit = snapshot(mergeBase);
  git('update-ref', 'refs/heads/target', baseCommit);
  git('read-tree', mergeBase);
  await put('api.ts', 'export function read(n:string){}');
  git('add', '--', 'api.ts');
  const headCommit = snapshot(mergeBase);
  git('update-ref', '--no-deref', 'HEAD', headCommit);
  await put('api.ts', 'export function read(n:number|string){}');
  git('add', '--', 'api.ts');
  await put('nested/use.ts', '// worktree only');
  return { baseRef: 'target', mergeBase, headCommit, baseCommit };
}

it('checks the pinned merge base even on a detached HEAD with dirty local edits', async () => {
  const range = await diverge();
  const initial = git('status', '--porcelain=v1');
  const r = await run('--base', 'target', '--strict', '--impact');
  expect(r).toMatchObject({ exitCode: 1, stderr: '' });
  const result = JSON.parse(r.stdout);
  expect(result).toMatchObject({
    range,
    source: 'branch',
    strictPassed: false,
    summary: { files: ['api.ts'], untrackedFiles: [], additions: 1, deletions: 1 },
    impact: { consumers: 1, issues: [{ filePath: 'nested/use.ts', line: 2, code: 2345 }] },
  });
  expect(result.operationPlan.executes).toContain('git ls-tree -r');
  expect(result.recommendedChecks[0]).toContain(range.mergeBase);
  expect(git('status', '--porcelain=v1')).toBe(initial);
  expect(git('rev-parse', 'HEAD')).toBe(range.headCommit);
  const parent = await run('--base=HEAD~1');
  expect(JSON.parse(parent.stdout).range.mergeBase).toBe(range.mergeBase);
}, 15000);
it('keeps an empty committed diff separate from unrelated staged changes', async () => {
  await diverge();
  const r = await run('--base', 'HEAD', '--strict');
  expect(JSON.parse(r.stdout)).toMatchObject({
    source: 'branch',
    strictPassed: true,
    findings: [],
    summary: { files: [] },
  });
  const formatted = await executeCli(['dev', 'review', '--base', 'HEAD', '--human'], { cwd: root });
  expect(formatted.stdout).toContain('No committed changes');
  expect(JSON.parse((await run('--base', 'HEAD', '--ai')).stderr).error.code).toBe(
    'NO_CHANGES_TO_REVIEW'
  );
});
it('binds AI previews to the resolved range, even for equal patches', async () => {
  const { mergeBase } = await diverge();
  const request = ['--base', 'target', '--ai', '--provider', 'openai'];
  const preview = JSON.parse((await run(...request)).stdout);
  expect(preview.status).toBe('preview');
  expect(preview.operationPlan.reads.join(' ')).toContain(mergeBase);
  git('update-ref', 'refs/heads/target', mergeBase);
  const stale = await run(
    ...request,
    '--yes',
    '--plan-fingerprint',
    preview.operationPlan.fingerprint
  );
  expect(JSON.parse(stale.stderr).error.code).toBe('OPERATION_PLAN_MISMATCH');
});
it('rejects options, multiple revisions, unavailable objects and conflicting scopes', async () => {
  for (const flags of [
    ['--base=--help'],
    ['--base', 'main..HEAD'],
    ['--base', 'HEAD:private'],
    ['--base', 'main', '--staged'],
    ['--worktree', '--base', 'main'],
  ]) {
    const r = await run(...flags);
    expect(r.stdout).toBe('');
    expect(JSON.parse(r.stderr).error.code).toBe('OPTION_VALUE_INVALID');
  }
  const missing = await run('--base', 'unknown');
  expect(JSON.parse(missing.stderr).error.code).toBe('GIT_COMMAND_FAILED');
});

it('requires a qualified name when a branch and tag disagree', async () => {
  const range = await diverge();
  git('update-ref', 'refs/tags/target', range.headCommit);
  git('update-ref', 'refs/heads/deadbeef', range.baseCommit);
  git('update-ref', 'refs/tags/deadbeef', range.headCommit);
  const hex = await run('--base', 'deadbeef');
  expect(JSON.parse(hex.stderr).error.code).toBe('GIT_COMMAND_FAILED');
  const ambiguous = await run('--base', 'target');
  expect(JSON.parse(ambiguous.stderr).error.code).toBe('GIT_COMMAND_FAILED');
  const qualified = await run('--base', 'refs/heads/target');
  expect(JSON.parse(qualified.stdout).range.baseCommit).toBe(range.baseCommit);
  const tag = await run('--base', 'refs/tags/target', '--impact', '--strict');
  expect(JSON.parse(tag.stdout)).toMatchObject({
    strictPassed: true,
    impact: { consumers: 0, issues: [] },
  });
});

it('reports missing parents or unrelated commits instead of silently falling back', async () => {
  const { headCommit } = await diverge();
  git('update-ref', 'refs/heads/orphan', snapshot());
  for (const base of ['HEAD~9', 'orphan', 'unknown']) {
    const result = await run('--base', base);
    expect(JSON.parse(result.stderr).error.code).toBe('GIT_COMMAND_FAILED');
    expect(result.stdout).toBe('');
  }
  expect(JSON.parse((await run('--base', headCommit.slice(0, 10))).stdout).range.headCommit).toBe(
    headCommit
  );
});

it('compares only the selected public package snapshots even with no downstream imports', async () => {
  await put('package.json', JSON.stringify({ name: 'timer', exports: './api.ts' }));
  const old = 'export function now(offset=0){return offset}\nexport const tag="old";';
  const next = 'export function now(offset:number){return offset}';
  await put('api.ts', old);
  git('add', '--', 'package.json', 'api.ts');
  const parent = snapshot();
  git('update-ref', 'refs/heads/stable', parent);
  await put('api.ts', next);
  git('add', '--', 'api.ts');
  const head = snapshot(parent);
  git('update-ref', '--no-deref', 'HEAD', head);
  await put('api.ts', old);
  git('add', '--', 'api.ts');
  await put('api.ts', 'export const other = 1');
  const initial = git('status', '--porcelain=v1');
  const branch = await run('--base', 'stable', '--public-api', '--strict');
  expect(branch).toMatchObject({ exitCode: 1, stderr: '' });
  expect(JSON.parse(branch.stdout)).toMatchObject({
    reviewChecks: { warnings: 0, callerErrors: 0, apiBreaks: 2, apiGaps: 0 },
    strictPassed: false,
    impact: {
      publicApi: {
        checkedEntries: 1,
        checkedExports: 2,
        issues: [
          { entry: 'timer', exportName: 'now', argumentCount: 0 },
          { entry: 'timer', exportName: 'tag', kind: 'removed-export' },
        ],
      },
    },
  });
  for (const scope of [['--base', 'HEAD'], ['--staged']]) {
    const result = await run(...scope, '--public-api', '--strict');
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      strictPassed: true,
      impact: { publicApi: { checkedEntries: 1, checkedExports: 1, issues: [], gaps: 0 } },
    });
  }
  const local = JSON.parse((await run('--worktree', '--public-api')).stdout);
  expect(local.impact.publicApi.issues.map((i: { kind: string }) => i.kind)).toEqual([
    'removed-export',
    'removed-export',
  ]);
  expect(git('status', '--porcelain=v1')).toBe(initial);
}, 15000);

it('distinguishes a deleted test in a branch from staged and working-tree test edits', async () => {
  const dir = 'packages/math/src';
  await mkdir(join(root, dir), { recursive: true });
  const source = dir + '/convert.ts',
    test = dir + '/convert.test.ts';
  await put(source, 'export const factor=1;\n');
  await put(test, 'check(1);\n');
  git('add', '--', source, test);
  const initial = snapshot();
  git('update-ref', 'refs/heads/target', initial);
  await put(source, 'export const factor=2;\n');
  await rm(join(root, test));
  git('add', '--', source, test);
  git('update-ref', '--no-deref', 'HEAD', snapshot(initial));
  await put(source, 'export const factor=3;\n');
  await put(test, '// check(3);\n');
  git('add', '--', source, test);
  await put(source, 'export const factor=4;\n');
  await put(test, 'check(4);\n');
  const status = git('status', '--porcelain=v1');
  for (const scope of [['--base', 'target'], ['--staged'], ['--worktree']]) {
    const result = await run(...scope, '--impact', '--strict');
    const work = scope[0] === '--worktree';
    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(work ? 0 : 1);
    expect(
      JSON.parse(result.stdout)
        .findings.filter((f: { category: string }) => f.category === 'test')
        .map((f: { title: string }) => f.title)
    ).toEqual(work ? [] : ['Tests not detected', 'Package tests not detected']);
  }
  const preview = await executeCli(['dev', 'commit', '--json'], { cwd: root });
  expect(JSON.parse(preview.stdout).findings).toContainEqual(
    expect.objectContaining({ title: 'Package tests not detected' })
  );
  expect(git('status', '--porcelain=v1')).toBe(status);
}, 15000);

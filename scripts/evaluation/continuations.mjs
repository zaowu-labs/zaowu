import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { executeCli } from '../../packages/cli/dist/run.js';
import { createRuledPdfFixture } from './formats.mjs';

export async function pythonChecks(root) {
  const cwd = join(root, 'python');
  mkdirSync(cwd);
  const git = (...args) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();
  const write = (name, text) => writeFileSync(join(cwd, name), text);
  git('init', '--quiet');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'fixture');
  const original = 'def score(n, weight=1):\n    return n * weight if n > 10 else 0\n';
  const changed = original.replace('weight=1', '*, weight=1').replace('> 10', '>= 10');
  write('api.py', original);
  write('use.py', 'from api import score as f\nf(12,3)\nf(12,weight=3)\nf(12)\nf(*items)\n');
  git('add', '--', 'api.py', 'use.py');
  const commit = (...args) => git('commit-tree', git('write-tree'), ...args, '-m', 'fixture');
  const base = commit();
  git('update-ref', 'HEAD', base);
  async function review(...flags) {
    const r = await executeCli(['dev', 'review', ...flags, '--impact', '--strict', '--json'], {
      cwd,
    });
    assert.equal(r.stderr, '');
    assert.equal(r.exitCode, 1);
    const report = JSON.parse(r.stdout);
    assert.equal(report.strictPassed, false);
    return report;
  }
  write('api.py', changed);
  const work = await review('--worktree');
  assert.equal(work.reviewChecks.callerErrors, 1);
  assert(work.findings.some((f) => f.ruleId === 'boundary' && f.line === 2));
  const result = work.impact.python;
  assert.deepEqual(result.issues, [
    { kind: 'too-many-positional', filePath: 'use.py', line: 2, column: 1, source: 'api.py' },
  ]);
  assert.equal(result.checkedCalls, 3);
  assert.equal(result.skippedCalls, 1);
  git('add', '--', 'api.py');
  write('api.py', original);
  assert.deepEqual((await review('--staged')).impact.python, result);
  git('update-ref', 'HEAD', commit('-p', base));
  assert.deepEqual((await review('--base', base)).impact.python, result);
  write('api.py', 'def broken(:\n');
  assert.equal((await review('--worktree')).reviewChecks.incompleteConsumers, 1);
  return { scopes: 3, compatible: 2, regressions: 1, expansionsSkipped: 1, syntaxLimited: 1 };
}

export async function pagedTables({ root, invoke, write }) {
  const file = 'pages.pdf',
    select = ['--table', '2-4'];
  write(file, createRuledPdfFixture(['other', 'value', 'value', 'value']));
  const listed = await invoke('doc', 'tables', file, ...select);
  assert.deepEqual(
    listed.tables.map((t) => t.page),
    [3, 4, 5]
  );
  assert.equal(listed.tableCount, 4);
  const raw = await executeCli(
    ['doc', 'tables', file, ...select, '--fill-merged', 'series', '--raw'],
    { cwd: root }
  );
  assert.equal(raw.exitCode, 0);
  const rows = raw.stdout.trim().split(/\r?\n/);
  assert.equal(rows.length, 10);
  assert.deepEqual(
    rows.filter((_, i) => i % 3 === 2),
    ['"B","7"', '"C","7"', '"D","7"']
  );
  const args = [
    'data',
    'analyze',
    file,
    ...select,
    '--metric',
    'value',
    '--group-by',
    'series',
    '--fill-merged',
    'series',
    '--trace',
  ];
  const report = await invoke(...args);
  assert.equal(report.quality.recordCount, 9);
  assert.deepEqual(
    report.grouping.groups.map((g) => g.average),
    [5, 5, 5]
  );
  const invalid = report.trace.items.filter((i) => i.reason === 'invalidNumber');
  assert.deepEqual(
    invalid.map((i) => i.location),
    [2, 3, 4].map((table) => ({ table, page: table + 1, row: 4, column: 2, kind: 'table' }))
  );
  const human = await executeCli(args, { cwd: root });
  assert.match(human.stdout, /Tables 2–4 · PDF · pages 3–5/);
  for (const headers of [
    ['value', 'metric'],
    ['value', null, 'value'],
  ]) {
    write(file, createRuledPdfFixture(headers));
    for (const cmd of [
      ['doc', 'tables'],
      ['data', 'analyze'],
    ]) {
      const r = await executeCli([...cmd, file, '--table', '1-2', '--json'], { cwd: root });
      assert.equal(r.exitCode, 1);
      assert.equal(r.stdout, '');
      assert.equal(JSON.parse(r.stderr).error.code, 'OPTION_VALUE_INVALID');
    }
  }
  return { pages: 3, records: 9, traces: invalid.length, rejections: 4 };
}

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { executeCli } from '../../packages/cli/dist/run.js';
import { writeDocxGrid, XLSX } from './formats.mjs';

// Run identical additions as new files and as staged changes in a disposable
// repository. Only the scope and the explicit staging reminder may differ.
export async function untrackedParity(root) {
  const cwd = join(root, 'full-review');
  mkdirSync(cwd);
  const git = (...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
  const write = (name, data) => writeFileSync(join(cwd, name), data);
  git('init', '--quiet');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'fixture');
  write('core.ts', 'export const id=(n:number)=>n;\n');
  write('score.py', 'def score(n, *, weight=1): return n * weight\n');
  write('.gitignore', 'ignored.ts\n');
  git('add', '--', 'core.ts', 'score.py', '.gitignore');
  git('update-ref', 'HEAD', git('commit-tree', git('write-tree'), '-m', 'fixture'));
  write('ignored.ts', 'not reviewed');
  write('caller.ts', 'import {id} from "./barrel";\nid("invalid");\n');
  write('barrel.ts', 'export {id} from "./core";\n');
  write('caller.py', 'from score import score\nscore(12,3)\n');
  const review = async (...scope) => {
    const r = await executeCli(['dev', 'review', ...scope, '--impact', '--json'], { cwd });
    assert.equal(r.exitCode, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const index = join(cwd, '.git', 'index');
  const original = readFileSync(index);
  const local = await review('--worktree', '--include-untracked');
  assert.deepEqual(readFileSync(index), original);
  const { untracked, ...checked } = local.impact;
  assert.equal(untracked.included.length, 3);
  assert.equal(checked.issues[0]?.code, 2345);
  assert.equal(checked.python.issues[0]?.kind, 'too-many-positional');
  git('add', '--', 'caller.py', 'caller.ts', 'barrel.ts');
  const staged = await review('--staged');
  assert.deepEqual(staged.impact, checked);
  assert.equal(staged.summary.additions, local.summary.additions);
  assert.deepEqual(
    staged.diffHunks.map((h) => [h.filePath, h.addedLines]),
    local.diffHunks.map((h) => [h.filePath, h.addedLines])
  );
  return { included: 3, callerRegressions: 2, unchangedIndex: true, sameAsStaged: true };
}

export async function revisionParity({ root, invoke, write }) {
  const grid = [
    ['id', 'value'],
    ['001', '28'],
    ['002', '7'],
    ['003', '19'],
  ];
  await writeDocxGrid(join(root, 'base.docx'), grid);
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(sheet, [['value', 'id'], [19, '003'], [], [29, '001'], [16, '004']], {
    origin: 'C4',
  });
  sheet['!ref'] = 'C4:D8';
  XLSX.utils.book_append_sheet(book, sheet, 'Revision');
  write('edited.xlsx', XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
  const result = await invoke(
    'data',
    'compare',
    'base.docx',
    'edited.xlsx',
    '--table',
    '1',
    '--against-sheet',
    'Revision',
    '--key',
    'id'
  );
  assert.deepEqual(result.counts, {
    added: 1,
    removed: 1,
    changed: 1,
    unchanged: 1,
    changedCells: 1,
  });
  const change = result.examples.changed[0];
  assert.equal(change.key, '001');
  assert.deepEqual(change.before.location, { kind: 'table', table: 1, row: 2 });
  assert.deepEqual(change.after.location, { kind: 'sheet', row: 7 });
  assert.deepEqual(change.cells, [
    { column: 'value', beforeColumn: 2, afterColumn: 3, before: '28', after: '29' },
  ]);
  const reversed = await invoke(
    'data',
    'compare',
    'edited.xlsx',
    'base.docx',
    '--sheet',
    'Revision',
    '--against-table',
    '1',
    '--key',
    'id'
  );
  assert.deepEqual(reversed.examples.added, result.examples.removed);
  assert.deepEqual(reversed.examples.removed, result.examples.added);
  assert.deepEqual(reversed.examples.changed[0].before, change.after);
  return { wordToWorkbook: true, reverse: true, counts: result.counts };
}

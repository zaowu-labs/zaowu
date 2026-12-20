import { ok as assert } from 'node:assert/strict';
import { importBuiltPackage } from './runner.mjs';

/** @param {import("./runner.mjs").Contracts} context */
export async function verifyDevPackage({ assertValid }) {
  const dev = await importBuiltPackage('dev');

  const runner = (_command, args) => {
    const key = args.join(' ');

    if (
      key === 'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
    ) {
      return 'packages/dev/src/index.ts';
    }

    if (key === 'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative') {
      return '2\t1\tpackages/dev/src/index.ts';
    }

    if (
      key ===
      'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
    ) {
      return [
        'diff --git a/packages/dev/src/index.ts b/packages/dev/src/index.ts',
        '@@ -1 +1,2 @@',
        '-old',
        '+new',
        '+execFileSync("git", ["status"])',
      ].join('\n');
    }

    if (key === 'status --porcelain=v1 --branch --untracked-files=normal -z') {
      return '## main\nM  packages/dev/src/index.ts';
    }

    if (key === 'rev-parse --absolute-git-dir') return '/fixture/.git';
    if (key === 'remote get-url origin') return 'fixture-origin';
    if (key === 'symbolic-ref --quiet HEAD') return 'refs/heads/main';
    if (key === 'rev-parse --verify refs/remotes/origin/main') return 'commit_hash_123';
    if (key === 'rev-list --count commit_hash_123..HEAD') return '2';
    if (
      [
        'diff --cached --binary --no-ext-diff --no-textconv --no-color --no-relative',
        'diff HEAD --binary --no-ext-diff --no-textconv --no-color --no-relative',
        'ls-files --full-name --others --directory -z -- :/',
        'ls-tree --full-tree -r --name-only -z commit_hash_123',
        'diff-index --cached --name-only --no-renames --diff-filter=DT -z commit_hash_123 -- :/',
      ].includes(key)
    )
      return '';
    if (key === 'rev-parse HEAD') {
      return 'commit_hash_123';
    }

    if (key === 'fetch origin +refs/heads/main:refs/remotes/origin/main') {
      return 'fetched';
    }

    if (key === 'reset --hard commit_hash_123') {
      return 'reset';
    }

    throw new Error(`Unexpected git command: ${key}`);
  };

  const commit = dev.previewDevCommit(runner);
  const review = dev.reviewDevChanges(runner, { mode: 'staged' });
  const status = dev.getDevStatus(runner);

  assert(commit.schemaVersion === 1, 'dev commit result schemaVersion must be 1.');
  assert(commit.source === 'staged', 'dev commit should use staged changes.');
  assert(
    commit.suggestion?.title === commit.message,
    'dev commit suggestion title must match message.'
  );
  assert(
    commit.findings.some((finding) => finding.title === 'Shell execution added'),
    'dev commit must expose staged diff risk findings.'
  );
  assertValid('devCommit', commit);
  assert(review.schemaVersion === 1, 'dev review result schemaVersion must be 1.');
  assert(Array.isArray(review.diffHunks), 'dev review diffHunks must be an array.');
  assert(review.diffHunks[0]?.addedLines === 2, 'dev review diffHunks must expose added lines.');
  assert(review.diffHunks[0]?.startLine === 1, 'dev review diffHunks must expose start lines.');
  assert(review.diffHunks[0]?.endLine === 2, 'dev review diffHunks must expose end lines.');
  assert(
    review.findings.some((finding) => finding.title === 'Shell execution added'),
    'dev review must expose deterministic shell-execution risk findings.'
  );
  assert(
    review.findings.some(
      (finding) => finding.title === 'Shell execution added' && finding.line === 2
    ),
    'dev review findings must expose precise added lines when available.'
  );
  assertValid('devReview', review);
  assert(status.schemaVersion === 1, 'dev status result schemaVersion must be 1.');
  assert(status.clean === false, 'dev status should report staged changes.');
  assert(status.ahead === 0 && status.behind === 0, 'dev status must expose ahead/behind counts.');
  assertValid('devStatus', status);

  const devSyncPreview = dev.syncDevRepo(runner);
  let devSyncDiscardError;
  try {
    dev.syncDevRepo(runner, { yes: true });
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error)) throw error;
    devSyncDiscardError = error;
  }
  const devSync = dev.syncDevRepo(runner, { yes: true, discardLocal: true });

  assert(devSyncPreview.schemaVersion === 1, 'dev sync result schemaVersion must be 1.');
  assert(devSyncPreview.status === 'preview', 'dev sync default mode must preview.');
  assert(
    devSyncDiscardError?.code === 'GIT_SYNC_DISCARD_CONFIRMATION_REQUIRED',
    'dev sync must require explicit discard acknowledgement for tracked changes.'
  );
  assert(devSync.status === 'ok', 'dev sync confirmed mode must succeed.');
  assert(
    devSyncPreview.operationPlan?.executes?.includes('git reset --hard <verified-origin-commit>'),
    'dev sync preview must disclose the hard reset command.'
  );
  assert(
    devSync.operationPlan?.confirmationRequired === false,
    'confirmed dev sync must clear the confirmation requirement.'
  );
  assertValid('devSync', devSyncPreview);
  assertValid('devSync', devSync);
}

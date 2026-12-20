import { describe, expect, it } from 'vitest';
import { getDevStatus, reviewDevChanges, syncDevRepo, type DevCommandRunner } from './index';

describe('dev domain', () => {
  it('parses Git status output', () => {
    const runner: DevCommandRunner = (_command, args) => {
      if (args.join(' ') === 'status --porcelain=v1 --branch --untracked-files=normal -z') {
        return '## codex/work...origin/codex/work [ahead 1]\nM  packages/dev/src/index.ts\n M README.md\n?? scratch.md\nR  old.txt -> new.txt\nA  "quoted file.txt"';
      }

      throw new Error('unexpected git command');
    };

    expect(getDevStatus(runner)).toEqual({
      schemaVersion: 1,
      status: 'ok',
      branch: 'codex/work',
      clean: false,
      ahead: 1,
      behind: 0,
      staged: ['packages/dev/src/index.ts', 'new.txt', 'quoted file.txt'],
      unstaged: ['README.md'],
      untracked: ['scratch.md'],
    });
  });

  it('previews and performs dev sync operations', () => {
    const runner: DevCommandRunner = (_command, args) => {
      if (args.join(' ') === 'status --porcelain=v1 --branch --untracked-files=normal -z') {
        return '## main...origin/main\n';
      }
      if (args.join(' ') === 'rev-parse --absolute-git-dir') return '/fixture/.git';
      if (args.join(' ') === 'remote get-url origin') return 'fixture-origin';
      if (args.join(' ') === 'symbolic-ref --quiet HEAD') return 'refs/heads/main';
      if (args.join(' ') === 'rev-parse --verify refs/remotes/origin/main')
        return 'commit_hash_123';
      if (args.join(' ') === 'rev-list --count commit_hash_123..HEAD') return '0';
      if (
        [
          'diff --cached --binary --no-ext-diff --no-textconv --no-color --no-relative',
          'diff HEAD --binary --no-ext-diff --no-textconv --no-color --no-relative',
          'ls-files --full-name --others --directory -z -- :/',
          'ls-tree --full-tree -r --name-only -z commit_hash_123',
          'diff-index --cached --name-only --no-renames --diff-filter=DT -z commit_hash_123 -- :/',
        ].includes(args.join(' '))
      )
        return '';
      if (args.join(' ') === 'rev-parse HEAD') {
        return 'commit_hash_123';
      }
      if (args.join(' ') === 'fetch origin +refs/heads/main:refs/remotes/origin/main') {
        return 'fetched';
      }
      if (args.join(' ') === 'reset --hard commit_hash_123') {
        return 'reset';
      }
      throw new Error('unexpected git command: ' + args.join(' '));
    };

    expect(syncDevRepo(runner)).toMatchObject({
      schemaVersion: 1,
      status: 'preview',
      branch: 'main',
      previousCommit: 'commit_hash_123',
      currentCommit: 'commit_hash_123',
      output:
        'Preview: ZaoWu will run `git fetch origin +refs/heads/main:refs/remotes/origin/main` and `git reset --hard <verified-origin-commit>`.',
      operationPlan: {
        risk: 'high',
        confirmationRequired: true,
        reads: [
          'current Git branch',
          'Git worktree identity and origin fetch URL',
          'current HEAD commit',
          'current Git status',
          'tracked Git diff',
          'origin branch history',
          'untracked and ignored reset collisions',
        ],
        executes: [
          'git fetch origin +refs/heads/main:refs/remotes/origin/main',
          'git reset --hard <verified-origin-commit>',
        ],
        network: ['git remote origin'],
      },
    });

    expect(syncDevRepo(runner, { yes: true })).toMatchObject({
      schemaVersion: 1,
      status: 'ok',
      branch: 'main',
      previousCommit: 'commit_hash_123',
      currentCommit: 'commit_hash_123',
      output: 'Successfully synchronized branch `main` to `origin/main`.',
      operationPlan: {
        risk: 'high',
        confirmationRequired: false,
        executes: [
          'git fetch origin +refs/heads/main:refs/remotes/origin/main',
          'git reset --hard <verified-origin-commit>',
        ],
        network: ['git remote origin'],
      },
    });
  });

  it('requires explicit discard confirmation before dev sync discards local state', () => {
    const calls: string[] = [];
    const runner: DevCommandRunner = (_command, args) => {
      calls.push(args.join(' '));
      if (args.join(' ') === 'status --porcelain=v1 --branch --untracked-files=normal -z') {
        return '## main...origin/main [ahead 2]\nM  packages/dev/src/index.ts\n M README.md\n';
      }
      if (args.join(' ') === 'rev-parse --absolute-git-dir') return '/fixture/.git';
      if (args.join(' ') === 'remote get-url origin') return 'fixture-origin';
      if (args.join(' ') === 'symbolic-ref --quiet HEAD') return 'refs/heads/main';
      if (args.join(' ') === 'rev-parse --verify refs/remotes/origin/main')
        return 'commit_hash_123';
      if (args.join(' ') === 'rev-list --count commit_hash_123..HEAD') return '2';
      if (
        [
          'diff --cached --binary --no-ext-diff --no-textconv --no-color --no-relative',
          'diff HEAD --binary --no-ext-diff --no-textconv --no-color --no-relative',
          'ls-files --full-name --others --directory -z -- :/',
          'ls-tree --full-tree -r --name-only -z commit_hash_123',
          'diff-index --cached --name-only --no-renames --diff-filter=DT -z commit_hash_123 -- :/',
        ].includes(args.join(' '))
      )
        return '';
      if (args.join(' ') === 'rev-parse HEAD') {
        return 'commit_hash_123';
      }
      if (args.join(' ') === 'fetch origin +refs/heads/main:refs/remotes/origin/main') {
        return 'fetched';
      }
      if (args.join(' ') === 'reset --hard commit_hash_123') {
        return 'reset';
      }
      throw new Error('unexpected git command: ' + args.join(' '));
    };

    expect(syncDevRepo(runner).output).toContain('--yes --discard-local');
    expect(() => syncDevRepo(runner, { yes: true })).toThrow(
      'Local Git changes require explicit discard confirmation.'
    );
    expect(calls).not.toContain('fetch origin +refs/heads/main:refs/remotes/origin/main');

    expect(syncDevRepo(runner, { yes: true, discardLocal: true })).toMatchObject({
      status: 'ok',
      operationPlan: {
        confirmationRequired: false,
        notes: expect.arrayContaining([
          'Local discard risk: 1 staged file(s), 1 unstaged file(s), 2 local commit(s) ahead of origin/main.',
        ]),
      },
    });
  });

  it('parses quoted file paths with spaces correctly', () => {
    const runner: DevCommandRunner = (_command, args) => {
      if (
        args.join(' ') ===
        'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '"some folder/file with spaces.ts"';
      }
      if (
        args.join(' ') ===
        'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '2\t1\t"some folder/file with spaces.ts"';
      }
      if (
        args.join(' ') ===
        'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return [
          'diff --git a/"some folder/file with spaces.ts" b/"some folder/file with spaces.ts"',
          '@@ -1 +1,2 @@',
          '-old',
          '+new',
        ].join('\n');
      }
      throw new Error('unexpected git command: ' + args.join(' '));
    };

    expect(reviewDevChanges(runner, { mode: 'staged' })).toMatchObject({
      diffHunks: [
        {
          filePath: 'some folder/file with spaces.ts',
          header: '@@ -1 +1,2 @@',
          addedLines: 1,
          removedLines: 1,
        },
      ],
    });
  });
});

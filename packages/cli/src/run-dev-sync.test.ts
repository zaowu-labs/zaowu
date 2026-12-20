import { describe, expect, it } from 'vitest';
import { executeCli } from './run';

describe('executeCli', () => {
  it('runs dev status from CLI', async () => {
    const result = await executeCli(['dev', 'status', '--json'], {
      commandRunner: (_command, args) => {
        if (args.join(' ') === 'status --porcelain=v1 --branch --untracked-files=normal -z') {
          return '## main\nM  packages/dev/src/index.ts\n?? README.md';
        }

        throw new Error('unexpected command');
      },
    });

    expect(JSON.parse(result.stdout)).toMatchObject({
      schemaVersion: 1,
      status: 'ok',
      branch: 'main',
      clean: false,
      staged: ['packages/dev/src/index.ts'],
      unstaged: [],
      untracked: ['README.md'],
      operationPlan: {
        schemaVersion: 1,
        risk: 'low',
        executes: ['git status --porcelain=v1 --branch --untracked-files=normal'],
      },
    });
  });

  it('keeps confirmed dev sync aligned with its previewed operation plan', async () => {
    const commandRunner = (_command: string, args: readonly string[]): string => {
      switch (args.join(' ')) {
        case 'status --porcelain=v1 --branch --untracked-files=normal -z':
          return '## main...origin/main';
        case 'rev-parse --absolute-git-dir':
          return '/fixture/.git';
        case 'remote get-url origin':
          return 'fixture-origin';
        case 'symbolic-ref --quiet HEAD':
          return 'refs/heads/main';
        case 'rev-parse --verify refs/remotes/origin/main':
        case 'rev-parse HEAD':
          return 'commit_hash_123';
        case 'rev-list --count commit_hash_123..HEAD':
          return '0';
        case 'diff --cached --binary --no-ext-diff --no-textconv --no-color --no-relative':
        case 'diff HEAD --binary --no-ext-diff --no-textconv --no-color --no-relative':
        case 'ls-files --full-name --others --directory -z -- :/':
        case 'ls-tree --full-tree -r --name-only -z commit_hash_123':
        case 'diff-index --cached --name-only --no-renames --diff-filter=DT -z commit_hash_123 -- :/':
          return '';
        case 'fetch origin +refs/heads/main:refs/remotes/origin/main':
          return 'fetched';
        case 'reset --hard commit_hash_123':
          return 'reset';
        default:
          throw new Error(`unexpected command: ${args.join(' ')}`);
      }
    };
    const preview = await executeCli(['dev', 'sync', '--json'], { commandRunner });
    const previewPayload = JSON.parse(preview.stdout);
    const confirmed = await executeCli(
      [
        'dev',
        'sync',
        '--yes',
        '--plan-fingerprint',
        previewPayload.operationPlan.fingerprint,
        '--json',
      ],
      { commandRunner }
    );
    const confirmedPayload = JSON.parse(confirmed.stdout);

    expect(confirmed.exitCode).toBe(0);
    expect(confirmedPayload.operationPlan).toMatchObject({
      confirmationRequired: false,
      executes: [
        'git fetch origin +refs/heads/main:refs/remotes/origin/main',
        'git reset --hard <verified-origin-commit>',
      ],
      network: ['git remote origin'],
      fingerprint: previewPayload.operationPlan.fingerprint,
    });
  });

  it('rejects stale dev sync confirmations when git status changes', async () => {
    let statusOutput = '## main...origin/main';
    const calls: string[] = [];
    const commandRunner = (_command: string, args: readonly string[]): string => {
      calls.push(args.join(' '));
      switch (args.join(' ')) {
        case 'status --porcelain=v1 --branch --untracked-files=normal -z':
          return statusOutput;
        case 'rev-parse --absolute-git-dir':
          return '/fixture/.git';
        case 'remote get-url origin':
          return 'fixture-origin';
        case 'symbolic-ref --quiet HEAD':
          return 'refs/heads/main';
        case 'rev-parse --verify refs/remotes/origin/main':
        case 'rev-parse HEAD':
          return 'commit_hash_123';
        case 'rev-list --count commit_hash_123..HEAD':
          return '0';
        case 'diff --cached --binary --no-ext-diff --no-textconv --no-color --no-relative':
        case 'diff HEAD --binary --no-ext-diff --no-textconv --no-color --no-relative':
        case 'ls-files --full-name --others --directory -z -- :/':
        case 'ls-tree --full-tree -r --name-only -z commit_hash_123':
        case 'diff-index --cached --name-only --no-renames --diff-filter=DT -z commit_hash_123 -- :/':
          return '';
        case 'fetch origin +refs/heads/main:refs/remotes/origin/main':
          return 'fetched';
        case 'reset --hard commit_hash_123':
          return 'reset';
        default:
          throw new Error(`unexpected command: ${args.join(' ')}`);
      }
    };
    const preview = await executeCli(['dev', 'sync', '--json'], { commandRunner });
    const previewPayload = JSON.parse(preview.stdout);

    expect(previewPayload.operationPlan.subjects).toEqual(
      expect.arrayContaining([
        'git:main',
        'git-head:commit_hash_123',
        expect.stringMatching(/^git-status-sha256:[a-f0-9]{64}$/),
      ])
    );

    statusOutput = '## main...origin/main\n M README.md';
    const staleConfirm = await executeCli(
      [
        'dev',
        'sync',
        '--yes',
        '--plan-fingerprint',
        previewPayload.operationPlan.fingerprint,
        '--json',
      ],
      { commandRunner }
    );

    expect(staleConfirm.exitCode).toBe(1);
    expect(JSON.parse(staleConfirm.stderr).error.code).toBe('OPERATION_PLAN_MISMATCH');
    expect(calls).not.toContain('fetch origin +refs/heads/main:refs/remotes/origin/main');
  });

  it('requires --discard-local for confirmed dev sync with local discard risk', async () => {
    const commandRunner = (_command: string, args: readonly string[]): string => {
      switch (args.join(' ')) {
        case 'status --porcelain=v1 --branch --untracked-files=normal -z':
          return '## main...origin/main [ahead 1]\nM  packages/dev/src/index.ts';
        case 'rev-parse --absolute-git-dir':
          return '/fixture/.git';
        case 'remote get-url origin':
          return 'fixture-origin';
        case 'symbolic-ref --quiet HEAD':
          return 'refs/heads/main';
        case 'rev-parse --verify refs/remotes/origin/main':
        case 'rev-parse HEAD':
          return 'commit_hash_123';
        case 'rev-list --count commit_hash_123..HEAD':
          return '0';
        case 'diff --cached --binary --no-ext-diff --no-textconv --no-color --no-relative':
        case 'diff HEAD --binary --no-ext-diff --no-textconv --no-color --no-relative':
        case 'ls-files --full-name --others --directory -z -- :/':
        case 'ls-tree --full-tree -r --name-only -z commit_hash_123':
        case 'diff-index --cached --name-only --no-renames --diff-filter=DT -z commit_hash_123 -- :/':
          return '';
        case 'fetch origin +refs/heads/main:refs/remotes/origin/main':
          return 'fetched';
        case 'reset --hard commit_hash_123':
          return 'reset';
        default:
          throw new Error(`unexpected command: ${args.join(' ')}`);
      }
    };
    const preview = await executeCli(['dev', 'sync', '--json'], { commandRunner });
    const previewPayload = JSON.parse(preview.stdout);
    const refused = await executeCli(
      [
        'dev',
        'sync',
        '--yes',
        '--plan-fingerprint',
        previewPayload.operationPlan.fingerprint,
        '--json',
      ],
      { commandRunner }
    );
    const confirmed = await executeCli(
      [
        'dev',
        'sync',
        '--yes',
        '--discard-local',
        '--plan-fingerprint',
        previewPayload.operationPlan.fingerprint,
        '--json',
      ],
      { commandRunner }
    );

    expect(refused.exitCode).toBe(1);
    expect(JSON.parse(refused.stderr).error.code).toBe('GIT_SYNC_DISCARD_CONFIRMATION_REQUIRED');
    expect(confirmed.exitCode).toBe(0);
    expect(JSON.parse(confirmed.stdout).operationPlan.fingerprint).toBe(
      previewPayload.operationPlan.fingerprint
    );
  });
});

import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { executeCli } from './run';

describe('executeCli', () => {
  it('runs dev review with diff hunk analysis from CLI', async () => {
    const result = await executeCli(['dev', 'review', '--staged', '--json'], {
      commandRunner: (_command, args) => {
        if (
          args.join(' ') ===
          'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
        ) {
          return 'packages/dev/src/index.ts';
        }

        if (
          args.join(' ') ===
          'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
        ) {
          return '3\t1\tpackages/dev/src/index.ts';
        }

        if (
          args.join(' ') ===
          'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
        ) {
          return [
            'diff --git a/packages/dev/src/index.ts b/packages/dev/src/index.ts',
            '@@ -10,0 +11 @@',
            '+execFileSync("git", ["status"])',
          ].join('\n');
        }

        throw new Error('unexpected command');
      },
    });

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      schemaVersion: 1,
      status: 'ok',
      source: 'staged',
      diffHunks: [
        {
          filePath: 'packages/dev/src/index.ts',
          header: '@@ -10,0 +11 @@',
          addedLines: 1,
          removedLines: 0,
          startLine: 11,
          endLine: 11,
        },
      ],
      findings: [
        {
          title: 'Change size',
        },
        {
          title: 'Tests not detected',
        },
        {
          title: 'Package tests not detected',
        },
        {
          title: 'Shell execution added',
          filePath: 'packages/dev/src/index.ts',
          line: 11,
        },
      ],
    });
  });

  it('runs dev review with AI assistance from CLI', async () => {
    const result = await executeCli(
      ['dev', 'review', '--staged', '--ai', '--provider', 'echo', '--json'],
      {
        commandRunner: (_command, args) => {
          if (
            args.join(' ') ===
            'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
          ) {
            return 'packages/dev/src/index.ts';
          }
          if (
            args.join(' ') ===
            'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
          ) {
            return '3\t1\tpackages/dev/src/index.ts';
          }
          if (
            args.join(' ') ===
            'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
          ) {
            return 'diff --git a/packages/dev/src/index.ts b/packages/dev/src/index.ts\n@@ -10,0 +11 @@\n+execFileSync("git", ["status"])';
          }
          if (
            args.join(' ') ===
            'diff --cached --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
          ) {
            return 'diff --git a/packages/dev/src/index.ts b/packages/dev/src/index.ts\n@@ -10,0 +11 @@\n+execFileSync("git", ["status"])';
          }
          throw new Error('unexpected command: ' + args.join(' '));
        },
      }
    );

    expect(result.exitCode).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload.method).toBe('echo');
    expect(
      payload.findings.some(
        (finding: { title: string }) => finding.title === 'AI Code Review Summary'
      )
    ).toBe(false);
  });

  it('previews dev commit --ai with a network provider instead of sending the diff', async () => {
    const commandRunner = (_command: string, args: readonly string[]) => {
      if (
        args.join(' ') ===
        'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'packages/dev/src/index.ts';
      }
      if (
        args.join(' ') ===
        'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '3\t1\tpackages/dev/src/index.ts';
      }
      if (
        args.join(' ') ===
        'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'diff --git a/x b/x\n@@ -1,0 +2 @@\n+line';
      }
      if (
        args.join(' ') ===
        'diff --cached --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'diff --git a/packages/dev/src/index.ts b/packages/dev/src/index.ts\n@@ -10,0 +11 @@\n+execFileSync("git", ["status"])';
      }
      throw new Error('unexpected command: ' + args.join(' '));
    };
    const preview = await executeCli(['dev', 'commit', '--ai', '--provider', 'ollama', '--json'], {
      commandRunner,
    });

    expect(preview.exitCode).toBe(0);
    const payload = JSON.parse(preview.stdout);

    expect(payload.status).toBe('preview');
    expect(payload.operationPlan.confirmationRequired).toBe(true);
    expect(payload.operationPlan.network).toEqual(['http://localhost:11434/api/generate']);
    expect(payload.operationPlan.subjects).toEqual(
      expect.arrayContaining(['ai:ollama', expect.stringMatching(/^content-sha256:[a-f0-9]{64}$/)])
    );
  });

  it('rejects confirmed dev commit --ai when the staged diff changed after preview', async () => {
    const makeRunner = (diff: string) => (_command: string, args: readonly string[]) => {
      if (
        args.join(' ') ===
        'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'packages/dev/src/index.ts';
      }
      if (
        args.join(' ') ===
        'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '3\t1\tpackages/dev/src/index.ts';
      }
      if (
        args.join(' ') ===
        'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'diff --git a/x b/x\n@@ -1,0 +2 @@\n+line';
      }
      if (
        args.join(' ') ===
        'diff --cached --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'diff --git a/x b/x\n@@ -0,0 +1 @@\n+' + diff;
      }
      throw new Error('unexpected command: ' + args.join(' '));
    };

    const preview = await executeCli(['dev', 'commit', '--ai', '--provider', 'ollama', '--json'], {
      commandRunner: makeRunner('original diff'),
    });
    const fingerprint = JSON.parse(preview.stdout).operationPlan.fingerprint as string;

    // The staged diff changes between preview and confirm; the stale
    // fingerprint must not authorize sending the new diff to the provider.
    const confirmed = await executeCli(
      [
        'dev',
        'commit',
        '--ai',
        '--provider',
        'ollama',
        '--yes',
        '--plan-fingerprint',
        fingerprint,
        '--json',
      ],
      { commandRunner: makeRunner('swapped diff') }
    );

    expect(confirmed.exitCode).toBe(1);
    expect(JSON.parse(confirmed.stderr).error.code).toBe('OPERATION_PLAN_MISMATCH');
  });

  it('runs dev commit with AI assistance from CLI', async () => {
    const result = await executeCli(['dev', 'commit', '--ai', '--provider', 'echo', '--json'], {
      commandRunner: (_command, args) => {
        if (
          args.join(' ') ===
          'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
        ) {
          return 'packages/dev/src/index.ts';
        }
        if (
          args.join(' ') ===
          'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
        ) {
          return '3\t1\tpackages/dev/src/index.ts';
        }
        if (
          args.join(' ') ===
          'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
        ) {
          return 'diff --git a/packages/dev/src/index.ts b/packages/dev/src/index.ts\n@@ -10,0 +11 @@\n+execFileSync("git", ["status"])';
        }
        if (
          args.join(' ') ===
          'diff --cached --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
        ) {
          return 'diff --git a/packages/dev/src/index.ts b/packages/dev/src/index.ts\n@@ -10,0 +11 @@\n+execFileSync("git", ["status"])';
        }
        throw new Error('unexpected command: ' + args.join(' '));
      },
    });

    expect(result.exitCode).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload.method).toBe('echo');
    expect(payload.message).not.toContain('This is the local echo provider.');
  });

  it('runs dev review against a real working-tree Git diff', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-git-'));
    const filePath = path.join(root, 'note.txt');

    try {
      execFileSync('git', ['init'], { cwd: root, stdio: 'ignore' });
      await writeFile(filePath, 'old\n', 'utf8');
      execFileSync('git', ['add', 'note.txt'], { cwd: root, stdio: 'ignore' });
      await writeFile(filePath, 'old\nnew\n', 'utf8');

      const result = await executeCli(['dev', 'review', '--worktree', '--json'], { cwd: root });
      const payload = JSON.parse(result.stdout);

      expect(result.exitCode).toBe(0);
      expect(payload).toMatchObject({
        schemaVersion: 1,
        source: 'working-tree',
        diffHunks: [
          {
            filePath: 'note.txt',
            addedLines: 1,
            removedLines: 0,
          },
        ],
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 15_000);
});

it('shows all guard changes at one location in the first checks', async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'zw-guard-'));
  try {
    const file = path.join(cwd, 'rules.ts');
    execFileSync('git', ['init', '-q'], { cwd });
    await writeFile(file, 'const valid = x >= 1 && x < 10;\n');
    execFileSync('git', ['add', '--', 'rules.ts'], { cwd });
    await writeFile(file, 'const valid = x > 2 && x <= 9;\n');
    const result = await executeCli(['dev', 'review', '--worktree', '--strict'], { cwd });
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain(
      'Check first\n  - rules.ts:1 · Comparison boundary changed · Threshold changed'
    );
    expect(result.stdout).toContain('2 numeric limits changed');
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

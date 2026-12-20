import { describe, expect, it } from 'vitest';
import { reviewDevChanges, type DevCommandRunner } from './index';

describe('dev domain', () => {
  it('reviews working-tree changes when no staged changes exist', () => {
    const runner: DevCommandRunner = (_command, args) => {
      if (
        args.join(' ') ===
        'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '';
      }

      if (
        args.join(' ') ===
        'diff --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'packages/dev/src/index.ts';
      }

      if (
        args.join(' ') === 'diff --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '3\t1\tpackages/dev/src/index.ts';
      }

      if (
        args.join(' ') ===
        'diff --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return [
          'diff --git a/packages/dev/src/index.ts b/packages/dev/src/index.ts',
          '@@ -1 +1,3 @@',
          '-old',
          '+new',
          '+writeFile(path, content)',
        ].join('\n');
      }

      if (args.join(' ') === 'ls-files --others --exclude-standard --full-name -z -- :/') {
        return '';
      }

      if (
        args.join(' ') ===
        'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '';
      }

      throw new Error('unexpected git command');
    };

    expect(reviewDevChanges(runner)).toMatchObject({
      schemaVersion: 1,
      status: 'ok',
      source: 'working-tree',
      summary: {
        files: ['packages/dev/src/index.ts'],
        untrackedFiles: [],
        additions: 3,
        deletions: 1,
      },
      diffHunks: [
        {
          filePath: 'packages/dev/src/index.ts',
          header: '@@ -1 +1,3 @@',
          addedLines: 2,
          removedLines: 1,
          startLine: 1,
          endLine: 3,
        },
      ],
      findings: [
        {
          severity: 'info',
          priority: 'low',
          category: 'summary',
          title: 'Change size',
        },
        {
          severity: 'warning',
          priority: 'medium',
          category: 'test',
          title: 'Tests not detected',
        },
        {
          severity: 'warning',
          priority: 'medium',
          category: 'test',
          title: 'Package tests not detected',
        },
        {
          severity: 'warning',
          priority: 'medium',
          category: 'filesystem',
          title: 'File mutation added',
          filePath: 'packages/dev/src/index.ts',
          line: 2,
        },
      ],
      recommendedChecks: ['git diff --check', "Run the project's checks for the changed code."],
    });
  });

  it('includes untracked files in working-tree review', () => {
    const runner: DevCommandRunner = (_command, args) => {
      if (
        args.join(' ') ===
        'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '';
      }

      if (
        args.join(' ') ===
        'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '';
      }

      if (
        args.join(' ') ===
        'diff --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '';
      }

      if (
        args.join(' ') === 'diff --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '';
      }

      if (args.join(' ') === 'ls-files --others --exclude-standard --full-name -z -- :/') {
        return 'scripts/verify-local.sh';
      }

      if (
        args.join(' ') ===
        'diff --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '';
      }

      throw new Error('unexpected git command');
    };

    expect(reviewDevChanges(runner)).toMatchObject({
      status: 'ok',
      source: 'working-tree',
      summary: {
        files: ['scripts/verify-local.sh'],
        untrackedFiles: ['scripts/verify-local.sh'],
        categories: {
          workflow: 1,
        },
      },
      findings: [
        {
          severity: 'info',
          priority: 'low',
          category: 'summary',
          title: 'Change size',
        },
        {
          severity: 'warning',
          priority: 'medium',
          category: 'git',
          title: 'Untracked files detected',
        },
      ],
      recommendedChecks: [
        'Inspect the untracked files, then stage the intended paths and run zw dev review --staged.',
      ],
    });
  });

  it('keeps added-line parsing accurate for diff-like content and metadata', () => {
    const runner: DevCommandRunner = (_command, args) => {
      if (
        args.join(' ') ===
        'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'packages/dev/src/a.ts\npackages/dev/src/b.ts';
      }

      if (
        args.join(' ') ===
        'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '1\t0\tpackages/dev/src/a.ts\n1\t0\tpackages/dev/src/b.ts';
      }

      if (
        args.join(' ') ===
        'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return [
          'diff --git a/packages/dev/src/a.ts b/packages/dev/src/a.ts',
          '@@ -0,0 +1 @@',
          '+++counter',
          '\\ No newline at end of file',
          'diff --git a/packages/dev/src/b.ts b/packages/dev/src/b.ts',
          'new file mode 100644',
          '--- /dev/null',
          '+++ b/packages/dev/src/b.ts',
          '@@ -0,0 +1 @@',
          '+fetch("https://example.com")',
        ].join('\n');
      }

      throw new Error('unexpected git command');
    };

    const review = reviewDevChanges(runner, { mode: 'staged' });

    expect(review.diffHunks).toEqual([
      {
        filePath: 'packages/dev/src/a.ts',
        header: '@@ -0,0 +1 @@',
        addedLines: 1,
        removedLines: 0,
        startLine: 1,
        endLine: 1,
      },
      {
        filePath: 'packages/dev/src/b.ts',
        header: '@@ -0,0 +1 @@',
        addedLines: 1,
        removedLines: 0,
        startLine: 1,
        endLine: 1,
      },
    ]);
    expect(review.findings).toContainEqual(
      expect.objectContaining({
        title: 'Network access added',
        filePath: 'packages/dev/src/b.ts',
        line: 1,
      })
    );
  });

  it('reviews staged changes when explicitly requested', () => {
    const runner: DevCommandRunner = (_command, args) => {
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
          '@@ -4,0 +5 @@',
          '+fetch("https://example.com")',
        ].join('\n');
      }

      throw new Error('unexpected git command');
    };

    expect(reviewDevChanges(runner, { mode: 'staged' })).toMatchObject({
      schemaVersion: 1,
      source: 'staged',
      method: 'heuristic',
      summary: {
        files: ['packages/dev/src/index.ts'],
      },
      diffHunks: [
        {
          filePath: 'packages/dev/src/index.ts',
          addedLines: 1,
          removedLines: 0,
          startLine: 5,
          endLine: 5,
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
          title: 'Network access added',
          filePath: 'packages/dev/src/index.ts',
          line: 5,
        },
      ],
    });
  });
});

import { describe, expect, it } from 'vitest';
import {
  applyDevAiCommitSuggestion,
  DEV_DOMAIN,
  parseDevAiReviewFindings,
  previewDevCommit,
  type DevCommandRunner,
  type DevCommitResult,
} from './index';

describe('dev domain', () => {
  it('declares developer workflow commands', () => {
    expect(DEV_DOMAIN.name).toBe('dev');
    expect(DEV_DOMAIN.commands.map((command) => command.name)).toEqual([
      'commit',
      'review',
      'status',
      'sync',
    ]);
    expect(DEV_DOMAIN.capabilities).toMatchObject({
      modifiesGit: true,
      usesNetwork: true,
      accessesSecrets: true,
    });
    expect(DEV_DOMAIN.commands.find((command) => command.name === 'review')?.sensitive).toBe(true);
  });

  it('previews a commit message from staged changes', () => {
    const runner: DevCommandRunner = (_command, args) => {
      if (
        args.join(' ') ===
        'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'packages/dev/src/index.ts\npackages/dev/src/index.test.ts';
      }

      if (
        args.join(' ') ===
        'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '10\t2\tpackages/dev/src/index.ts\n5\t0\tpackages/dev/src/index.test.ts';
      }

      if (
        args.join(' ') ===
        'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return [
          'diff --git a/packages/dev/src/index.test.ts b/packages/dev/src/index.test.ts',
          '@@ -0,0 +1 @@',
          '+check(result);',
        ].join('\n');
      }

      throw new Error('unexpected git command');
    };

    expect(previewDevCommit(runner)).toEqual({
      schemaVersion: 1,
      status: 'ok',
      source: 'staged',
      method: 'heuristic',
      summary: {
        files: ['packages/dev/src/index.ts', 'packages/dev/src/index.test.ts'],
        untrackedFiles: [],
        additions: 15,
        deletions: 2,
        categories: {
          source: 1,
          test: 1,
          docs: 0,
          dependency: 0,
          workflow: 0,
          config: 0,
          other: 0,
        },
      },
      suggestion: {
        type: 'feat',
        scope: 'dev',
        subject: 'update dev',
        title: 'feat(dev): update dev',
        body: ['Staged files: 2.', 'Change size: +15/-2.', 'Categories: source=1, test=1.'],
      },
      message: 'feat(dev): update dev',
      findings: [],
      recommendedChecks: [
        'git diff --cached --check',
        "Run the project's checks for the changed code.",
      ],
    });
  });

  it('includes staged risk findings in commit preview', () => {
    const runner: DevCommandRunner = (_command, args) => {
      if (
        args.join(' ') ===
        'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'packages/dev/src/index.ts\ndist/cli.js';
      }

      if (
        args.join(' ') ===
        'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '1\t0\tpackages/dev/src/index.ts\n1\t0\tdist/cli.js';
      }

      if (
        args.join(' ') ===
        'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return [
          'diff --git a/packages/dev/src/index.ts b/packages/dev/src/index.ts',
          '@@ -1,0 +1 @@',
          '+const token = "ghp_' + 'abcdefghijklmnopqrstuvwxyz123456";',
        ].join('\n');
      }

      throw new Error('unexpected git command');
    };

    expect(previewDevCommit(runner)).toMatchObject({
      message: 'feat(dev): update dev',
      findings: expect.arrayContaining([
        expect.objectContaining({
          severity: 'warning',
          priority: 'medium',
          category: 'test',
          title: 'Tests not detected',
        }),
        expect.objectContaining({
          severity: 'warning',
          priority: 'high',
          category: 'quality',
          title: 'Generated artifact staged',
          filePath: 'dist/cli.js',
        }),
        expect.objectContaining({
          severity: 'warning',
          priority: 'high',
          category: 'security',
          title: 'Secret-like literal added',
          filePath: 'packages/dev/src/index.ts',
        }),
      ]),
    });
  });

  it('rejects commit preview when there are no staged changes', () => {
    const runner: DevCommandRunner = () => '';

    expect(() => previewDevCommit(runner)).toThrow('No staged changes found.');
  });

  it('classifies test-only staged changes as a test commit', () => {
    const runner: DevCommandRunner = (_command, args) => {
      if (
        args.join(' ') ===
        'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'packages/dev/src/index.test.ts';
      }
      if (
        args.join(' ') ===
        'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '5\t1\tpackages/dev/src/index.test.ts';
      }
      if (
        args.join(' ') ===
        'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '';
      }
      throw new Error('unexpected git command: ' + args.join(' '));
    };

    expect(previewDevCommit(runner)).toMatchObject({
      suggestion: expect.objectContaining({ type: 'test' }),
    });
  });

  it('applies an AI commit suggestion without mutating the preview', () => {
    const preview: DevCommitResult = {
      schemaVersion: 1,
      status: 'ok',
      source: 'staged',
      method: 'heuristic',
      summary: {
        files: ['a.ts'],
        untrackedFiles: [],
        additions: 1,
        deletions: 0,
        categories: {
          source: 1,
          test: 0,
          docs: 0,
          dependency: 0,
          workflow: 0,
          config: 0,
          other: 0,
        },
      },
      suggestion: {
        type: 'chore',
        scope: '',
        subject: 'original',
        title: 'chore: original',
        body: [],
      },
      message: 'chore: original',
      findings: [],
      recommendedChecks: [],
    };

    const applied = applyDevAiCommitSuggestion(
      preview,
      'feat(core): add feature\n\nLonger explanation line.'
    );

    expect(applied.suggestion).toMatchObject({
      type: 'feat',
      scope: 'core',
      subject: 'add feature',
      title: 'feat(core): add feature',
      body: ['Longer explanation line.'],
    });
    expect(applied.message).toBe('feat(core): add feature');
    // The original preview must stay untouched.
    expect(preview.message).toBe('chore: original');
    expect(preview.suggestion.title).toBe('chore: original');
  });

  it('parses fenced AI review findings and falls back to a summary finding', () => {
    const fenced = [
      '```json',
      '[{"severity":"warning","priority":"high","category":"security","title":"Injection","detail":"Fix it.","filePath":"a.ts","line":3}]',
      '```',
    ].join('\n');

    expect(parseDevAiReviewFindings(fenced)).toEqual([
      {
        severity: 'warning',
        priority: 'high',
        category: 'security',
        title: 'Injection',
        detail: 'Fix it.',
        filePath: 'a.ts',
        line: 3,
        hunkHeader: undefined,
      },
    ]);

    expect(() => parseDevAiReviewFindings('[{"severity":"fatal","line":-2}]')).toThrow(
      'AI review findings are invalid.'
    );
    expect(() =>
      parseDevAiReviewFindings(
        '[{"severity":"fatal","title":"Check","detail":"Inspect this.","line":-2}]'
      )
    ).toThrow('AI review findings are invalid.');

    // Non-JSON output becomes a single plain-text summary finding.
    expect(parseDevAiReviewFindings('The change looks fine overall.')).toEqual([
      {
        severity: 'info',
        priority: 'medium',
        category: 'quality',
        title: 'AI Code Review Summary',
        detail: 'The change looks fine overall.',
      },
    ]);
  });
});

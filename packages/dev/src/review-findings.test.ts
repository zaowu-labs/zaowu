import { describe, expect, it } from 'vitest';
import { previewDevCommit, reviewDevChanges, type DevCommandRunner } from './index';

describe('dev domain', () => {
  it('does not flag sensitive keywords in documentation-only diffs', () => {
    const runner: DevCommandRunner = (_command, args) => {
      if (
        args.join(' ') ===
        'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'docs/experience/ZW_AUTO_EXECUTION.md';
      }

      if (
        args.join(' ') ===
        'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '2\t0\tdocs/experience/ZW_AUTO_EXECUTION.md';
      }

      if (
        args.join(' ') ===
        'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return [
          'diff --git a/docs/experience/ZW_AUTO_EXECUTION.md b/docs/experience/ZW_AUTO_EXECUTION.md',
          '@@ -1,0 +2,2 @@',
          '+Shell execution remains blocked even when docs mention execFileSync.',
          '+Network execution remains blocked even when docs mention ' +
            'fet' +
            'ch("https://example.com").',
        ].join('\n');
      }

      throw new Error('unexpected git command');
    };

    const titles = reviewDevChanges(runner, { mode: 'staged' }).findings.map(
      (finding) => finding.title
    );

    expect(titles).not.toContain('Shell execution added');
    expect(titles).not.toContain('Network access added');
    expect(titles).not.toContain('File mutation added');
  });

  it('flags package manifest and lockfile consistency risks', () => {
    const runner: DevCommandRunner = (_command, args) => {
      if (
        args.join(' ') ===
        'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'packages/auto/package.json';
      }

      if (
        args.join(' ') ===
        'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '1\t0\tpackages/auto/package.json';
      }

      if (
        args.join(' ') ===
        'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '';
      }

      throw new Error('unexpected git command');
    };

    expect(reviewDevChanges(runner, { mode: 'staged' }).findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: 'warning',
          title: 'Dependency metadata changed',
        }),
        expect.objectContaining({
          severity: 'warning',
          title: 'Package manifest without lockfile',
        }),
      ])
    );
  });

  it('prioritizes secret-like literals and destructive Git commands', () => {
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
        return '2\t0\tpackages/dev/src/index.ts';
      }

      if (
        args.join(' ') ===
        'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return [
          'diff --git a/packages/dev/src/index.ts b/packages/dev/src/index.ts',
          '@@ -1,0 +1,2 @@',
          '+const token = "ghp_' + 'abcdefghijklmnopqrstuvwxyz123456";',
          '+execFileSync("git", ["reset", "--hard"])',
        ].join('\n');
      }

      throw new Error('unexpected git command');
    };

    expect(reviewDevChanges(runner, { mode: 'staged' }).findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: 'warning',
          priority: 'high',
          category: 'security',
          title: 'Secret-like literal added',
          filePath: 'packages/dev/src/index.ts',
        }),
        expect.objectContaining({
          severity: 'warning',
          priority: 'high',
          category: 'git',
          title: 'Destructive Git command added',
          filePath: 'packages/dev/src/index.ts',
        }),
      ])
    );
  });

  it('flags package source changes without matching package tests', () => {
    const runner: DevCommandRunner = (_command, args) => {
      if (
        args.join(' ') ===
        'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return [
          'packages/dev/src/index.ts',
          'packages/dev/src/index.test.ts',
          'packages/auto/src/index.ts',
        ].join('\n');
      }

      if (
        args.join(' ') ===
        'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return [
          '1\t0\tpackages/dev/src/index.ts',
          '1\t0\tpackages/dev/src/index.test.ts',
          '1\t0\tpackages/auto/src/index.ts',
        ].join('\n');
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

    expect(reviewDevChanges(runner, { mode: 'staged' }).findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: 'warning',
          title: 'Package tests not detected',
          detail:
            'No added or modified test code was detected in package(s) auto. Check changes to those packages with matching tests.',
        }),
      ])
    );
  });

  it('flags lockfile changes without package manifests', () => {
    const runner: DevCommandRunner = (_command, args) => {
      if (
        args.join(' ') ===
        'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'pnpm-lock.yaml';
      }

      if (
        args.join(' ') ===
        'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '1\t1\tpnpm-lock.yaml';
      }

      if (
        args.join(' ') ===
        'diff --cached --unified=3 --src-prefix=a/ --dst-prefix=b/ --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '';
      }

      throw new Error('unexpected git command');
    };

    expect(reviewDevChanges(runner, { mode: 'staged' }).findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: 'warning',
          title: 'Lockfile without package manifest',
        }),
      ])
    );
  });

  it('does not classify files merely ending in package.json as dependency changes', () => {
    const runner: DevCommandRunner = (_command, args) => {
      if (
        args.join(' ') ===
        'diff --cached --name-only -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return 'packages/dev/src/fixtures/my-package.json';
      }
      if (
        args.join(' ') ===
        'diff --cached --numstat -z --no-ext-diff --no-textconv --no-color --no-relative'
      ) {
        return '5\t1\tpackages/dev/src/fixtures/my-package.json';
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
      suggestion: expect.objectContaining({ type: 'feat' }),
    });
  });
});

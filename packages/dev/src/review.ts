import type {
  DevCommandRunner,
  DevCommitResult,
  GitChangeSummary,
  DevReviewMode,
  DevReviewResult,
} from './contracts.js';
import {
  getStagedSummary,
  getReviewDiffHunks,
  getWorkingTreeSummary,
  toPublicDiffHunks,
  capturePatch,
} from './changes.js';
import { ZaoWuError } from '@zaowu-labs/core';
import type { ParsedDiffHunk } from './diff.js';
import { createCommitSuggestion } from './commit-message.js';
import { createDevChangeFindings } from './findings.js';
import { getRecommendedChecks } from './recommendations.js';

const DEV_REVIEW_SCHEMA_VERSION = 1;
const DEV_COMMIT_SCHEMA_VERSION = 1;

export const previewDevCommit = (
  commandRunner: DevCommandRunner,
  options: { cwd?: string } = {}
): DevCommitResult => {
  const summary = getStagedSummary(commandRunner, options.cwd);

  if (summary.files.length === 0) {
    throw new ZaoWuError({
      code: 'NO_STAGED_CHANGES',
      message: 'No staged changes found.',
      why: '`zw dev commit` reads staged Git changes by default and does not modify Git state.',
      fix: 'Run `git add <files>` and try again, or use `zw dev review` for unstaged changes.',
    });
  }

  const diffHunks = getReviewDiffHunks(commandRunner, 'staged', options.cwd);
  return analyzeCommit(summary, diffHunks);
};

const analyzeCommit = (summary: GitChangeSummary, diffHunks: ParsedDiffHunk[]): DevCommitResult => {
  const suggestion = createCommitSuggestion(summary);

  return {
    schemaVersion: DEV_COMMIT_SCHEMA_VERSION,
    status: 'ok',
    source: 'staged',
    method: 'heuristic',
    summary,
    suggestion,
    message: suggestion.title,
    findings: createDevChangeFindings(summary, diffHunks, {
      includeSummary: false,
      includeUntracked: false,
    }),
    recommendedChecks: getRecommendedChecks(summary, 'staged'),
  };
};

export const collectReview = (
  commandRunner: DevCommandRunner,
  options: { cwd?: string; mode?: DevReviewMode } = {}
) => {
  let source: DevReviewResult['source'] = 'staged';
  let summary =
    options.mode === 'worktree'
      ? getWorkingTreeSummary(commandRunner, options.cwd)
      : getStagedSummary(commandRunner, options.cwd);

  if (options.mode === 'worktree') {
    source = 'working-tree';
  }

  if (summary.files.length === 0 && (!options.mode || options.mode === 'auto')) {
    source = 'working-tree';
    summary = getWorkingTreeSummary(commandRunner, options.cwd);
  }

  if (summary.files.length === 0) {
    const sourceDescription =
      options.mode === 'staged'
        ? 'staged changes'
        : options.mode === 'worktree'
          ? 'working-tree changes'
          : 'staged or working-tree changes';

    throw new ZaoWuError({
      code: 'NO_CHANGES_TO_REVIEW',
      message: 'No changes found to review.',
      why: `ZaoWu could not find ${sourceDescription}.`,
      fix: 'Change files or stage changes before running `zw dev review`.',
    });
  }

  const diffHunks = getReviewDiffHunks(commandRunner, source, options.cwd);
  return { source, summary, hunks: diffHunks };
};

export const reviewDevChanges = (
  commandRunner: DevCommandRunner,
  options: { cwd?: string; mode?: DevReviewMode } = {}
): DevReviewResult => {
  const { source, summary, hunks } = collectReview(commandRunner, options);
  return analyzeReview(source, summary, hunks);
};
export const analyzeReview = (
  source: DevReviewResult['source'],
  summary: GitChangeSummary,
  diffHunks: ParsedDiffHunk[],
  includedUntracked?: number
): DevReviewResult => {
  const findings = createDevChangeFindings(summary, diffHunks, {
    includeSummary: true,
    includeUntracked: true,
    includedUntracked,
  });

  return {
    schemaVersion: DEV_REVIEW_SCHEMA_VERSION,
    status: 'ok',
    source,
    method: 'heuristic',
    summary,
    diffHunks: toPublicDiffHunks(diffHunks),
    findings,
    recommendedChecks: getRecommendedChecks(summary, source),
  };
};

export const prepareDevCommit = (runner: DevCommandRunner, cwd: string) => {
  const { summary, hunks, diffText, digest } = capturePatch(runner, cwd, 'staged', true);
  return { result: analyzeCommit(summary, hunks), diffText, digest };
};
export const prepareDevReview = (runner: DevCommandRunner, cwd: string, mode: DevReviewMode) => {
  const { source, summary, hunks, diffText, digest } = capturePatch(runner, cwd, mode, false);
  return { result: analyzeReview(source, summary, hunks), diffText, digest };
};

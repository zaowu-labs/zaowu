import type { GitChangeSummary, DevReviewResult, ReviewRange } from './contracts.js';

export const getRecommendedChecks = (
  summary: GitChangeSummary,
  source: DevReviewResult['source'] | ReviewRange
): string[] => {
  const checks: string[] = [];
  if (summary.untrackedFiles.length)
    checks.push(
      'Inspect the untracked files, then stage the intended paths and run zw dev review --staged.'
    );
  if (summary.files.length === summary.untrackedFiles.length) return checks;
  checks.push(
    typeof source === 'object'
      ? 'git diff --check ' + source.mergeBase + ' ' + source.headCommit
      : source === 'staged'
        ? 'git diff --cached --check'
        : 'git diff --check'
  );
  const { source: code, test, dependency, workflow, config, docs } = summary.categories;
  if (dependency) checks.push("Verify dependency resolution with the project's package manager.");
  if (code || test || dependency || workflow || config)
    checks.push("Run the project's checks for the changed code.");
  if (docs) checks.push('Check the changed documentation links and examples.');
  return checks;
};

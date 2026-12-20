import { isDependencyPath, isTestFile, getFileCategory } from './changes.js';
import type { GitChangeSummary, DevChangeCategories, DevCommitSuggestion } from './contracts.js';

const inferCommitType = (files: readonly string[]): string => {
  if (files.every((file) => file.startsWith('docs/') || file.endsWith('.md'))) {
    return 'docs';
  }

  if (files.some(isDependencyPath)) {
    return 'chore';
  }

  // Test-only changes must be classified before the general src/ check;
  // test files live under src/, so the previous order made `test` unreachable.
  if (files.every(isTestFile)) {
    return 'test';
  }

  if (files.some((file) => file.startsWith('packages/') && file.includes('/src/'))) {
    return 'feat';
  }

  return 'chore';
};

const inferScope = (files: readonly string[]): string => {
  const scopes = new Set(files.map((file) => /^packages\/([^/]+)/.exec(file)?.[1]).filter(Boolean));
  const packageMatch = scopes.size === 1 ? [...scopes][0] : undefined;
  if (scopes.size > 1) return 'project';

  if (packageMatch) {
    return packageMatch;
  }

  if (files.every((file) => file.startsWith('docs/') || file.endsWith('.md'))) {
    return 'docs';
  }

  if (files.some(isDependencyPath)) {
    return 'deps';
  }

  if (files.some((file) => file.startsWith('.github/workflows/') || file.startsWith('scripts/'))) {
    return 'workflow';
  }

  if (
    files.some(
      (file) =>
        file === 'tsconfig.json' ||
        file === 'eslint.config.js' ||
        file === '.prettierrc' ||
        file.startsWith('.changeset/')
    )
  ) {
    return 'config';
  }

  return 'project';
};

const normalizeCommitScope = (scope: string): string =>
  scope
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'project';

const inferCommitSubject = (summary: GitChangeSummary, scope: string): string => {
  if (summary.categories.dependency > 0) {
    return summary.categories.source > 0
      ? `update ${scope} sources and dependencies`
      : 'update dependency metadata';
  }

  if (
    summary.categories.docs > 0 &&
    summary.files.every((file) => getFileCategory(file) === 'docs')
  ) {
    return 'update documentation';
  }

  if (summary.categories.test > 0 && summary.categories.source === 0) {
    return 'update tests';
  }

  if (summary.categories.workflow > 0 && summary.categories.source === 0) {
    return 'update workflows';
  }

  if (summary.categories.config > 0 && summary.categories.source === 0) {
    return 'update configuration';
  }

  return `update ${scope}`;
};

const describeCommitCategories = (categories: DevChangeCategories): string => {
  const entries = Object.entries(categories)
    .filter(([, count]) => count > 0)
    .map(([name, count]) => `${name}=${count}`);

  return entries.length > 0 ? entries.join(', ') : 'none';
};

export const createCommitSuggestion = (summary: GitChangeSummary): DevCommitSuggestion => {
  const type = inferCommitType(summary.files);
  const scope = normalizeCommitScope(inferScope(summary.files));
  const subject = inferCommitSubject(summary, scope);
  const title = `${type}(${scope}): ${subject}`;

  return {
    type,
    scope,
    subject,
    title,
    body: [
      `Staged files: ${summary.files.length}.`,
      `Change size: +${summary.additions}/-${summary.deletions}.`,
      `Categories: ${describeCommitCategories(summary.categories)}.`,
    ],
  };
};

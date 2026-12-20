import { addTestFindings } from './test-evidence.js';
import type { DevReviewFinding, GitChangeSummary } from './contracts.js';
import {
  isPackageManifestPath,
  isNodeLockfile,
  normalizePath,
  isDependencyPath,
} from './changes.js';
import path from 'node:path';
import { findingWriter } from './finding-set.js';
import type { ParsedDiffHunk } from './diff.js';
import { addDiffHeuristicFindings } from './diff-rules.js';

const addDependencyConsistencyFindings = (
  findings: DevReviewFinding[],
  files: readonly string[]
): void => {
  const hasPackageManifest = files.some(isPackageManifestPath);
  const hasLockfile = files.some(isNodeLockfile);

  if (hasPackageManifest && !hasLockfile) {
    findings.push({
      severity: 'warning',
      priority: 'medium',
      category: 'dependency',
      title: 'Package manifest without lockfile',
      detail:
        'A package manifest changed without a corresponding lockfile change. Check whether its dependency declarations changed.',
    });
  }

  if (hasLockfile && !hasPackageManifest) {
    findings.push({
      severity: 'warning',
      priority: 'medium',
      category: 'dependency',
      title: 'Lockfile without package manifest',
      detail:
        'A lockfile changed without a package manifest. Check the resolved dependency changes.',
    });
  }
};

const isGeneratedArtifactFile = (filePath: string): boolean => {
  const normalized = normalizePath(filePath);
  const fileName = path.basename(filePath);

  return (
    normalized.includes('/dist/') ||
    normalized.startsWith('dist/') ||
    normalized.includes('/coverage/') ||
    normalized.startsWith('coverage/') ||
    normalized.includes('/node_modules/') ||
    normalized.startsWith('node_modules/') ||
    normalized.includes('/.turbo/') ||
    normalized.startsWith('.turbo/') ||
    fileName.endsWith('.tsbuildinfo') ||
    fileName.endsWith('.tgz')
  );
};

const addGeneratedArtifactFindings = (
  findings: DevReviewFinding[],
  files: readonly string[]
): void => {
  const addFinding = findingWriter(findings);
  for (const file of files.filter(isGeneratedArtifactFile)) {
    addFinding({
      severity: 'warning',
      priority: 'high',
      category: 'quality',
      title: 'Generated artifact staged',
      detail:
        'This path looks like a build, coverage, dependency, or package artifact; confirm it belongs in source control before committing.',
      filePath: file,
    });
  }
};

export const createDevChangeFindings = (
  summary: GitChangeSummary,
  diffHunks: readonly ParsedDiffHunk[],
  options: { includeSummary: boolean; includeUntracked: boolean; includedUntracked?: number }
): DevReviewFinding[] => {
  const findings: DevReviewFinding[] = [];

  if (options.includeSummary) {
    findings.push({
      severity: 'info',
      priority: 'low',
      category: 'summary',
      title: 'Change size',
      detail: `${summary.files.length} file(s), +${summary.additions}/-${summary.deletions}.`,
    });
  }

  if (options.includeUntracked && summary.untrackedFiles.length > 0) {
    findings.push({
      severity: 'warning',
      priority: 'medium',
      category: 'git',
      title: 'Untracked files detected',
      detail:
        options.includedUntracked === undefined
          ? `${summary.untrackedFiles.length} untracked file(s) are listed by name only; stage them to include full diff context.`
          : `Reviewed ${options.includedUntracked} untracked file(s) locally. Listed ${summary.untrackedFiles.length - options.includedUntracked} by name only. Stage intended changes before committing.`,
    });
  }

  // Scan each edit once while keeping the report's established section order.
  const patchFindings: DevReviewFinding[] = [];
  const testEdits = addDiffHeuristicFindings(patchFindings, diffHunks);
  addTestFindings(findings, summary, diffHunks, testEdits);

  if (summary.files.some(isDependencyPath)) {
    findings.push({
      severity: 'warning',
      priority: 'medium',
      category: 'dependency',
      title: 'Dependency metadata changed',
      detail: 'Run a frozen install, build, and tests before merging.',
    });
  }

  addDependencyConsistencyFindings(findings, summary.files);
  addGeneratedArtifactFindings(findings, summary.files);
  for (const finding of patchFindings) findings.push(finding);

  return findings;
};

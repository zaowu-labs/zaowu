import { parseLocalPatch, localContext } from './local-patch.js';
import path from 'node:path';
import { parseGitPatch, type ParsedDiffHunk } from './diff.js';
import { hashOperationContent, ZaoWuError } from '@zaowu-labs/core';
import { runGit } from './git.js';
import {
  DEV_CHANGE_CATEGORIES,
  type DevChangeCategories,
  type DevChangeCategory,
  type DevCommandRunner,
  type DevDiffHunk,
  type DevReviewMode,
  type DevReviewResult,
  type GitChangeSummary,
} from './contracts.js';
const createEmptyCategories = (): DevChangeCategories =>
  Object.fromEntries(DEV_CHANGE_CATEGORIES.map((cat) => [cat, 0])) as DevChangeCategories;

export const normalizePath = (filePath: string): string => filePath.replaceAll('\\', '/');

export const isTestFile = (filePath: string): boolean => {
  // A workspace named "test" is not itself a test directory.
  const local = normalizePath(filePath).replace(/^packages\/[^/]+\//, '');
  return /(?:^|\/)(?:tests?|__tests__)\/|(?:\.test|\.spec|_test)\.[^/]+$|(?:^|\/)test_[^/]+\.py$/.test(
    local
  );
};

export const isPackageManifestPath = (filePath: string): boolean => {
  const file = normalizePath(filePath);

  return file === 'package.json' || file.endsWith('/package.json');
};

export const isNodeLockfile = (filePath: string): boolean =>
  [
    'pnpm-lock.yaml',
    'package-lock.json',
    'npm-shrinkwrap.json',
    'yarn.lock',
    'bun.lock',
    'bun.lockb',
  ].includes(path.posix.basename(normalizePath(filePath)));

export const isDependencyPath = (filePath: string): boolean =>
  isPackageManifestPath(filePath) || isNodeLockfile(filePath);

export const getFileCategory = (filePath: string): DevChangeCategory => {
  const file = normalizePath(filePath);

  if (isTestFile(file)) {
    return 'test';
  }

  if (isDependencyPath(file)) {
    return 'dependency';
  }

  if (file.startsWith('.github/workflows/') || file.startsWith('scripts/')) {
    return 'workflow';
  }

  if (file.startsWith('docs/') || file.endsWith('.md')) {
    return 'docs';
  }

  if (/\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|rb|c|cpp|h|cs)$/.test(file)) {
    return 'source';
  }

  if (
    file === 'tsconfig.json' ||
    file === 'eslint.config.js' ||
    file === '.prettierrc' ||
    file.startsWith('.changeset/')
  ) {
    return 'config';
  }

  return 'other';
};

const summarizeCategories = (files: readonly string[]): DevChangeCategories => {
  const categories = createEmptyCategories();

  for (const file of files) {
    categories[getFileCategory(file)] += 1;
  }

  return categories;
};

const parseNumstat = (
  output: string,
  files: readonly string[],
  untrackedFiles: readonly string[] = []
): GitChangeSummary => {
  let additions = 0;
  let deletions = 0;
  const allFiles = [...new Set([...files, ...untrackedFiles])];

  const nulSeparated = output.includes('\0');
  const entries = output.split(nulSeparated ? '\0' : /\r?\n/);
  for (let index = 0; index < entries.length; index++) {
    const match = /^(\d+|-)\t(\d+|-)\t(.*)$/s.exec(entries[index]);
    if (!match) continue;
    additions += Number.parseInt(match[1], 10) || 0;
    deletions += Number.parseInt(match[2], 10) || 0;
    // NUL-formatted renames carry two path records after an empty path slot.
    if (nulSeparated && !match[3]) index += 2;
  }

  return {
    files: allFiles,
    untrackedFiles: [...untrackedFiles],
    additions,
    deletions,
    categories: summarizeCategories(allFiles),
  };
};

const getChangedFiles = (
  commandRunner: DevCommandRunner,
  args: readonly string[],
  cwd?: string
): string[] => {
  const output = runGit(commandRunner, args, cwd);
  return output.split(output.includes('\0') ? '\0' : /\r?\n/).filter(Boolean);
};

const getSummary = (
  commandRunner: DevCommandRunner,
  nameArgs: readonly string[],
  numstatArgs: readonly string[],
  cwd?: string
): GitChangeSummary => {
  const files = getChangedFiles(commandRunner, nameArgs, cwd);

  if (files.length === 0) {
    return {
      files: [],
      untrackedFiles: [],
      additions: 0,
      deletions: 0,
      categories: createEmptyCategories(),
    };
  }

  return parseNumstat(runGit(commandRunner, numstatArgs, cwd), files);
};

export const getStagedSummary = (commandRunner: DevCommandRunner, cwd?: string): GitChangeSummary =>
  getSummary(
    commandRunner,
    ['diff', '--cached', '--name-only', '-z'],
    ['diff', '--cached', '--numstat', '-z'],
    cwd
  );

export const getWorkingTreeSummary = (
  commandRunner: DevCommandRunner,
  cwd?: string
): GitChangeSummary =>
  parseNumstat(
    runGit(commandRunner, ['diff', '--numstat', '-z'], cwd),
    getChangedFiles(commandRunner, ['diff', '--name-only', '-z'], cwd),
    getChangedFiles(
      commandRunner,
      ['ls-files', '--others', '--exclude-standard', '--full-name', '-z', '--', ':/'],
      cwd
    )
  );

export const toPublicDiffHunks = (hunks: readonly ParsedDiffHunk[]): DevDiffHunk[] =>
  hunks.map(({ filePath, header, addedLines, removedLines, startLine, endLine }) => ({
    filePath,
    header,
    addedLines,
    removedLines,
    startLine,
    endLine,
  }));

const readGitPatch = (
  commandRunner: DevCommandRunner,
  source: DevReviewResult['source'],
  cwd?: string,
  patchOptions: readonly string[] = []
): string =>
  runGit(
    commandRunner,
    [
      'diff',
      ...(source === 'staged' ? ['--cached'] : []),
      ...patchOptions,
      '--src-prefix=a/',
      '--dst-prefix=b/',
    ],
    cwd,
    { maxBuffer: 8 * 1024 * 1024 }
  );

export const getReviewDiffHunks = (
  commandRunner: DevCommandRunner,
  source: DevReviewResult['source'],
  cwd?: string
): ParsedDiffHunk[] =>
  parseLocalPatch(readGitPatch(commandRunner, source, cwd, [localContext])).hunks;

/** Exact read-only diff used by CLI composition; errors must not become empty prompts. */
export const readDevDiff = (
  commandRunner: DevCommandRunner,
  options: { cwd?: string; source: DevReviewResult['source'] }
): string => readGitPatch(commandRunner, options.source, options.cwd);

// No second tracked read: the summary, heuristic evidence and transmitted patch
// all describe the same bytes. Untracked names are disclosure only.
export const capturePatch = (
  runner: DevCommandRunner,
  cwd: string,
  mode: DevReviewMode,
  commit: boolean
) => {
  let source: DevReviewResult['source'] = mode === 'worktree' ? 'working-tree' : 'staged';
  let diffText = readDevDiff(runner, { source, cwd });
  if (!diffText.trim() && mode === 'auto') {
    source = 'working-tree';
    diffText = readDevDiff(runner, { source, cwd });
  }
  const { files, hunks } = parseGitPatch(diffText);
  if (!diffText.trim() || !files.length)
    throw new ZaoWuError({
      code: commit ? 'NO_STAGED_CHANGES' : 'NO_CHANGES_TO_REVIEW',
      message: commit
        ? 'No staged changes found.'
        : 'No tracked diff context is available for AI review.',
      why: 'A model needs a nonempty Git patch with identifiable files. Untracked paths alone are insufficient.',
      fix: 'Inspect the changes, stage the intended files and preview the command again.',
    });
  const untrackedFiles =
    source === 'working-tree'
      ? getChangedFiles(
          runner,
          ['ls-files', '--others', '--exclude-standard', '--full-name', '-z', '--', ':/'],
          cwd
        )
      : [];
  const summary = summarizePatch(files, hunks, untrackedFiles);
  return {
    source,
    diffText,
    hunks,
    summary,
    digest: hashOperationContent(JSON.stringify([source, diffText, untrackedFiles])),
  };
};

export function summarizePatch(
  files: readonly string[],
  hunks: readonly ParsedDiffHunk[],
  untrackedFiles: string[] = []
) {
  const allFiles = [...new Set([...files, ...untrackedFiles])];
  const summary: GitChangeSummary = {
    files: allFiles,
    untrackedFiles,
    categories: summarizeCategories(allFiles),
    additions: hunks.reduce((n, h) => n + h.addedLines, 0),
    deletions: hunks.reduce((n, h) => n + h.removedLines, 0),
  };
  return summary;
}

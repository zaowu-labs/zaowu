import { ZaoWuError } from '@zaowu-labs/core';
import { getWorkingTreeSummary, getReviewDiffHunks } from './changes.js';
import type { DevCommandRunner } from './contracts.js';
import type { ParsedDiffHunk } from './diff.js';
import { impactSnapshot } from './impact-snapshot.js';
import { analyzeSnapshot, type ImpactOptions } from './impact.js';
import { includeUntracked } from './untracked.js';
import { analyzeReview } from './review.js';

// Represent an addition directly. Source text and unusual filenames never
// pass through a synthetic Git patch or a shell command.
function addition(filePath: string, text: string, budget: { lines: number }): ParsedDiffHunk {
  const lines = text.endsWith('\n') ? text.slice(0, -1) : text;
  for (let i = 0; i <= lines.length; i++) {
    if ((i === lines.length || lines[i] === '\n') && --budget.lines < 0)
      throw new ZaoWuError({
        code: 'GIT_COMMAND_FAILED',
        message: 'Too many added lines in untracked files.',
        why: 'Local inclusion allows 250,000 lines across all new sources.',
        fix: 'Exclude generated files or omit --include-untracked and review them separately.',
      });
  }
  const addedText = lines.split('\n').map((line) => line.replace(/\r$/, ''));
  const addedLines = addedText.length;
  return {
    filePath,
    header: `@@ -0,0 +1,${addedLines} @@`,
    addedLines,
    removedLines: 0,
    startLine: 1,
    endLine: addedLines,
    shownNewLines: addedLines,
    addedText,
    addedLineNumbers: addedText.map((_, i) => i + 1),
    edits: [{ removed: [], firstAdded: 0, endAdded: addedLines }],
  };
}

export async function reviewWorktreeWithUntracked(
  runner: DevCommandRunner,
  cwd: string,
  options: ImpactOptions = {}
) {
  const summary = getWorkingTreeSummary(runner, cwd);
  if (!summary.files.length)
    throw new ZaoWuError({
      code: 'NO_CHANGES_TO_REVIEW',
      message: 'No changes found to review.',
      why: 'The working tree has no unstaged changes or nonignored new files.',
      fix: 'Edit a file or check staged changes with zw dev review --staged.',
    });
  const hunks = getReviewDiffHunks(runner, 'working-tree', cwd);
  const snapshot = impactSnapshot(runner, cwd, 'working-tree');
  const included = includeUntracked(runner, cwd, summary.untrackedFiles, snapshot);
  const budget = { lines: 250000 };
  for (const file of included) {
    const text = snapshot.after.get(file);
    if (!text) continue;
    const hunk = addition(file, text, budget);
    hunks.push(hunk);
    summary.additions += hunk.addedLines;
  }
  const impact = await analyzeSnapshot(snapshot, options, hunks);
  const review = analyzeReview('working-tree', summary, hunks, included.length);
  review.impact = impact;
  review.impact.untracked = {
    included,
    listedOnly: summary.untrackedFiles.length - included.length,
  };
  return review;
}

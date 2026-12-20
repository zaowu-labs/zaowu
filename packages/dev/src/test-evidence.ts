import { isTestFile, normalizePath } from './changes.js';
import type { DevReviewFinding, GitChangeSummary } from './contracts.js';
import type { ParsedDiffHunk } from './diff.js';
import { matchingLines } from './finding-set.js';
import { ahead, type ScriptLine } from './script-fragments.js';

// A line wrap can split an assertion into several lines. Check whether
// deleting tokens from the old edit accounts for all the remaining code.
function hasEditedTokens(before: ScriptLine[], after: ScriptLine[]) {
  if (!after.length) return false;
  const old = before.flatMap((line) => line.tokens);
  let i = 0;
  for (const line of after) {
    for (const token of line.tokens) {
      if (token === ';') continue;
      while (i < old.length && old[i] !== token) i++;
      if (i === old.length) return true;
      i++;
    }
  }
  return false;
}

const runners = new Set(['it', 'test', 'describe']);
const disabled = new Set(['xit', 'xtest', 'xdescribe']);

function disabledRows(lines: ScriptLine[], record: (row: number) => void) {
  let previous: string | undefined;
  for (const [row, line] of lines.entries()) {
    for (const [index, token] of line.tokens.entries()) {
      const member = previous === '.' || previous === '?.';
      previous = token;
      if (member || (!runners.has(token) && !disabled.has(token))) continue;
      const next = ahead(lines, row, index + 1);
      if (disabled.has(token)) {
        if (next[0] === '(') record(row);
      } else if (next[0] === '.' && (next[1] === 'skip' || next[1] === 'todo')) {
        if (next[2] === '(' || (next[2] === '.' && next[3] === 'each' && next[4] === '('))
          record(row);
      }
    }
  }
}

// The behavior scanner supplies both sides of each contiguous edit. Do not
// join unrelated patch ranges or parse the same script a second time.
export function testInspector(hunk: ParsedDiffHunk, edits: Set<string>) {
  if (hunk.commentOnly || !isTestFile(hunk.filePath)) return;
  if (otherTestEdit(hunk)) edits.add(hunk.filePath);
  const markers = matchingLines();
  return {
    inspect(before: ScriptLine[], after: ScriptLine[], start: number) {
      if (!hasEditedTokens(before, after)) return;
      edits.add(hunk.filePath);
      if (/\.[cm]?[jt]sx?$/i.test(hunk.filePath))
        disabledRows(after, (row) => markers.record(hunk.addedLineNumbers[start + row]));
    },
    report(add: (finding: DevReviewFinding) => void) {
      const location = markers.location();
      if (!location) return;
      add({
        severity: 'warning',
        priority: 'medium',
        category: 'test',
        title: 'Disabled test marker added',
        detail:
          'A test or suite appears to be disabled. Verify the reason and run the affected checks before merging.',
        filePath: hunk.filePath,
        hunkHeader: hunk.header,
        ...location,
      });
    },
  };
}

// For non-script tests use a bounded path heuristic. Fixtures, snapshots,
// manifests and documentation in a test directory do not establish a check.
function otherTestEdit(hunk: ParsedDiffHunk) {
  if (!/\.(?:go|rs|java|kt|rb|c|cpp|h|cs|swift|sh|bash|zsh|ps1|bat|cmd)$/i.test(hunk.filePath))
    return false;
  return hunk.addedText.some((line) => !/^\s*(?:$|\/\/|#|\/\*|\*)/.test(line));
}

const owner = (path: string) => /^packages\/([^/]+)\//.exec(normalizePath(path))?.[1];

export function addTestFindings(
  findings: DevReviewFinding[],
  summary: GitChangeSummary,
  hunks: readonly ParsedDiffHunk[],
  edits: ReadonlySet<string>
) {
  const commentOnly = new Set(hunks.filter((h) => h.commentOnly).map((h) => h.filePath));
  const packages = new Set<string>();
  for (const file of summary.files) {
    const name = owner(file);
    if (
      name &&
      normalizePath(file).includes('/src/') &&
      !isTestFile(file) &&
      !commentOnly.has(file)
    )
      packages.add(name);
  }
  if (!packages.size) return;
  if (!edits.size)
    findings.push({
      severity: 'warning',
      priority: 'medium',
      category: 'test',
      title: 'Tests not detected',
      detail:
        'Source files changed without detected additions or modifications to test code. Add a test for the changed behavior.',
    });
  for (const test of edits) {
    const name = owner(test);
    if (name) packages.delete(name);
  }
  if (packages.size)
    findings.push({
      severity: 'warning',
      priority: 'medium',
      category: 'test',
      title: 'Package tests not detected',
      detail: `No added or modified test code was detected in package(s) ${[...packages].join(', ')}. Check changes to those packages with matching tests.`,
    });
}

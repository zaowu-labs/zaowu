import { parseGitPatch, type ParsedDiffHunk } from './diff.js';

// Keep context private to the lexical checks. Git merges nearby edits when
// asked for context, but the local report identifies each changed range.
export const localContext = '--unified=3';

function range(next: number, count: number) {
  if (!count) return next - 1 + ',0';
  return count === 1 ? String(next) : next + ',' + count;
}

function changedRanges(hunk: ParsedDiffHunk): ParsedDiffHunk[] {
  if (hunk.shownNewLines === hunk.addedLines) return [hunk];
  let oldLine = Number(hunk.header.match(/^@@\s+-(\d+)/)![1]);
  let newLine = hunk.startLine;
  return hunk.edits.map(({ context, firstAdded, endAdded, removed }, index) => {
    const through = context?.length ?? 0;
    oldLine += through;
    newLine += through;
    const addedLines = endAdded - firstAdded;
    // For a deletion, Git reports the preceding line in the new file,
    // including line zero when deleting at the beginning.
    const startLine = addedLines ? newLine : newLine - 1;
    const edit: ParsedDiffHunk = {
      filePath: hunk.filePath,
      header: `@@ -${range(oldLine, removed.length)} +${range(newLine, addedLines)} @@`,
      startLine,
      endLine: newLine + addedLines - 1,
      addedLines,
      removedLines: removed.length,
      shownNewLines: addedLines,
      addedText: hunk.addedText.slice(firstAdded, endAdded),
      addedLineNumbers: hunk.addedLineNumbers.slice(firstAdded, endAdded),
      edits: [{ context, removed, firstAdded: 0, endAdded: addedLines }],
      continuesPrevious: index > 0,
    };
    newLine += addedLines;
    oldLine += removed.length;
    return edit;
  });
}

export function parseLocalPatch(diff: string) {
  const { files, hunks } = parseGitPatch(diff);
  return { files, hunks: hunks.flatMap(changedRanges) };
}

import type ts from 'typescript';
import type { ParsedDiffHunk } from './diff.js';
import type { Effect } from './script-imports.js';
import type { program } from './impact-compiler.js';
import { commentsOnly } from './impact-comments.js';
import { resolveCallSite } from './impact-calls.js';

// A stale or partial copy cannot override the patch scanner. Validate all
// added lines of each file before replacing any of its lexical results.
function matchingLines(src: ts.SourceFile, list: ParsedDiffHunk[]) {
  const starts = src.getLineStarts();
  const added = new Map<number, { hunk: ParsedDiffHunk; index: number }>();
  for (const hunk of list) {
    for (const [index, line] of hunk.addedLineNumbers.entries()) {
      if (starts[line - 1] === undefined) return;
      if (
        hunk.addedText[index] !==
        src.text.slice(starts[line - 1], starts[line]).replace(/\r?\n$/, '')
      )
        return;
      added.set(line - 1, { hunk, index });
    }
  }
  return added;
}

export function annotatePatch(
  compiler: typeof ts,
  snapshot: ReturnType<typeof program>,
  hunks: ParsedDiffHunk[],
  prior?: ReturnType<typeof program>
) {
  const byFile = new Map<string, ParsedDiffHunk[]>();
  for (const hunk of hunks) {
    if (!/\.[cm]?[jt]sx?$/i.test(hunk.filePath)) continue;
    const list = byFile.get(hunk.filePath) ?? [];
    list.push(hunk);
    byFile.set(hunk.filePath, list);
  }
  for (const [file, list] of byFile) {
    const src = snapshot.source(file);
    if (!src || snapshot.syntax.has(file)) continue;
    const added = matchingLines(src, list);
    if (!added) continue;
    if (prior && !prior.syntax.has(file) && commentsOnly(compiler, prior.source(file), src, list))
      for (const hunk of list) hunk.commentOnly = true;
    if (!added.size) continue;
    for (const hunk of list) hunk.resolvedCalls = new Map();
    const resolve = resolveCallSite(compiler, snapshot.checker(), src);
    const stack: ts.Node[] = [src];
    while (stack.length) {
      const node = stack.pop()!;
      compiler.forEachChild(node, (child) => {
        stack.push(child);
      });
      if (!compiler.isCallExpression(node)) continue;
      const result = resolve(node);
      if (!result) continue;
      const line = src.getLineAndCharacterOfPosition(result.at.getStart(src)).line;
      const edit = added.get(line);
      if (!edit) continue;
      const map = edit.hunk.resolvedCalls!;
      const effects = map.get(edit.index) ?? new Set<Effect>();
      effects.add(result.kind);
      map.set(edit.index, effects);
    }
  }
}

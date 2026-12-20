import type ts from 'typescript';
import type { ParsedDiffHunk } from './diff.js';

const ordinary = (line: string) =>
  /^[\t ]*(?:\/\/[\t ]+[\p{L}\p{N}].*)?$/u.test(line) &&
  !/(?:@|eslint|tslint|prettier|biome|istanbul|coverage|oxlint|deno-lint|\bc8\b|\bv8\b|sourceMappingURL|webpack|rollup)/i.test(
    line
  );

// Drop only whole lines in leading trivia between statements. Looking
// at the raw diff alone would treat text inside a template as a comment.
function significant(compiler: typeof ts, src: ts.SourceFile) {
  const lines = src.getLineStarts();
  const skipped = new Set<number>();
  const stack: ts.Node[] = [src];
  while (stack.length) {
    const node = stack.pop()!;
    compiler.forEachChild(node, (child) => {
      stack.push(child);
    });
    if (!compiler.isStatement(node) && node.kind !== compiler.SyntaxKind.EndOfFileToken) continue;
    const start = node.getStart(src);
    for (
      let i = src.getLineAndCharacterOfPosition(node.pos).line;
      i < lines.length && (lines[i + 1] ?? src.text.length) <= start;
      i++
    ) {
      if (lines[i] < node.pos) continue;
      const line = src.text.slice(lines[i], lines[i + 1]).replace(/\r?\n$/, '');
      if (ordinary(line)) skipped.add(i);
    }
  }
  return lines
    .map((start, i) => (skipped.has(i) ? '' : src.text.slice(start, lines[i + 1])))
    .join('');
}

export function commentsOnly(
  compiler: typeof ts,
  before: ts.SourceFile | undefined,
  after: ts.SourceFile,
  hunks: ParsedDiffHunk[]
) {
  if (before?.text === after.text || (!before && after.statements.length)) return false;
  if (
    !hunks.every(
      (h) => h.addedText.every(ordinary) && h.edits.every((edit) => edit.removed.every(ordinary))
    )
  )
    return false;
  const previous = before ? significant(compiler, before) : '';
  return previous === significant(compiler, after);
}

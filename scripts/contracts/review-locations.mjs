import { ok as assert, strictEqual as equal } from 'node:assert/strict';

// Commit previews carry only the header. The review response also carries
// a public hunk inventory, so verify that cross-reference when available.
export function checkLineEvidence({ findings, diffHunks }) {
  const key = (path, header) => JSON.stringify([path, header]);
  const hunks = diffHunks && new Map(diffHunks.map((h) => [key(h.filePath, h.header), h]));
  for (const f of findings) {
    if (f.lineEvidence === undefined) continue;
    const { lines, total, omitted } = f.lineEvidence;
    assert(
      !f.origin && f.filePath && f.hunkHeader && f.severity === 'warning',
      'Missing local finding location.'
    );
    const header = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(f.hunkHeader);
    assert(header, 'Invalid finding hunk.');
    const start = Number(header[1]),
      end = start + Number(header[2] ?? 1);
    assert(
      Number.isInteger(total) && total >= 2 && total <= end - start,
      'Invalid matched line count.'
    );
    equal(f.line, lines[0], 'Incorrect first matching line.');
    equal(lines.length, Math.min(50, total), 'Missing matching lines.');
    equal(omitted, total - lines.length, 'Incorrect omitted line count.');
    for (const [i, line] of lines.entries()) {
      assert(
        Number.isInteger(line) && line >= start && line < end && (!i || line > lines[i - 1]),
        'Invalid matching line position.'
      );
    }
    if (omitted)
      assert(lines.at(-1) - lines.at(-2) > omitted, 'Omitted lines must precede the final match.');
    if (hunks) {
      const h = hunks.get(key(f.filePath, f.hunkHeader));
      assert(
        h && h.startLine === start && h.endLine === end - 1 && total <= h.addedLines,
        'Inconsistent hunk reference.'
      );
    }
  }
}

// A declaration may be missing when branches disagree. Any that are
// present must be an ordered subset of this finding's displayed paths.
export function checkDeclarations({ kind, memberDeclarations }, keys) {
  assert(
    Array.isArray(memberDeclarations) && memberDeclarations.length > 0,
    'Expected field locations.'
  );
  let previous = -1;
  for (const { path, before, after, beforeType, afterType } of memberDeclarations) {
    const index = keys.indexOf(JSON.stringify(path));
    assert(
      index > previous && path.some((part) => part !== '[]'),
      'Unknown, repeated or unordered field.'
    );
    previous = index;
    assert(
      (before || after) && (!beforeType || before) && (!afterType || after),
      'Missing declaration.'
    );
    if (kind === 'lost-member')
      assert(before && !after, 'Removed property has no new declaration.');
    for (const location of [before, after, beforeType, afterType]) {
      if (location === undefined) continue;
      const { filePath, line, column } = location;
      assert(
        typeof filePath === 'string' &&
          filePath.length &&
          !/^(?:\/|[A-Za-z]:[\\/])/.test(filePath) &&
          !filePath.split('/').includes('..') &&
          Number.isSafeInteger(line) &&
          line >= 1 &&
          Number.isSafeInteger(column) &&
          column >= 1,
        'Invalid field location.'
      );
    }
  }
}

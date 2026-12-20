import { ok as assert, strictEqual as equal } from 'node:assert/strict';

// Individual JSON Schemas cannot establish ordering or completeness.
// Account for both inputs, including the unchanged gaps between hunks.
export function checkDocumentComparison(inputs, body, summary, strict, exit) {
  const lines = (side) => ({ side, cursor: 0, through: 0, line: 0, page: 0 });
  const old = lines(inputs.baseline),
    next = lines(inputs.revision);
  let additions = 0,
    removals = 0,
    blocks = 0,
    edits = 0;
  const normalized = (text) =>
    inputs.ignoreSpaceChange
      ? text
          .split(/[ \t]+/)
          .filter(Boolean)
          .join(' ')
      : text;
  function consume(state, evidence) {
    assert(++state.cursor <= state.through, 'More lines than declared.');
    if (state.side.pageCount) {
      assert(evidence.page >= Math.max(1, state.page) && evidence.page <= state.side.pageCount);
      assert(evidence.line > state.line);
      state.page = evidence.page;
      state.line = evidence.line;
    } else {
      equal(evidence.page, undefined);
      equal(evidence.line, state.cursor);
    }
  }
  function gap(state, start) {
    equal(state.through, state.cursor, 'Incomplete hunk.');
    const unchanged = start - 1 - state.cursor;
    assert(unchanged >= 0 && (!blocks || unchanged > 0), 'Unmerged or overlapping hunks.');
    state.cursor = start - 1;
    return unchanged;
  }
  for (const row of body) {
    if (row.type === 'hunk') {
      assert(!blocks || edits > 0, 'Empty change block.');
      equal(gap(old, row.before.start), gap(next, row.after.start), 'Skipped unequal ranges.');
      old.through = old.cursor + row.before.count;
      next.through = next.cursor + row.after.count;
      blocks++;
      edits = 0;
    } else if (row.type === 'context') {
      assert(inputs.context, 'Unrequested context.');
      consume(old, row.before);
      consume(next, row.after);
      equal(normalized(row.before.text), normalized(row.after.text), 'Context changed.');
    } else {
      edits++;
      if (row.type === 'added') {
        additions++;
        consume(next, row.after);
      } else {
        equal(row.type, 'removed');
        removals++;
        consume(old, row.before);
      }
    }
  }
  assert(!blocks || edits > 0, 'Final change block is empty.');
  equal(old.cursor, old.through);
  equal(next.cursor, next.through);
  const tail = old.side.lineCount - old.cursor;
  assert(tail >= 0);
  equal(tail, next.side.lineCount - next.cursor);
  equal(summary.added, additions);
  equal(summary.removed, removals);
  equal(summary.hunks, blocks);
  equal(summary.unchanged, old.side.lineCount - removals);
  equal(summary.unchanged, next.side.lineCount - additions);
  equal(summary.identical, blocks === 0);
  equal(summary.strictPassed, strict ? summary.identical : undefined);
  equal(exit, strict && !summary.identical ? 1 : 0);
}

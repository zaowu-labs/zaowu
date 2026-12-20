import { textDifference, type TextDifference } from '@zaowu-labs/core';
import type { ComparedLine } from './comparison-source.js';

type Range = { start: number; count: number };
export type DocumentChange =
  | { type: 'hunk'; before: Range; after: Range }
  | { type: 'removed'; before: ComparedLine }
  | { type: 'added'; after: ComparedLine; difference?: TextDifference }
  | { type: 'context'; before: ComparedLine; after: ComparedLine };

// Half-open intervals over source ordinals. Merge nearby runs before
// expanding context so a source line appears at most once in a report.
interface Window {
  left: number;
  right: number;
  leftEnd: number;
  rightEnd: number;
}

function* windows(matches: Int32Array, revisionLength: number, radius: number) {
  let left = 0,
    right = 0,
    window: Window | undefined;
  for (let i = 0; i <= matches.length; i++) {
    const j = i === matches.length ? revisionLength : matches[i];
    if (j < 0) continue;
    if (i > left || j > right) {
      if (window && left - window.leftEnd > radius) {
        yield window;
        window = undefined;
      }
      const leading = Math.min(left, right, radius);
      const trailing = Math.min(matches.length - i, revisionLength - j, radius);
      window = {
        left: window?.left ?? left - leading,
        right: window?.right ?? right - leading,
        leftEnd: i + trailing,
        rightEnd: j + trailing,
      };
    }
    left = i + 1;
    right = j + 1;
  }
  if (window) yield window;
}

type Lookup = (index: number) => ComparedLine;
export function comparisonHunks(
  matches: Int32Array,
  revisionLength: number,
  radius: number,
  before: Lookup,
  after: Lookup,
  ignoreSpaceChange = false
) {
  let unchanged = 0,
    hunks = 0;
  for (const position of matches) if (position >= 0) unchanged++;
  const ranges = windows(matches, revisionLength, radius);
  while (!ranges.next().done) hunks++;
  const summary = Object.freeze({
    identical: hunks === 0,
    hunks,
    unchanged,
    added: revisionLength - unchanged,
    removed: matches.length - unchanged,
  });
  function* changes(): Generator<DocumentChange, void, unknown> {
    for (const { left, right, leftEnd, rightEnd } of windows(matches, revisionLength, radius)) {
      yield {
        type: 'hunk',
        before: { start: left + 1, count: leftEnd - left },
        after: { start: right + 1, count: rightEnd - right },
      };
      let first = left,
        cursor = right;
      // A match (or the window end) closes one run of edits. Only a
      // single removal followed by a single addition has a clear pairing.
      for (let i = left; i <= leftEnd; i++) {
        const match = i === leftEnd ? rightEnd : matches[i];
        if (match < 0) continue;
        const paired = i - first === 1 && match - cursor === 1;
        let prior: string | undefined;
        while (first < i) {
          const removed = before(first++);
          prior = removed.text;
          yield { type: 'removed', before: removed };
        }
        while (cursor < match) {
          const next = after(cursor++);
          const difference =
            paired && prior !== undefined && (prior.length > 160 || next.text.length > 160)
              ? textDifference(prior, next.text, ignoreSpaceChange)
              : undefined;
          yield { type: 'added', after: next, ...(difference ? { difference } : {}) };
        }
        if (i < leftEnd) yield { type: 'context', before: before(first++), after: after(cursor++) };
      }
    }
  }
  return { summary, changes };
}

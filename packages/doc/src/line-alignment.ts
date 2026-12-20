import { ZaoWuError } from '@zaowu-labs/core';
import { matchRepeatedLines } from './repeated-lines.js';

// Each slot is a zero-based revision line, or -1 for a removed baseline
// line. A longest common subsequence gives a shortest insert/delete script.
const pairLimit = 1_000_000;
const editLimit = 2048;
const stepLimit = 32_000_000;

function tooComplex(): never {
  throw new ZaoWuError({
    code: 'DOCUMENT_INPUT_TOO_LARGE',
    message: 'Cannot align these repeated lines within the comparison limit.',
    why: 'The two texts have too many competing matches and differences for an exact comparison.',
    fix: 'Split both documents at the same headings and compare the corresponding sections.',
  });
}

// Hunt–Szymanski. Process the revision positions in descending order so
// that one baseline line can extend a subsequence only once.
function sparse(matches: Int32Array, left: number[], candidates: number[][], pairs: number) {
  const tails = new Int32Array(left.length);
  const source = new Int32Array(pairs),
    target = new Int32Array(pairs),
    prior = new Int32Array(pairs);
  let length = 0,
    used = 0;
  for (let i = 0; i < left.length; i++) {
    const positions = candidates[i];
    for (let j = positions.length - 1; j >= 0; j--) {
      const to = positions[j];
      let low = 0,
        high = length;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (target[tails[mid]] < to) low = mid + 1;
        else high = mid;
      }
      if (low < length && target[tails[low]] === to) continue;
      source[used] = left[i];
      target[used] = to;
      prior[used] = low === 0 ? -1 : tails[low - 1];
      tails[low] = used++;
      if (low === length) length++;
    }
  }
  for (let p = tails[length - 1]; p >= 0; p = prior[p]) matches[source[p]] = target[p];
}

// Myers frontier. Row d stores the furthest baseline position after d
// edits, indexed by deletion count. Keep only d+1 reachable diagonals.
// The same tie break must be used when walking the shortest path back.
function insertion(last: Int32Array, deletions: number) {
  return deletions === 0 || (deletions < last.length && last[deletions] > last[deletions - 1]);
}
function restore(
  matches: Int32Array,
  left: number[],
  right: number[],
  rows: Int32Array[],
  p: number
) {
  let x = left.length,
    y = right.length;
  for (let d = rows.length; d >= 0; d--) {
    const insert = d > 0 && insertion(rows[d - 1], p);
    const start = d === 0 ? 0 : insert ? rows[d - 1][p] : rows[d - 1][p - 1] + 1;
    while (x > start) matches[left[--x]] = right[--y];
    if (!d) break;
    if (insert) y--;
    else {
      x--;
      p--;
    }
  }
}

function frontier(matches: Int32Array, left: number[], right: number[], a: string[], b: string[]) {
  // A long insertion into repeated text is often a simple subsequence.
  // Accept that path directly even when the number of edits is large.
  const shorter = left.length <= right.length;
  const sub = shorter ? left : right,
    full = shorter ? right : left;
  const one = shorter ? a : b,
    two = shorter ? b : a;
  const path = new Int32Array(sub.length);
  let cursor = 0;
  for (const position of full) {
    if (one[sub[cursor]] !== two[position]) continue;
    path[cursor++] = position;
    if (cursor === sub.length) {
      for (let i = 0; i < sub.length; i++)
        matches[shorter ? sub[i] : path[i]] = shorter ? path[i] : sub[i];
      return true;
    }
  }
  if (Math.abs(left.length - right.length) > editLimit) return false;
  const rows: Int32Array[] = [];
  let steps = 0;
  for (let d = 0; d <= editLimit; d++) {
    const next = new Int32Array(d + 1),
      last = rows[d - 1];
    for (let p = 0; p <= d; p++) {
      let x = d === 0 ? 0 : insertion(last, p) ? last[p] : last[p - 1] + 1;
      let y = x + d - 2 * p;
      while (x < left.length && y < right.length && a[left[x]] === b[right[y]]) {
        if (++steps > stepLimit) return false;
        x++;
        y++;
      }
      next[p] = x;
      if (x === left.length && y === right.length) {
        restore(matches, left, right, rows, p);
        return true;
      }
    }
    rows.push(next);
  }
  return false;
}

export function alignLines(a: string[], b: string[]) {
  const matches = new Int32Array(a.length).fill(-1);
  let start = 0,
    end = a.length,
    limit = b.length;
  while (start < end && start < limit && a[start] === b[start]) {
    matches[start] = start;
    start++;
  }
  while (start < end && start < limit && a[end - 1] === b[limit - 1]) {
    matches[--end] = --limit;
  }
  if (start === end || start === limit) return matches;

  // Drop lines which have no partner before measuring alignment cost.
  const groups = new Map<string, number[]>();
  for (let j = start; j < limit; j++) {
    const list = groups.get(b[j]);
    if (list) list.push(j);
    else groups.set(b[j], [j]);
  }
  const left: number[] = [],
    candidates: number[][] = [];
  let pairs = 0;
  for (let i = start; i < end; i++) {
    const positions = groups.get(a[i]);
    if (!positions) continue;
    candidates.push(positions);
    left.push(i);
    pairs += positions.length;
  }
  if (!pairs) return matches;
  if (pairs <= pairLimit) sparse(matches, left, candidates, pairs);
  else {
    const shared = new Set(candidates);
    const right: number[] = [];
    for (let j = start; j < limit; j++) if (shared.has(groups.get(b[j])!)) right.push(j);
    if (!frontier(matches, left, right, a, b) && !matchRepeatedLines(matches, left, right, a, b))
      tooComplex();
  }
  return matches;
}

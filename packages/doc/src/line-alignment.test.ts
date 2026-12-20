import { it, expect } from 'vitest';
import { strict as assert } from 'node:assert';
import { alignLines } from './line-alignment.js';
import { comparisonHunks } from './comparison-hunks.js';

// Independent quadratic reference. Production cannot allocate the full
// matrix for two reports, even if the reports differ on a single line.
function common(a: string[], b: string[]) {
  const length = new Uint32Array(b.length + 1);
  for (const text of a) {
    let diagonal = 0;
    for (let j = 1; j <= b.length; j++) {
      const old = length[j];
      length[j] = text === b[j - 1] ? diagonal + 1 : Math.max(length[j], length[j - 1]);
      diagonal = old;
    }
  }
  return length[b.length];
}

function verify(a: string[], b: string[], radii = [0, 1, 3]) {
  const matches = alignLines(a, b);
  const expected = common(a, b);
  const lookup = (rows: string[]) => (i: number) => ({ line: i + 1, text: rows[i] });
  for (const r of radii) {
    const { summary, changes } = comparisonHunks(matches, b.length, r, lookup(a), lookup(b));
    assert.equal(summary.unchanged, expected);
    assert.equal(summary.identical, JSON.stringify(a) === JSON.stringify(b));
    let left = 0,
      right = 0,
      blocks = 0,
      plus = 0,
      minus = 0;
    let endA = 0,
      endB = 0;
    const output: string[] = [];
    for (const row of changes()) {
      if (row.type === 'hunk') {
        assert.equal(left, endA);
        assert.equal(right, endB);
        const gap = row.before.start - 1 - left;
        assert(gap >= 0 && (!blocks || gap > 0));
        assert.equal(row.after.start - 1 - right, gap);
        output.push(...a.slice(left, left + gap));
        left += gap;
        right += gap;
        endA = left + row.before.count;
        endB = right + row.after.count;
        blocks++;
        continue;
      }
      if (row.type !== 'added') {
        assert.equal(row.before.line, left + 1);
        assert.equal(row.before.text, a[left++]);
      }
      if (row.type !== 'removed') {
        assert.equal(row.after.line, right + 1);
        assert.equal(row.after.text, b[right++]);
        output.push(row.after.text);
      }
      if (row.type === 'context') {
        assert(r > 0);
        assert.equal(row.before.text, row.after.text);
      } else if (row.type === 'added') plus++;
      else minus++;
    }
    assert.equal(left, endA);
    assert.equal(right, endB);
    assert.equal(plus, b.length - expected);
    assert.equal(minus, a.length - expected);
    assert.equal(blocks, summary.hunks);
    assert.deepEqual([...output, ...a.slice(left)], b);
  }
}

it('produces minimal reconstructible edits and exact ranges for every pair of short runs', () => {
  const samples = Array.from({ length: 127 }, (_, i) => (i + 1).toString(2).slice(1).split(''));
  for (const a of samples) for (const b of samples) verify(a, b);
});

it('matches a rolling LCS reference on dense, shifted and sparsely interleaved repeated lines', () => {
  const repeated = Array.from({ length: 2200 }, (_, i) => String(i % 3));
  const offset = ['1', ...repeated.slice(0, -1), '2'];
  verify(repeated, offset);
  verify(offset, repeated);
  verify(
    ['start', ...repeated, 'finish'],
    [...repeated.slice(1), 'x', ...repeated.slice(1100), 'y']
  );
  let seed = 2718;
  const sample = () =>
    Array.from({ length: 1640 }, () => String((seed = Math.imul(seed, 16807) >>> 0) >>> 31));
  for (let i = 0; i < 4; i++) verify(sample(), sample());
});

it('accepts long subsequences in both directions and rejects excessive ambiguous edits', () => {
  const a = Array<string>(1300).fill('a'),
    b = Array<string>(1300).fill('b');
  const short = [...a, ...b],
    long = [...b, ...short, ...a];
  verify(short, long, [0]);
  verify(long, short, [2]);
  verify(short, [...b, ...a]);
  verify([...a, ...b, ...b], [...b, ...a]);
  verify([...b, ...a], [...a, ...b, ...b]);
  const longA = Array<string>(20000).fill('a'),
    longB = Array<string>(20000).fill('b');
  expect(() => alignLines([...longA, ...longB], [...longB, ...longA])).toThrow(/comparison limit/);
});

it('agrees with dynamic programming across random splits in the fallback path', async () => {
  const { matchRepeatedLines } = await import('./repeated-lines.js');
  let seed = 713;
  function rows(n: number) {
    return Array.from({ length: n }, () => String((seed = Math.imul(16807, seed) >>> 0) >>> 30));
  }
  for (const [x, y] of [
    [512, 679],
    [645, 715],
    [1311, 770],
    [6, 19],
    [2013, 1025],
  ]) {
    const a = rows(x),
      b = rows(y),
      out = new Int32Array(x).fill(-1);
    expect(
      matchRepeatedLines(
        out,
        a.map((_, i) => i),
        b.map((_, i) => i),
        a,
        b
      )
    ).toBe(true);
    let prior = -1;
    for (const [index, position] of out.entries())
      if (position >= 0) {
        assert(position > prior && a[index] === b[position]);
        prior = position;
      }
    expect(out.filter((n) => n >= 0).length).toBe(common(a, b));
  }
});

it('pairs only isolated replacement runs, independent of context and replay', () => {
  const prefix = '📝'.repeat(84);
  const a = ['keep', prefix + 'old', 'mid', prefix + 'a', prefix + 'b', 'end', ''];
  const b = ['keep', prefix + 'new', 'mid', prefix + 'c', prefix + 'd', 'end', prefix];
  const lookup = (rows: string[]) => (i: number) => ({ line: i + 1, text: rows[i] });
  for (const radius of [0, 1, 5]) {
    const { changes } = comparisonHunks(alignLines(a, b), b.length, radius, lookup(a), lookup(b));
    const first = changes();
    for (const row of first) if (row.type === 'removed') row.before.text = 'modified by consumer';
    const highlights = [...changes()].filter((row) => row.type === 'added' && row.difference);
    expect(highlights).toMatchObject([
      {
        after: { line: 2 },
        difference: {
          before: { start: 85, count: 3, text: 'old' },
          after: { start: 85, count: 3, text: 'new' },
        },
      },
      {
        after: { line: 7 },
        difference: {
          before: { start: 1, count: 0, text: '' },
          after: { start: 1, count: 84, text: '📝'.repeat(64) },
        },
      },
    ]);
  }
});

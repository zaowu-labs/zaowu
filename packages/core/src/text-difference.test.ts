import { expect, it } from 'vitest';
import { textDifference } from './index.js';

it('keeps offsets in the original source while folding ASCII blanks', () => {
  expect(textDifference(' \tΔ 🔎a   b\txy \tc', 'Δ  🔎a b zz  c  ', true)).toEqual({
    before: { start: 12, count: 2, text: 'xy' },
    after: { start: 9, count: 2, text: 'zz' },
  });
  expect(textDifference(' \ta \t  b\t', 'a b', true)).toBeUndefined();
  expect(textDifference(' ', '\t\t', true)).toBeUndefined();
  expect(textDifference('x y', 'x\u00a0y', true)?.after.text).toBe('\u00a0');
});

it('counts supplementary code points and preserves a complete preview', () => {
  const left = '💧'.repeat(500),
    right = '💡'.repeat(90);
  expect(textDifference('🚩' + left + '尾', '🚩' + right + '尾')).toEqual({
    before: { start: 2, count: 500, text: '💧'.repeat(64) },
    after: { start: 2, count: 90, text: '💡'.repeat(64) },
  });
  expect(textDifference('💡', '\u{104a1}')?.before.text).toBe('💡');
  expect(textDifference('a🂡b', 'a💡b')?.after.text).toBe('💡');
});

it('reports insertions, removals and an unchanged interior without crossing the prefix', () => {
  expect(textDifference('aaa', 'aaaa')).toEqual({
    before: { start: 4, count: 0, text: '' },
    after: { start: 4, count: 1, text: 'a' },
  });
  expect(textDifference('xy', 'y')?.after).toEqual({ start: 1, count: 0, text: '' });
  expect(textDifference('x123y', 'x245y')?.before.text).toBe('123');
  expect(textDifference('a', 'a')).toBeUndefined();
});

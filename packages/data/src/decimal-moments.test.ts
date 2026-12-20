import { it, expect } from 'vitest';
import { moments, decimalMean, divide } from './decimal-moments.js';
import { analyzeDocumentTable } from './index.js';

const analyze = (values: string[]) =>
  analyzeDocumentTable(
    { filePath: 'ordered.md', headers: ['x'], rows: values.map((v) => [v]) },
    { number: 1, format: 'markdown' },
    { metric: 'x', sequence: true }
  );
it('computes decimal moments independent of scale changes and input order', () => {
  for (const factor of [1, 1e5, 1e7]) {
    const values = [factor + 0.2, factor + 0.1, factor + 0.3];
    for (const a of [values, [...values].reverse()]) {
      const m = moments(a, true);
      expect(m).toMatchObject({
        average: factor + 0.2,
        sampleStandardDeviation: 0.1,
        serial: -0.5,
      });
      expect(decimalMean(a)).toBe(m.average);
    }
  }
  expect(moments([2, -1.1, 3.002, -4.001], true).average).toBe(-0.02475);
});
it('does not overflow or underflow the variance before taking its root', () => {
  for (const x of [1e250, 1e-250, Number.MIN_VALUE]) {
    const s = moments([x, -x, 0], true);
    expect(s).toEqual({ average: 0, sampleStandardDeviation: x, serial: -0.5 });
  }
  const n = Number.MAX_VALUE;
  expect(moments([n, -n])).toMatchObject({ sampleStandardDeviation: null, average: 0 });
  expect(moments([n, -n, 1])).toMatchObject({ average: 1 / 3 });
  expect(moments([n, n])).toMatchObject({ average: n, sampleStandardDeviation: 0 });
});
it('uses parsed order, not sorted order or pairs across gaps', () => {
  expect(analyze(['3', '1', '2']).sequence).toEqual({
    metric: 'x',
    observations: 3,
    adjacentPairs: 2,
    lag1: -0.5,
  });
  expect(analyze(['1', '2', '3']).sequence?.lag1).toBe(0);
  expect(analyze(['1', '2', '', '4', '5', 'x', '7']).sequence).toMatchObject({
    observations: 5,
    adjacentPairs: 2,
    lag1: null,
    reason: 'gaps',
  });
  expect(analyze(['5', '5', '5']).sequence).toMatchObject({ lag1: null, reason: 'constant' });
  expect(analyze(['7', '8']).sequence).toMatchObject({ lag1: null, reason: 'insufficient' });
  expect(analyze(['7']).distributions[0].sampleStandardDeviation).toBeNull();
});

it('uses even significands at normal, subnormal and overflow midpoints', () => {
  const half = 2n ** 1075n;
  expect(divide(1n, half)).toBe(0);
  expect(divide(-1n, half)).toBe(-0);
  expect(divide(1n, half - 1n)).toBe(Number.MIN_VALUE);
  expect(divide(3n, half)).toBe(2 * Number.MIN_VALUE);
  expect(divide(5n, half)).toBe(2 * Number.MIN_VALUE);
  expect(divide((1n << 53n) - 1n, half)).toBe(2 ** -1022);
  const overflow = (1n << 1024n) - (1n << 970n);
  expect(divide(overflow - 1n, 1n)).toBe(Number.MAX_VALUE);
  expect(divide(overflow, 1n)).toBe(Infinity);
  expect(divide(-overflow, 1n)).toBe(-Infinity);
});

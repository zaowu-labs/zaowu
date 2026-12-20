import { it, expect } from 'vitest';
import { pearson, correlations, distribution } from './statistics.js';
import { analyzeSelections, quality } from './analysis.js';
import type { DataTable } from './index.js';

it('keeps extreme quantiles finite and reports outliers by unsorted record', () => {
  const n = Number.MAX_VALUE;
  const d = distribution('x', [n, 1, 1, 1, 1, 1, -n], [1, 2, 3, 4, 5, 6, 7], []);
  expect(d).toMatchObject({ outlierRecords: [1, 7], outlierCount: 2, q1: 1, q3: 1, median: 1 });
  expect(distribution('x', [-n, n], [1, 2], [])).toMatchObject({
    q1: -n / 2,
    median: 0,
    q3: n / 2,
    outlierCount: 0,
  });
});
it('keeps correlation stable at large, tiny and offset scales', () => {
  for (const scale of [1e307, 1e-307, Number.MIN_VALUE]) {
    expect(pearson([scale, 2 * scale, 3 * scale], [3, 2, 1]).coefficient).toBeCloseTo(-1, 13);
  }
  expect(pearson([1e15, 1e15 + 1, 1e15 + 2], [0, 1, 2]).coefficient).toBeCloseTo(1, 13);
  expect(pearson([1, 1, 1], [2, 1, 3])).toEqual({ coefficient: null, reason: 'constant' });
});
it('counts ragged trailing blanks consistently and caps record examples', () => {
  const rows = [['a'], ...Array.from({ length: 15 }, () => ['a', ''])];
  expect(quality({ rows } as DataTable, { b: 16 })).toMatchObject({
    duplicateCount: 15,
    duplicateRecords: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  });
});
it('rejects excess groups rather than reporting a partial ranking', () => {
  const rows = Array.from({ length: 201 }, (_, i) => [String(i), '1']);
  expect(() =>
    analyzeSelections(
      { headers: ['key', 'n'], rows } as DataTable,
      { groupBy: 'key', metric: 'n' },
      { records: rows.map((_, i) => i + 1), numbers: rows.map(() => 1) }
    )
  ).toThrow('Cannot analyze');
});

it('uses accepted decimal quantities for centered products and exact inclusive fences', () => {
  const offset = [
    1_000_000_000_000.001, 1_000_000_000_000.002, 1_000_000_000_000.003, 1_000_000_000_000.004,
  ];
  expect(correlations(offset, [4, 3, 2, 1])).toEqual({ coefficient: -1, rankCoefficient: -1 });
  const nearZero = pearson([1e250, -1e250, 1, -1], [1, 1, 1, -3]);
  expect(nearZero.coefficient! * 1e250).toBeCloseTo(Math.sqrt(2 / 3), 14);
  for (const sign of [-1, 1]) {
    const data = [0.4, 0.4, 0.4, 0.5, 0.6, 0.6, 0.6, 0.6, 0.9].map((v) => sign * v);
    const records = data.map((_, i) => i + 1);
    expect(distribution('x', data, records, []).outlierCount).toBe(0);
    data[8] = sign * 0.9000000000000001;
    expect(distribution('x', data, records, []).outlierRecords).toEqual([9]);
  }
});
it('computes midranks on complete pairs including ties and reports undefined results together', () => {
  expect(correlations([1, 2, 2, 4], [1, 2, 3, 4]).rankCoefficient).toBeCloseTo(Math.sqrt(0.9), 14);
  const curved = correlations([1, 2, 4, 8], [10, 20, 30, 40]);
  expect(curved.rankCoefficient).toBe(1);
  expect(curved.coefficient).toBeLessThan(0.97);
  expect(correlations([1, 1, 1], [2, 1, 3])).toEqual({
    coefficient: null,
    rankCoefficient: null,
    reason: 'constant',
  });
  expect(correlations([1, 2], [2, 3])).toEqual({
    coefficient: null,
    rankCoefficient: null,
    reason: 'insufficient',
  });
});

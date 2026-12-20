import { expect, it } from 'vitest';
import { analyzeDocumentTable } from './index.js';

const start = '2025-02-01',
  end = '2025-03-20';
const analyze = (rows: string[][]) =>
  analyzeDocumentTable(
    { filePath: 'samples.md', headers: ['team', 'date', 'points'], rows },
    { format: 'markdown', number: 1, line: 4 },
    { metric: 'points', groupBy: 'team', trend: 'date', trace: true }
  );
const repeated = (n: number, key: string, date: string, value: string) =>
  Array.from({ length: n }, () => [key, date, value]);
const fixture = [
  ...repeated(5, 'Fast', start, '80'),
  ['Slow', start, '10'],
  ['Fast', end, '90'],
  ...repeated(5, 'Slow', end, '20'),
];
it('detects a reversal at the same endpoints regardless of row order or intermediate days', () => {
  const result = analyze(
    [...fixture].reverse().concat([
      ['Other', '2025-02-10', '0'],
      ['Other', 'invalid', '100'],
      ['Other', end, 'bad'],
    ])
  );
  const t = result.trend!;
  expect(t.direction).toBe('down');
  expect(t.byGroup).toMatchObject({
    column: 'team',
    firstDay: start,
    lastDay: end,
    reversal: true,
    mixChanged: true,
    comparison: 'complete',
  });
  expect(t.byGroup!.fixedMixLastAverage).toBeCloseTo(470 / 6, 10);
  expect(t.byGroup!.groups).toEqual([
    {
      key: 'Slow',
      difference: 10,
      first: { count: 1, average: 10 },
      last: { count: 5, average: 20 },
      direction: 'up',
    },
    {
      key: 'Fast',
      difference: 10,
      first: { count: 5, average: 80 },
      last: { count: 1, average: 90 },
      direction: 'up',
    },
  ]);
  expect(t.excluded).toBe(2);
  expect(result.trace?.items.some((i) => i.reason === 'invalidKey' && i.record === 14)).toBe(true);
});
it('handles the opposite reversal and rejects flat or mixed directions', () => {
  const inverse = analyze(fixture.map(([k, d, x]) => [k, d, String(-Number(x))]));
  expect(inverse.trend?.byGroup).toMatchObject({ reversal: true });
  const tied = analyze([...fixture.slice(0, 6), ['Fast', end, '80'], ...fixture.slice(7)]);
  expect(tied.trend?.byGroup?.reversal).toBe(false);
  const mix = analyze([
    ['__proto__', start, '10'],
    ['constructor', start, '10'],
    ['__proto__', end, '9'],
    ['constructor', end, '11'],
  ]);
  expect(mix.trend?.byGroup).toMatchObject({
    reversal: false,
    mixChanged: false,
    fixedMixLastAverage: 10,
  });
});
it('never fills missing keys, missing days or disappearing groups', () => {
  expect(analyze(fixture.slice(0, 6)).trend?.byGroup).toBeUndefined();
  const incomplete = analyze([...fixture, ['', end, '0'], ['', start, '10']]);
  expect(incomplete.trend?.byGroup).toMatchObject({
    missingLabels: { first: 1, last: 1 },
    comparison: 'missingLabels',
    reversal: null,
    mixChanged: null,
    fixedMixLastAverage: null,
  });
  const diff = analyze([
    ['a', start, '5'],
    ['b', end, '8'],
  ]);
  expect(diff.trend?.byGroup).toMatchObject({
    comparison: 'changedGroups',
    fixedMixLastAverage: null,
    reversal: null,
    groups: [
      { key: 'a', last: null, direction: 'insufficient' },
      { key: 'b', first: null, direction: 'insufficient' },
    ],
  });
});
it('holds the first mix fixed without overflowing group totals', () => {
  const value = '1e308';
  const result = analyze([
    ['a', start, '1'],
    ['a', start, '1'],
    ['b', start, '1'],
    ['a', end, value],
    ['b', end, value],
  ]);
  expect(result.trend?.byGroup?.fixedMixLastAverage).toBe(1e308);
});

it('keeps changes below one representable step and sorts calendar dates before comparison', () => {
  const n = 9007199254740990;
  const t = analyze([
    ['g', end, String(n + 1)],
    ['g', start, String(n)],
    ['g', end, String(n)],
    ['g', start, String(n)],
  ]).trend!;
  expect(t.points[0].average).toEqual(t.points[1].average);
  expect(t.direction).toBe('up');
  expect(t.change).toEqual({
    difference: 0.5,
    relativePercent: 50 / n,
    elapsedDays: 47,
    missingDays: 46,
    highestDay: end,
    lowestDay: start,
  });
  expect(t.byGroup!.groups[0]).toMatchObject({ direction: 'up', difference: 0.5 });
  expect(t.byGroup!.effects).toEqual({ withinGroups: 0.5, mix: 0 });
});

it('measures both components before rounding and accounts for missing endpoint labels', () => {
  const t = analyze(fixture).trend!;
  expect(t.change?.difference).toBeCloseTo(-110 / 3, 12);
  expect(t.byGroup!.effects?.withinGroups).toBe(10);
  expect(t.byGroup!.effects?.mix).toBeCloseTo(-140 / 3, 12);
  const incomplete = analyze([...fixture, ['', end, '80']]).trend!;
  expect(incomplete.byGroup!.effects).toBeUndefined();
  expect(incomplete.change).toBeDefined();
  expect(analyze([fixture[0]]).trend!.change).toBeUndefined();
});

it('preserves cancellation between large signed group means with changed weights', () => {
  const n = 9007199254740990;
  const t = analyze([
    ['a', start, String(n)],
    ['b', start, String(-n)],
    ['a', end, String(n)],
    ['a', end, String(n + 1)],
    ['b', end, String(-n)],
  ]).trend!;
  expect(t.byGroup!.fixedMixLastAverage).toBe(0.25);
  expect(t.byGroup!.effects!.withinGroups).toBe(0.25);
  expect(t.change).toMatchObject({ relativePercent: null, percentUnavailable: 'zeroBaseline' });
});

it('does not invent percentages for nonpositive starts or finite values for numeric overflow', () => {
  const change = (a: string, b: string) =>
    analyze([
      ['x', start, a],
      ['x', end, b],
    ]).trend!;
  expect(change('-2', '-3').change).toMatchObject({
    difference: -1,
    relativePercent: null,
    percentUnavailable: 'negativeBaseline',
  });
  expect(change('1e308', '-1e308').change).toMatchObject({
    difference: null,
    relativePercent: -200,
  });
  expect(change('1e-300', '1e308').change).toMatchObject({
    relativePercent: null,
    percentUnavailable: 'outOfRange',
  });
  const sub = analyze([
    ['a', start, '0'],
    ['a', end, '0'],
    ['a', end, '0'],
    ['a', end, '5e-324'],
  ]).trend!;
  expect(sub.direction).toBe('up');
  expect(sub.change!.difference).toBeNull();
});

it('uses the earliest exact extremum and distinguishes absent calendar days from zeroes', () => {
  const t = analyze([
    ['x', '2024-03-01', '4'],
    ['x', '2024-02-29', '4'],
    ['x', '2024-02-27', '2'],
  ]).trend!;
  expect(t.change).toEqual({
    difference: 2,
    relativePercent: 100,
    highestDay: '2024-02-29',
    lowestDay: '2024-02-27',
    elapsedDays: 3,
    missingDays: 1,
  });
});

it('rounds endpoint means on either side of a binary midpoint using the entire remainder', () => {
  const mean = (sign: number, adjustment: string) => {
    const value = String(6004799503160662 * sign);
    const rows = [value, value, value, adjustment].map((v) => ['g', start, v]);
    return analyze([...rows, ['g', end, '0']]).trend!.points[0].average;
  };
  // The first three readings alone contribute exactly 2^52 + 1/2 to the mean.
  expect(mean(1, '0')).toBe(2 ** 52);
  expect(mean(1, '-1e-40')).toBe(2 ** 52);
  expect(mean(1, '1e-40')).toBe(2 ** 52 + 1);
  expect(mean(-1, '-1e-40')).toBe(-(2 ** 52 + 1));
});

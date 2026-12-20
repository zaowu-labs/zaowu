import { Readable } from 'node:stream';
import { it, expect } from 'vitest';
import { analyzeDocumentTable, analyzePipedData, type AnalysisOptions } from './index.js';

const options = { metric: 'score', weight: 'n' };
const compare = { ...options, groupBy: 'bench', trend: 'day' };
function analyze(input: string, settings: AnalysisOptions = options) {
  return analyzePipedData(Readable.from([input]), 'csv', settings);
}
const batches = [
  'bench,day,score,n',
  'A,2025-02-01,80,5',
  'B,2025-02-01,10,1',
  'A,2025-02-02,90,1',
  'B,2025-02-02,20,5',
].join('\n');

it('compares the same eligible rows and decomposes changes using the actual sample shares', async () => {
  const r = await analyze(batches, compare);
  expect(r.weighted).toMatchObject({
    column: 'n',
    metric: 'score',
    count: 4,
    average: 50,
    weightSum: 12,
    rowAverage: 50,
    excluded: 0,
  });
  expect(r.grouping).toMatchObject({
    weight: 'n',
    groups: [
      { key: 'A', count: 2, average: 490 / 6, rowAverage: 85, weightSum: 6 },
      { key: 'B', count: 2, average: 110 / 6, rowAverage: 15, weightSum: 6 },
    ],
  });
  expect(r.trend).toMatchObject({
    weight: 'n',
    direction: 'down',
    rowDirection: 'up',
    points: [
      { average: 410 / 6, rowAverage: 45, weightSum: 6 },
      { average: 190 / 6, rowAverage: 55, weightSum: 6 },
    ],
    byGroup: {
      mixChanged: true,
      reversal: true,
      fixedMixLastAverage: 470 / 6,
      effects: { withinGroups: 10, mix: -140 / 3 },
    },
  });
  const ordinary = await analyze(batches, { ...compare, weight: undefined });
  expect(ordinary.trend?.direction).toBe('up');
  expect(ordinary.numericColumns).toEqual(r.numericColumns);
  expect(ordinary.distributions).toEqual(r.distributions);
  expect(JSON.stringify(ordinary)).not.toMatch(/weight|rowAverage|rowDirection/i);
});

it('accounts once for metric, weight and key failures in that order after filtering', async () => {
  const r = await analyze(
    [
      'phase,score,n,bench,day',
      'X,90,100,a,2024-02-01',
      'Y,,0,,',
      'Y,bad,-1,,',
      'Y,0,,,',
      'Y,0,secret,,',
      'Y,0,1e-400,,',
      'Y,0,-0,,',
      'Y,0,-1,,',
      'Y,10,.75,a,2025-02-01',
      'Y,30,.25,,bad',
    ].join('\n'),
    { ...compare, where: [{ column: 'phase', value: 'Y' }], trace: true }
  );
  expect(r.weighted).toMatchObject({
    average: 15,
    rowAverage: 20,
    count: 2,
    weightSum: 1,
    excluded: 7,
    excludedRecords: [2, 3, 4, 5, 6, 7, 8],
    exclusions: {
      missingMetric: 1,
      invalidMetric: 1,
      missingWeight: 1,
      invalidWeight: 1,
      negativeWeight: 1,
      zeroWeight: 1,
      precisionWeight: 1,
    },
  });
  expect(r.trend).toMatchObject({
    direction: 'insufficient',
    rowDirection: 'insufficient',
    excluded: 8,
    exclusions: {
      invalidKey: 1,
      missingKey: 0,
      missingMetric: 1,
      invalidMetric: 1,
      excludedWeight: 5,
    },
  });
  expect(r.grouping).toMatchObject({
    groups: [{ average: 10, count: 1 }],
    exclusions: { missingKey: 1, excludedWeight: 5 },
  });
  expect(r.trace?.items.map((i) => [i.record, i.reason])).toEqual([
    [2, 'missing'],
    [3, 'invalidNumber'],
    [4, 'missingWeight'],
    [5, 'invalidWeight'],
    [6, 'precisionWeight'],
    [7, 'zeroWeight'],
    [8, 'negativeWeight'],
    [10, 'outlier'],
    [10, 'missingKey'],
    [10, 'invalidKey'],
  ]);
  expect(JSON.stringify(r)).not.toContain('secret');
});

it('sums decimal products before division even outside the binary64 range', async () => {
  for (const weight of ['1e308', '1e-300']) {
    const result = await analyze(
      'score,n\n1e300,' + weight + '\n1e-250,' + weight + '\n-1e300,' + weight
    );
    // Round the exact decimal ratio once. Dividing a rounded binary64 input differs by one ULP.
    expect(result.weighted).toMatchObject({
      average: 3.3333333333333333e-251,
      weightSum: weight === '1e308' ? null : 3e-300,
    });
  }
  expect((await analyze('score,n\n1e-240,1e-250\n3e-240,3e-250')).weighted?.average).toBe(2.5e-240);
  await expect(analyze('score,n\n0,1e308\n1,1e-300')).rejects.toMatchObject({
    code: 'OPTION_VALUE_INVALID',
    why: expect.stringContaining('nonzero'),
  });
});

it('uses decimal ratios for both changed and constant shares', async () => {
  const input = (last: string) =>
    [
      'bench,day,score,n',
      'A,2024-02-01,1,.1',
      'A,2024-02-01,1,.2',
      'B,2024-02-01,2,.3',
      'A,2024-02-02,1,3',
      'B,2024-02-02,2,' + last,
    ].join('\n');
  expect((await analyze(input('3'), compare)).trend?.byGroup).toMatchObject({
    mixChanged: false,
    effects: { withinGroups: 0, mix: 0 },
  });
  const r = await analyze(input('3.0000000000000004'), compare);
  expect(r.trend?.byGroup?.mixChanged).toBe(true);
  expect(r.trend?.direction).toBe('up');
  expect(r.trend?.points.map((i) => i.average)).toEqual([1.5, 1.5]);
  expect(r.trend?.change?.difference).toBeGreaterThan(0);
});

it('preserves independent group and daily populations without inventing missing labels', async () => {
  const r = await analyze(batches + '\n,2025-02-02,5,10\n,2025-02-01,100,0', compare);
  expect(r.trend?.byGroup).toMatchObject({
    comparison: 'missingLabels',
    missingLabels: { first: 0, last: 1 },
    reversal: null,
    fixedMixLastAverage: null,
  });
  expect(r.trend?.points[1]).toMatchObject({ weightSum: 16, count: 3, average: 15 });
  expect(r.grouping?.excluded).toBe(2);
  expect((await analyze(batches.replace('20,5', '20,0'), compare)).trend?.byGroup?.comparison).toBe(
    'changedGroups'
  );
});

it('keeps document coordinates across multi-row headers, pages, and selection', () => {
  const r = analyzeDocumentTable(
    {
      filePath: 'runs.pdf',
      headers: ['score', 'n', 'phase'],
      rows: [
        ['2', '4', 'old'],
        ['4', '10', 'new'],
        ['3', '-2', 'new'],
        ['6', '2', 'new'],
      ],
    },
    {
      format: 'pdf',
      page: 8,
      number: 3,
      headerRows: 2,
      segments: [
        { page: 8, number: 3, firstRecord: 1, rowCount: 2 },
        { page: 9, number: 4, firstRecord: 3, rowCount: 2 },
      ],
    },
    { ...options, trace: true, where: [{ column: 'phase', value: 'new' }] }
  );
  expect(r.weighted?.average).toBe(52 / 12);
  expect(r.trace?.items).toEqual([
    {
      record: 3,
      column: 'n',
      reason: 'negativeWeight',
      location: { kind: 'table', page: 9, table: 4, row: 3, column: 2 },
    },
  ]);
});

it.each([
  { weight: 'n' },
  { ...options, weight: 'score' },
  { ...options, weight: ' ' },
  { ...options, groupBy: 'n' },
  { ...options, trend: 'n' },
  { ...options, sequence: true },
  { ...options, correlate: 'x' },
])('rejects incompatible roles without starting a pipe %o', async (settings) => {
  let started = false;
  async function* stream() {
    started = true;
    yield 'score,n\n1,2';
  }
  await expect(analyzePipedData(stream(), 'csv', settings)).rejects.toMatchObject({
    code: 'OPTION_VALUE_INVALID',
    fix: expect.stringContaining('--'),
  });
  expect(started).toBe(false);
});

it('refuses unknown columns and never replaces bad weights with one', async () => {
  for (const input of ['score,quantity\n5,1', 'score,n\n1,0\n2,-3\n3,bad\n4,', 'score,n\n,10\n?,5'])
    await expect(analyze(input)).rejects.toMatchObject({ code: 'OPTION_VALUE_INVALID' });
});

it('bounds examples and trace output independently of totals', async () => {
  const input = Array.from({ length: 80 }, (_, i) =>
    [i, ['', '?', 0, -1, '1e400'][i % 5]].join(',')
  );
  const r = await analyze('score,n\n1,1\n' + input.join('\n'), { ...options, trace: true });
  expect(r.weighted?.excluded).toBe(80);
  expect(r.weighted?.excludedRecords).toHaveLength(10);
  expect(r.trace?.items).toHaveLength(50);
});

it('keeps late comparison evidence even when weight exclusions fill the record list', async () => {
  const rows = [
    'bench,day,score,n',
    ...Array.from({ length: 11 }, (_, i) => `,,${i},0`),
    '',
    ',,11,1',
    'A,2025-02-29,12,1',
    'A,2025-02-28,13,1',
  ];
  const r = await analyze(rows.join('\n'), { ...compare, trace: true });
  expect(r.trend?.excludedRecords).toHaveLength(10);
  expect(r.weighted?.exclusions.zeroWeight).toBe(11);
  expect(r.trace?.items.filter((i) => i.reason === 'zeroWeight')).toHaveLength(10);
  expect(r.trace?.items.filter((i) => i.comparison)).toMatchObject([
    { record: 12, reason: 'missingKey', comparison: 'grouping', location: { start: 14 } },
    { record: 12, reason: 'missingKey', comparison: 'trend', location: { start: 14 } },
    { record: 13, reason: 'invalidKey', comparison: 'trend', location: { start: 15 } },
  ]);
});

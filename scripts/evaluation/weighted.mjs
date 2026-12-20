import path from 'node:path';

export function batches({ root, check }) {
  const input = path.join(root, 'examples/data/bench-batches.csv');
  const analysis = [
    'data',
    'analyze',
    input,
    '--metric',
    'score',
    '--trend',
    'day',
    '--group-by',
    'bench',
  ];
  check('data', 'each batch has one vote by default', analysis, [45, 55, 'up', false], (r) => [
    ...r.trend.points.map((p) => p.average),
    r.trend.direction,
    'weighted' in r,
  ]);
  check(
    'data',
    'recover sample means from batch means',
    [...analysis, '--weight', 'samples'],
    [4, 12, 410 / 6, 190 / 6, 'down', 'up', true, 10, -140 / 3],
    (r) => [
      r.weighted.count,
      r.weighted.weightSum,
      ...r.trend.points.map((p) => p.average),
      r.trend.direction,
      r.trend.rowDirection,
      r.trend.byGroup.reversal,
      r.trend.byGroup.effects.withinGroups,
      r.trend.byGroup.effects.mix,
    ]
  );
  const pipe = [
    'data',
    'analyze',
    '--stdin',
    '--metric',
    'ms',
    '--weight',
    'runs',
    '--where',
    'phase=ready',
    '--trace',
  ];
  const inputRows = 'phase,ms,runs\nold,100,9\nready,10,3\n\nready,40,0\nready,30,1\n';
  check(
    'data',
    'trace an excluded weight after selection',
    pipe,
    [15, 20, 4, 1, 3, 5, 'zeroWeight'],
    (r) => [
      r.weighted.average,
      r.weighted.rowAverage,
      r.weighted.weightSum,
      r.weighted.exclusions.zeroWeight,
      r.trace.items[0].record,
      r.trace.items[0].location.start,
      r.trace.items[0].reason,
    ],
    { input: inputRows }
  );
  check(
    'data',
    'never fall back to equal weights for an empty population',
    pipe,
    'OPTION_VALUE_INVALID',
    (r) => r.error.code,
    { input: 'phase,ms,runs\nready,10,0\n', error: true, exit: 1 }
  );
}

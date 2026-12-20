import { weightSum } from './analysis-weights.js';
import { formatTrend } from './analysis-trend.js';
import type { DataAnalysisReport } from '@zaowu-labs/data';
import { displayCell, displayExample } from './sample-output.js';

import { number, records } from './analysis-format.js';
function explain({
  exclusions: e,
  excludedRecords,
  excluded,
}: Pick<NonNullable<DataAnalysisReport['trend']>, 'exclusions' | 'excludedRecords' | 'excluded'>) {
  if (!excluded) return [];
  const details = [
    ['missing metric', e.missingMetric],
    ['invalid metric', e.invalidMetric],
    ['excluded weight', e.excludedWeight],
    ['missing key', e.missingKey],
    ['invalid key', e.invalidKey],
  ]
    .filter(([, count]) => count)
    .map(([label, n]) => label + ' ' + n);
  if (excluded === 1) return ['  ' + details[0] + ' (record ' + excludedRecords[0] + ')'];
  return ['  ' + details.join(', ') + ' · ' + records(excluded, excludedRecords)];
}

export function formatComparisons(analysis: DataAnalysisReport) {
  const { grouping, trend, correlation } = analysis;
  const lines: string[] = [];
  if (analysis.sequence) {
    const { lag1, adjacentPairs, reason } = analysis.sequence;
    const note =
      reason === 'gaps'
        ? 'Excluded records break the sequence. Check --trace.'
        : reason === 'constant'
          ? 'Constant series.'
          : 'At least three observations are required.';
    lines.push(
      '',
      'Lag-one autocorrelation in record order · ' + (lag1 === null ? note : number(lag1)),
      'Adjacent usable pairs · ' + adjacentPairs
    );
  }
  if (grouping) {
    lines.push(
      '',
      (grouping.weight ? 'Weighted mean ' : 'Mean ') +
        displayCell(grouping.metric) +
        ' by ' +
        displayCell(grouping.column) +
        ' · ' +
        grouping.excluded +
        ' excluded',
      ...explain(grouping)
    );
    for (const group of grouping.groups)
      lines.push(
        '  ' +
          displayExample(group.key) +
          ': ' +
          number(group.average) +
          ' (n=' +
          group.count +
          (group.weightSum === undefined ? '' : ' · weight ' + weightSum(group.weightSum)) +
          ')'
      );
    if (!grouping.groups.length)
      lines.push('No complete groups. Check missing keys and numeric values.');
  }
  if (trend) {
    lines.push(
      '',
      (trend.weight ? 'Daily weighted mean ' : 'Daily mean ') +
        displayCell(trend.metric) +
        ' by ' +
        displayCell(trend.column) +
        ' · ' +
        trend.excluded +
        ' excluded',
      ...explain(trend)
    );
    lines.push(...formatTrend(trend));
  }
  if (correlation) {
    const { pairs, coefficient, rankCoefficient, reason, excluded } = correlation;
    lines.push(
      '',
      'Pearson r · ' +
        displayCell(correlation.metric) +
        ' and ' +
        displayCell(correlation.column) +
        ' · ' +
        pairs +
        ' pairs, ' +
        excluded +
        ' excluded',
      coefficient !== null
        ? number(coefficient) + ' (association only)'
        : reason === 'constant'
          ? 'Undefined for a constant column.'
          : 'Need at least three complete numeric pairs.',
      ...(rankCoefficient === null
        ? []
        : [`Spearman ρ · ${number(rankCoefficient)} (average ranks for ties)`]),
      ...explain(correlation)
    );
  }

  return lines;
}

import type { WeightedSummary } from '@zaowu-labs/data';
import { number, records } from './analysis-format.js';
import { displayCell } from './sample-output.js';

export const weightReasons = {
  missingWeight: 'missing weight',
  invalidWeight: 'invalid weight',
  precisionWeight: 'weight outside precision or range',
  zeroWeight: 'zero weight',
  negativeWeight: 'negative weight',
};

export function weightSum(value: number | null) {
  return value === null ? 'outside numeric range' : number(value);
}

export function weightedSummary(summary: WeightedSummary) {
  const { metric, column, count, average, rowAverage, excluded, exclusions, excludedRecords } =
    summary;
  const lines = [
    'Weighted mean of ' + displayCell(metric) + ' · ' + number(average),
    'Weight column ' +
      displayCell(column) +
      ' · total ' +
      weightSum(summary.weightSum) +
      ' · ' +
      count +
      ' contributing rows',
    'Equal-row mean on the same records · ' + number(rowAverage),
  ];
  if (excluded) {
    const labels = {
      ...weightReasons,
      missingMetric: 'missing metric',
      invalidMetric: 'invalid metric',
    };
    const causes = (Object.keys(exclusions) as (keyof typeof exclusions)[])
      .filter((k) => exclusions[k])
      .map((k) => labels[k] + ' ' + exclusions[k]);
    lines.push(
      'Excluded from weighting · ' + records(excluded, excludedRecords),
      '  ' + causes.join(', ')
    );
  }
  return [...lines, '', 'Row statistics before weighting'];
}

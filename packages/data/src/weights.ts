import { ZaoWuError } from '@zaowu-labs/core';
import type { AnalysisOptions, WeightedSummary, WeightReason } from './contracts.js';
import { Mean } from './mean.js';
import { parseQuantity } from './quantity.js';
import { recordAt, type AnalysisView } from './row-filter.js';
import { RECORD_LIMIT } from './statistics.js';

function invalid(why: string, fix: string): never {
  throw new ZaoWuError({
    code: 'OPTION_VALUE_INVALID',
    message: 'Cannot calculate a weighted mean.',
    why,
    fix,
  });
}

export function validateWeight({
  metric,
  weight,
  groupBy,
  trend,
  sequence,
  correlate,
}: AnalysisOptions) {
  if (weight === undefined) return;
  if (
    !metric ||
    typeof weight !== 'string' ||
    !weight.trim() ||
    [metric, groupBy, trend].includes(weight)
  )
    invalid(
      'Weights require a metric and a separate weight column.',
      'Use --metric score --weight samples. Choose different columns for labels and dates.'
    );
  if (sequence || correlate !== undefined)
    invalid(
      'Sequence and correlation statistics describe individual rows.',
      'Run --sequence or --correlate separately without --weight.'
    );
}

function weightValue(text: string): number | WeightReason {
  if (!text) return 'missingWeight';
  const n = parseQuantity(text);
  if (n === 'precision') return 'precisionWeight';
  if (n === undefined) return 'invalidWeight';
  if (n === 0) return 'zeroWeight';
  if (n < 0) return 'negativeWeight';
  return n;
}

export interface Observations {
  numbers: number[];
  records: number[];
  weights?: { column: string; values: Float64Array };
}

// Align by original record, since both filtering and invalid metrics can
// leave gaps. Zero is a sentinel. Only positive values reach a Mean.
export function weigh(
  table: AnalysisView,
  observations: Observations,
  metric: string,
  column: string,
  trace?: (record: number, reason: WeightReason) => void
) {
  const metricIndex = table.headers.indexOf(metric),
    index = table.headers.indexOf(column);
  const values = new Float64Array(observations.numbers.length);
  const exclusions: WeightedSummary['exclusions'] = {
    missingMetric: 0,
    invalidMetric: 0,
    missingWeight: 0,
    invalidWeight: 0,
    precisionWeight: 0,
    zeroWeight: 0,
    negativeWeight: 0,
  };
  const excludedRecords: number[] = [];
  const total = new Mean();
  let next = 0;
  for (const [position, row] of table.rows.entries()) {
    const record = recordAt(table, position);
    if (observations.records[next] !== record)
      exclusions[row[metricIndex] ? 'invalidMetric' : 'missingMetric']++;
    else {
      const slot = next++;
      const w = weightValue(row[index] ?? '');
      if (typeof w === 'number') {
        values[slot] = w;
        total.add(observations.numbers[slot], w);
        continue;
      }
      exclusions[w]++;
      trace?.(record, w);
    }
    if (excludedRecords.length < RECORD_LIMIT) excludedRecords.push(record);
  }
  if (!total.count)
    invalid(
      'No selected record has both a numeric metric and a positive weight.',
      'Check the metric, sample counts and filters. Use positive numeric weights and inspect the source with zw data sample or zw doc tables.'
    );
  const { point } = total.summary();
  if (point.rowAverage === undefined) throw new Error('Expected a weighted mean.');
  const weighted: WeightedSummary = {
    metric,
    column,
    count: point.count,
    average: point.average,
    weightSum: point.weightSum,
    rowAverage: point.rowAverage,
    excluded: table.rows.length - total.count,
    exclusions,
    excludedRecords,
  };
  return { weighted, weights: { column, values } };
}

import { ZaoWuError, type ColumnSelection } from '@zaowu-labs/core';
import type { AnalysisOptions } from './contracts.js';

// Validate before the CLI reads a table and when callers supply a grid directly.
export function validateAnalysisLabel(fill: string | undefined, options: AnalysisOptions) {
  if (fill === undefined) return;
  if (
    !fill.trim() ||
    !options.metric ||
    [options.metric, options.trend, options.correlate, options.weight].includes(fill) ||
    (fill !== options.groupBy && !options.where?.some((c) => c.column.trim() === fill))
  ) {
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Invalid source information for a repeated label.',
      why: 'Only a group or filter label can be repeated. Measurements, weights, trend and correlation keys require independent observations.',
      fix: 'Select a different metric. For example, use --metric value --where series=A --fill-merged series or --metric value --group-by series --fill-merged series.',
    });
  }
  return fill;
}

// Keep original unweighted groups visible with a warning. Filters and
// weighted groups cannot safely omit records that share a label.
export function analysisColumns(options: AnalysisOptions): ColumnSelection {
  return {
    fill: validateAnalysisLabel(options.fillMerged, options),
    labels: [
      ...(options.where?.map((c) => c.column.trim()) ?? []),
      ...(options.weight && options.groupBy ? [options.groupBy] : []),
    ],
    independent: [options.metric, options.weight, options.trend, options.correlate].filter(
      (name): name is string => name !== undefined
    ),
    group: options.groupBy,
  };
}

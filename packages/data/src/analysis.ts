import { recordAt, type AnalysisView } from './row-filter.js';
import type { TraceSamples } from './trace.js';
import { Mean } from './mean.js';
import { weigh, type Observations } from './weights.js';
import { compareGroups } from './group-trend.js';
import { dailyTrend } from './trend.js';
import { ZaoWuError } from '@zaowu-labs/core';
import type { Quality, AnalysisOptions, Relationships, Selection } from './contracts.js';
import { parseQuantity } from './quantity.js';
import { correlations, RECORD_LIMIT } from './statistics.js';

export function quality(table: AnalysisView, missingByColumn: Record<string, number>): Quality {
  const duplicateRecords: number[] = [];
  let duplicateCount = 0;
  const seen = new Set<string>();
  for (const [index, row] of table.rows.entries()) {
    let width = row.length;
    while (width && !row[width - 1]) width--;
    const key = JSON.stringify(width === row.length ? row : row.slice(0, width));
    if (seen.has(key)) {
      duplicateCount++;
      if (duplicateRecords.length < RECORD_LIMIT) duplicateRecords.push(recordAt(table, index));
    } else seen.add(key);
  }
  return { recordCount: table.rows.length, missingByColumn, duplicateCount, duplicateRecords };
}

const invalid = (
  why: string,
  fix = 'Run `zw data schema <file>` or `zw doc tables <file>` for documents. Choose exact column names, for example --metric amount --group-by region.'
): never => {
  throw new ZaoWuError({
    code: 'OPTION_VALUE_INVALID',
    message: 'Cannot analyze the selected columns.',
    why,
    fix,
  });
};

const validDay = (text: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) &&
  Number.isFinite(Date.parse(text)) &&
  new Date(text).toISOString().slice(0, 10) === text;
// Walk records in input order so each excluded record has exactly one
// reason (metric before weight before key) and examples point to parsed record numbers.
function select(
  table: AnalysisView,
  values: Observations,
  metric: string,
  column: string,
  consume: (key: string, value: number, record: number, weight?: number) => boolean,
  trace?: (record: number, reason: 'missingKey' | 'invalidKey') => void
): Selection {
  const metricIndex = table.headers.indexOf(metric),
    keyIndex = table.headers.indexOf(column);
  const exclusions: Selection['exclusions'] = {
    missingMetric: 0,
    invalidMetric: 0,
    missingKey: 0,
    invalidKey: 0,
    ...(values.weights ? { excludedWeight: 0 } : {}),
  };
  const excludedRecords: number[] = [];
  let excluded = 0,
    next = 0;
  for (const [position, row] of table.rows.entries()) {
    const record = recordAt(table, position);
    if (values.records[next] !== record)
      exclusions[row[metricIndex] ? 'invalidMetric' : 'missingMetric']++;
    else {
      const key = row[keyIndex],
        weight = values.weights?.values[next],
        value = values.numbers[next++];
      if (weight === 0) exclusions.excludedWeight = (exclusions.excludedWeight ?? 0) + 1;
      else if (!key || !consume(key, value, record, weight)) {
        const reason = key ? 'invalidKey' : 'missingKey';
        exclusions[reason]++;
        trace?.(record, reason);
      } else continue;
    }
    excluded++;
    if (excludedRecords.length < RECORD_LIMIT) excludedRecords.push(record);
  }
  return {
    metric,
    column,
    excluded,
    exclusions,
    excludedRecords,
    ...(values.weights ? { weight: values.weights.column } : {}),
  };
}
const grouped = (
  table: AnalysisView,
  values: Observations,
  metric: string,
  column: string,
  days: boolean,
  calendar?: Map<number, string>,
  samples?: TraceSamples
) => {
  const sets = new Map<string, Mean>();
  const limit = days ? 3660 : 200;
  const selection = select(
    table,
    values,
    metric,
    column,
    (raw, value, record, weight) => {
      const key = calendar?.get(record) ?? raw;
      if (days && !validDay(key)) return false;
      if (!sets.has(key)) {
        if (sets.size >= limit)
          invalid(
            'There are more than ' + limit + ' distinct ' + (days ? 'days' : 'groups') + '.',
            'Filter the input or choose a smaller grouping before running the analysis.'
          );
        sets.set(key, new Mean());
      }
      sets.get(key)!.add(value, weight);
      return true;
    },
    samples?.forColumn(column, days ? 'trend' : 'grouping')
  );
  return { sets, selection };
};

export function analyzeSelections(
  table: AnalysisView,
  options: AnalysisOptions,
  values?: Observations,
  calendar?: Map<number, string>,
  samples?: TraceSamples
): Relationships {
  const { metric, groupBy, trend, correlate, weight } = options;
  for (const column of [metric, groupBy, trend, correlate, weight]) {
    if (column !== undefined && !table.headers.includes(column))
      invalid('Column "' + column + '" was not found.');
  }
  if (metric === undefined) {
    if (groupBy !== undefined || trend !== undefined || correlate !== undefined)
      invalid('A comparison needs --metric to identify the numeric column.');
    return {};
  }
  if ([groupBy, trend, correlate].includes(metric))
    invalid('Choose different columns for the metric and each comparison.');
  if (!values?.numbers.length) return invalid('The metric has no usable numeric observations.');
  const result: Relationships = {};
  if (weight !== undefined) {
    const computed = weigh(table, values, metric, weight, samples?.forColumn(weight));
    result.weighted = computed.weighted;
    values = { ...values, weights: computed.weights };
  }
  if (groupBy !== undefined) {
    const { sets, selection } = grouped(table, values, metric, groupBy, false, undefined, samples);
    result.grouping = {
      ...selection,
      groups: Array.from(sets, ([key, series]) => ({
        key,
        ...series.summary().point,
      })),
    };
  }
  if (trend !== undefined) {
    const { sets, selection } = grouped(table, values, metric, trend, true, calendar, samples);
    const { report, interval } = dailyTrend(sets, weight !== undefined);
    const byGroup =
      groupBy && groupBy !== trend && interval
        ? compareGroups(table, values, groupBy, trend, interval, calendar)
        : undefined;
    result.trend = { ...selection, ...report, ...(byGroup ? { byGroup } : {}) };
  }
  if (correlate !== undefined) {
    const xs: number[] = [],
      ys: number[] = [];
    const selection = select(
      table,
      values,
      metric,
      correlate,
      (key, number) => {
        const value = parseQuantity(key);
        if (typeof value !== 'number') return false;
        xs.push(number);
        ys.push(value);
        return true;
      },
      samples?.forColumn(correlate, 'correlation')
    );
    result.correlation = {
      ...selection,
      pairs: xs.length,
      ...correlations(xs, ys),
    };
  }
  return result;
}

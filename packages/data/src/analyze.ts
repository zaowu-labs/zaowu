import { tableSourceInfo } from './source.js';
import { prepareConditions, recordAt, selectRows } from './row-filter.js';
import { validateWeight } from './weights.js';
import { quality, analyzeSelections } from './analysis.js';
import { ZaoWuError } from '@zaowu-labs/core';
import { documentGrid } from './document-grid.js';
import { analysisColumns, validateAnalysisLabel } from './analysis-columns.js';
import type {
  AnalysisGrid,
  DocumentTableSource,
  AnalysisOptions,
  DataAnalysisReport,
  NumericColumnAnalysis,
} from './contracts.js';
import { readTablePipe, type PipeFormat, type PipeInput } from './pipe.js';
import { TraceSamples } from './trace.js';
import type { SourceLocation } from './source-location.js';
import { readTable } from './read-table.js';
import { moments } from './decimal-moments.js';
import { type Distribution, RECORD_LIMIT, distribution } from './statistics.js';
import { parseQuantity } from './quantity.js';
import { getMissingByColumn } from './inspect.js';

export const analyzeData = (filePath: string, options: AnalysisOptions = {}) =>
  analyzeInput(filePath, options);

export async function analyzePipedData(
  stream: PipeInput | undefined,
  format: PipeFormat = 'csv',
  options: AnalysisOptions = {}
) {
  return analyzeInput({ stream, format }, options);
}

const analyzeInput = async (
  source: string | { stream: PipeInput | undefined; format: PipeFormat },
  settings: AnalysisOptions
): Promise<DataAnalysisReport> => {
  validateWeight(settings);
  const options = { ...settings, where: prepareConditions(settings.where) };
  const selection = analysisColumns(options);
  if (selection.fill !== undefined && typeof source !== 'string')
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Cannot repeat labels on a pipe.',
      why: 'Piped rows have no merge information.',
      fix: 'Pass an XLSX file or select a document table.',
    });
  const input =
    typeof source === 'string' ? source : await readTablePipe(source.stream, source.format);
  const calendar =
    options.trend === undefined
      ? undefined
      : { column: options.trend, days: new Map<number, string>() };
  const locations: SourceLocation[] | undefined = options.trace ? [] : undefined;
  const required = new Set(selection.labels);
  if (options.weight !== undefined)
    for (const name of selection.independent ?? []) required.add(name);
  if (selection.fill) required.add(selection.fill);
  const table = await readTable(input, options, {
    calendar,
    locations,
    selection,
    requiredValues: required.size ? required : undefined,
  });
  return analyzeGrid(table, options, {
    locations,
    days: calendar?.days,
    ...(typeof input === 'string' ? {} : { inputFormat: input.format }),
  });
};

export function analyzeDocumentTable(
  grid: Pick<AnalysisGrid, 'filePath' | 'headers' | 'rows' | 'mergedCells'>,
  source: DocumentTableSource,
  options: Omit<AnalysisOptions, 'sheet' | 'displayValues' | 'headerRows'> = {}
): DataAnalysisReport {
  validateWeight(options);
  const prepared = { ...options, where: prepareConditions(options.where) };
  if (options.fillMerged !== undefined && options.fillMerged !== source.filledColumn)
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'The selected label does not match the table projection.',
      why: 'A flat grid alone cannot establish which records share a label.',
      fix: 'Project the selected label first and pass its name in filledColumn.',
    });
  const label = validateAnalysisLabel(source.filledColumn, prepared);
  const { table, documentTable } = documentGrid(grid, source, label);
  return analyzeGrid(table, prepared, { documentTable });
}

interface AnalysisContext extends Pick<DataAnalysisReport, 'inputFormat' | 'documentTable'> {
  locations?: SourceLocation[];
  days?: Map<number, string>;
}
function analyzeGrid(
  grid: AnalysisGrid,
  options: AnalysisOptions,
  { locations, days, ...source }: AnalysisContext
): DataAnalysisReport {
  if (options.sequence && options.metric === undefined)
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Choose an ordered metric.',
      why: '--sequence compares consecutive records of one column.',
      fix: 'Add --metric followed by a numeric column name. Ensure that record order is meaningful.',
    });
  const { table, filter } = selectRows(grid, options.where, {
    locations: options.trace ? (locations ?? []) : undefined,
    documentTable: source.documentTable,
  });
  const samples = options.trace ? new TraceSamples() : undefined;
  let sequence: DataAnalysisReport['sequence'];
  let selected: { numbers: number[]; records: number[] } | undefined;
  const distributions: Distribution[] = [];
  const numericColumns: NumericColumnAnalysis[] = [];
  const precisionExcludedByColumn: Record<string, number> = Object.create(null);

  for (const [index, header] of table.headers.entries()) {
    if (options.metric !== undefined && header !== options.metric) continue;
    const trace = samples?.forColumn(header);
    const numbers: number[] = [];
    const records: number[] = [];
    const invalidRecords: number[] = [];
    let min = Infinity;
    let max = -Infinity;
    let missingCount = 0;
    let nonNumericCount = 0;
    for (const [position, row] of table.rows.entries()) {
      const text = (row[index] ?? '').trim();
      if (!text) {
        trace?.(recordAt(table, position), 'missing');
        missingCount++;
        continue;
      }
      const value = parseQuantity(text);
      if (typeof value === 'number') {
        numbers.push(value);
        records.push(recordAt(table, position));
        min = Math.min(min, value);
        max = Math.max(max, value);
      } else {
        trace?.(recordAt(table, position), value === 'precision' ? 'precision' : 'invalidNumber');
        nonNumericCount++;
        if (invalidRecords.length < RECORD_LIMIT) invalidRecords.push(recordAt(table, position));
        if (value === 'precision')
          precisionExcludedByColumn[header] = (precisionExcludedByColumn[header] ?? 0) + 1;
      }
    }
    if (numbers.length === 0) continue;
    if (options.metric !== undefined) selected = { numbers, records };
    const stats = moments(numbers, options.sequence);
    distributions.push({
      ...distribution(header, numbers, records, invalidRecords),
      sampleStandardDeviation: stats.sampleStandardDeviation,
    });
    if (options.sequence) {
      let adjacentPairs = 0;
      for (let i = 1; i < records.length; i++)
        if (records[i] - records[i - 1] === 1) adjacentPairs++;
      const gaps = records.length !== table.rows.length || adjacentPairs !== records.length - 1;
      const reason = gaps
        ? 'gaps'
        : records.length < 3
          ? 'insufficient'
          : stats.serial === null
            ? 'constant'
            : undefined;
      sequence = {
        metric: header,
        observations: records.length,
        adjacentPairs,
        lag1: reason ? null : stats.serial,
        ...(reason ? { reason } : {}),
      };
    }
    numericColumns.push({
      column: header,
      count: numbers.length,
      min,
      max,
      average: stats.average,
      missingCount,
      nonNumericCount,
    });
  }

  const result: DataAnalysisReport = {
    schemaVersion: 1,
    status: 'ok',
    filePath: table.filePath,
    ...source,
    ...(filter ? { filter } : {}),
    ...(sequence ? { sequence } : {}),
    ...tableSourceInfo(table),
    ...(table.mergedCells ? { mergedCells: table.mergedCells } : {}),
    numericColumns,
    distributions,
    quality: quality(table, getMissingByColumn(table)),
    ...analyzeSelections(table, options, selected, days, samples),
    ...(Object.keys(precisionExcludedByColumn).length ? { precisionExcludedByColumn } : {}),
  };
  if (samples) result.trace = samples.build(table, result, locations ?? []);
  return result;
}

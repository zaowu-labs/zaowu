import { ZaoWuError } from '@zaowu-labs/core';
import type { AnalysisGrid, DocumentTableSource } from './contracts.js';
import { sourceLocation, type SourceLocation } from './source-location.js';
import { RECORD_LIMIT } from './statistics.js';

export interface RowCondition {
  column: string;
  value: string;
}

export interface RowFilter {
  inputRecords: number;
  matchedRecords: number;
  conditions: { column: string; values: string[] }[];
  examples: { record: number; location?: SourceLocation }[];
}

// Keep the parsed records untouched. Analytical loops traverse only the
// selected rows. Lookups, dates and examples always use source record IDs.
export interface AnalysisView extends AnalysisGrid {
  origin?: { rows: string[][]; records: number[] };
}

export const recordAt = (view: AnalysisView, index: number) =>
  view.origin?.records[index] ?? index + 1;
export const sourceRow = (view: AnalysisView, record: number) =>
  (view.origin?.rows ?? view.rows)[record - 1];

function invalid(
  why: string,
  fix = 'Check the parsed headers and values with zw data sample or zw doc tables. Use --where phase=active.'
): never {
  throw new ZaoWuError({
    code: 'OPTION_VALUE_INVALID',
    message: 'Cannot select records for analysis.',
    why,
    fix,
  });
}

// Capture user choices before opening a file or consuming a stream.
export function prepareConditions(
  conditions: readonly RowCondition[] | undefined
): RowCondition[] | undefined {
  if (conditions === undefined || (Array.isArray(conditions) && !conditions.length))
    return undefined;
  if (!Array.isArray(conditions) || conditions.length > 1024)
    invalid(
      'Expected a list of at most 1,024 column and value pairs.',
      'Use up to 1,024 --where options or reduce the selection first.'
    );
  const prepared: RowCondition[] = [];
  for (const [i, condition] of conditions.entries()) {
    if (
      typeof condition?.column !== 'string' ||
      !condition.column.trim() ||
      typeof condition.value !== 'string'
    )
      invalid('Condition ' + (i + 1) + ' needs a column name and a text value.');
    prepared.push({ column: condition.column.trim(), value: condition.value.trim() });
  }
  return prepared;
}

export function selectRows(
  grid: AnalysisGrid,
  conditions: readonly RowCondition[] | undefined,
  context: {
    documentTable?: DocumentTableSource;
    locations?: SourceLocation[];
  }
): { table: AnalysisView; filter?: RowFilter } {
  if (!conditions?.length) return { table: grid };
  const groups = new Map<number, Set<string>>();
  for (const [i, condition] of conditions.entries()) {
    const index = grid.headers.indexOf(condition.column);
    if (index < 0) invalid('The column in condition ' + (i + 1) + ' was not found.');
    const values = groups.get(index) ?? new Set<string>();
    values.add(condition.value);
    groups.set(index, values);
  }
  const checks = [...groups];
  const rows: string[][] = [],
    records: number[] = [];
  for (const [i, row] of grid.rows.entries()) {
    if (!checks.every(([index, allowed]) => allowed.has(row[index] ?? ''))) continue;
    records.push(i + 1);
    rows.push(row);
  }
  if (!rows.length)
    invalid(
      'No records matched all selected columns.',
      'Check spelling, case and leading zeros. Repeat --where for alternatives in one column or omit a condition.'
    );
  const { locations, documentTable } = context;
  return {
    table: { ...grid, rows, origin: { records, rows: grid.rows } },
    filter: {
      inputRecords: grid.rows.length,
      matchedRecords: rows.length,
      conditions: checks.map(([index, allowed]) => ({
        column: grid.headers[index],
        values: [...allowed],
      })),
      examples: records.slice(0, RECORD_LIMIT).map((record) => ({
        record,
        ...(locations
          ? { location: sourceLocation(grid.format, locations, record, documentTable) }
          : {}),
      })),
    },
  };
}

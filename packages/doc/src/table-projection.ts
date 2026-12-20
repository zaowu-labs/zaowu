import {
  ZaoWuError,
  projectMergedLabels,
  type ColumnSelection,
  type MergeEvidence,
} from '@zaowu-labs/core';
import { largeTable, type DocumentTable } from './table-grid.js';
import { validateContinuation } from './table-selection.js';

function projectRows(
  table: DocumentTable,
  columns: ColumnSelection,
  evidence: MergeEvidence,
  budget: { remaining: number },
  raw = false
) {
  const { fill, keys } = columns;
  if (
    fill !== undefined &&
    (!fill.trim() ||
      !table.headers.includes(fill) ||
      table.headers.indexOf(fill) !== table.headers.lastIndexOf(fill))
  )
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Choose a single, named column.',
      why: 'The selected header is blank, missing or repeated.',
      fix: 'Run zw doc tables without --raw and use a unique header for --fill-merged.',
    });
  const depth = table.headerGrid?.length ?? 1;
  return projectMergedLabels({
    headers: table.headers,
    rows: table.rows,
    origin: { row: depth + 1, column: 1, table: table.number },
    columns,
    regions: raw ? table.spans.filter((span) => span.row > depth) : table.spans,
    evidence,
    budget,
    tooLarge: largeTable,
    reject(issue, region) {
      const where = `Table ${table.number}, row ${region.row}, column ${region.column}`;
      const reason = {
        header: 'a heading extends into data rows.',
        independent: 'a measurement, weight, date or correlation value is shared across cells.',
        horizontal: 'a shared label belongs to multiple headers.',
        label: keys ? 'a shared label leaves a blank key.' : 'a shared label may exclude records.',
        bounds: 'a label extends beyond the selected rows.',
        conflict: 'overlapping regions or nonempty continuation cells prevent filling.',
      };
      throw new ZaoWuError({
        code: 'OPTION_VALUE_INVALID',
        message: 'Cannot use a merged document cell.',
        why: where + ' · ' + reason[issue],
        fix:
          issue === 'header'
            ? 'Inspect zw doc tables --json and use --header-rows to cover the entire heading.'
            : issue === 'label' && fill === undefined
              ? keys
                ? 'For a composite key, use --fill-merged with one key label or provide an unmerged copy.'
                : 'Use --fill-merged with the label and choose a different --metric, or provide an unmerged copy.'
              : 'Inspect zw doc tables --json and supply an unmerged value for each record.',
      });
    },
  });
}

export function projectTableRows(table: DocumentTable, fillMerged?: string) {
  if (fillMerged === undefined) return table.rows;
  return projectRows(
    table,
    { fill: fillMerged },
    { regions: 0, filledRecords: 0 },
    { remaining: 2000000 },
    true
  );
}

// Keep the original positional arguments for library callers. New readers
// pass the same named column roles as the worksheet adapter.
export function projectTables(
  tables: readonly DocumentTable[],
  fillMerged?: string | ColumnSelection,
  filterColumns: readonly string[] = [],
  independentColumns: readonly string[] = []
) {
  return combine(
    tables,
    typeof fillMerged === 'object'
      ? fillMerged
      : { fill: fillMerged, labels: filterColumns, independent: independentColumns },
    false
  );
}

function combine(tables: readonly DocumentTable[], columns: ColumnSelection, raw: boolean) {
  validateContinuation(tables);
  const { fill: fillMerged } = columns;
  const evidence: MergeEvidence = {
    regions: 0,
    filledRecords: 0,
    ...(fillMerged ? { filledColumn: fillMerged } : {}),
  };
  const [first] = tables;
  const budget = { remaining: 2000000 };
  let firstRecord = 1;
  const segments =
    tables.length > 1
      ? tables.map((table) => {
          const part = {
            number: table.number,
            page: table.page!,
            firstRecord,
            rowCount: table.rows.length,
            ...(table.inferred ? { inferred: true as const } : {}),
          };
          firstRecord += part.rowCount;
          return part;
        })
      : undefined;
  const rows = tables.flatMap((table) => projectRows(table, columns, evidence, budget, raw));
  return {
    headers: first.headers,
    ...(evidence.regions || fillMerged ? { mergedCells: evidence } : {}),
    rows,
    source: {
      number: first.number,
      ...(first.headerGrid ? { headerRows: first.headerGrid.length } : {}),
      ...(first.page ? { page: first.page } : {}),
      ...(first.line ? { line: first.line } : {}),
      ...(tables.some((t) => t.inferred) ? { inferred: true as const } : {}),
      ...(segments ? { segments } : {}),
      ...(fillMerged ? { filledColumn: fillMerged } : {}),
    },
  };
}

export function tableCsv(table: DocumentTable | readonly DocumentTable[], fillMerged?: string) {
  const row = (fields: string[]) =>
    fields.map((value) => '"' + value.replaceAll('"', '""') + '"').join(',');
  const { headers, rows } = combine(
    'headers' in table ? [table] : table,
    { fill: fillMerged },
    true
  );
  return [row(headers), ...rows.map(row)].join('\r\n');
}

import {
  projectMergedLabels,
  ZaoWuError,
  type ColumnSelection,
  type MergeEvidence,
} from '@zaowu-labs/core';
import type { Range } from 'xlsx';
import type { WorksheetGrid } from './workbook-grid.js';

export function* regions(ranges: Range[]) {
  for (const { s, e } of ranges)
    yield {
      row: s.r + 1,
      column: s.c + 1,
      rowSpan: e.r - s.r + 1,
      columnSpan: e.c - s.c + 1,
    };
}

export function projectWorksheet(
  normalized: string[][],
  headers: string[],
  { range, merges, hasStoredValue, hasUnavailableCell, firstDataRow, column, depth }: WorksheetGrid,
  columns: ColumnSelection | undefined,
  side?: 'baseline' | 'revision'
) {
  const rows = normalized.slice(depth);
  if (!columns || (!merges.length && !columns.fill)) return { rows };
  const fill = columns.fill;
  if (fill !== undefined) {
    const raw = depth > 1 ? headers : (normalized[0] ?? []).map((value) => value.trim());
    if (
      !raw.includes(fill) ||
      raw.indexOf(fill) !== raw.lastIndexOf(fill) ||
      headers.indexOf(fill) !== raw.indexOf(fill)
    )
      throw new ZaoWuError({
        code: 'OPTION_VALUE_INVALID',
        message: 'Choose a single, named worksheet column.',
        why: 'The label is missing, repeated or generated from an ambiguous header.',
        fix: 'Use --fill-merged with a unique original header. Check spelling and any --map-column names.',
      });
  }
  if (!range) return { rows };
  const mergedCells: MergeEvidence = {
    regions: 0,
    filledRecords: 0,
    ...(fill ? { filledColumn: fill } : {}),
  };
  const projected = projectMergedLabels({
    headers,
    rows,
    columns,
    regions: regions(merges),
    origin: { row: firstDataRow, column },
    evidence: mergedCells,
    skipEmptyRows: true,
    preserveEmptyRow: hasUnavailableCell,
    requireSingleHeader: depth === 1,
    hasStoredValue,
    budget: { remaining: 2_000_000 },
    tooLarge() {
      throw new ZaoWuError({
        code: 'DATA_INPUT_TOO_LARGE',
        message: 'The repeated worksheet labels are too large.',
        why: 'Filling the selected merges would add more than 2,000,000 characters.',
        fix: 'Use shorter labels or split the worksheet into smaller files at group boundaries.',
      });
    },
    reject(issue, region) {
      const reason = {
        header: 'a merged heading covers multiple columns or extends into records.',
        horizontal: 'a shared label belongs to multiple columns.',
        independent:
          'each measurement, weight, date or correlation value needs an independent cell.',
        label: side
          ? 'a shared label would leave a blank key.'
          : 'using only the first label may omit records.',
        conflict: 'two label ranges overlap or a continuation already contains a value.',
        bounds: 'the merged label extends beyond the worksheet data.',
      };
      throw new ZaoWuError({
        code: 'DATA_READ_FAILED',
        message: 'Cannot use a merged worksheet cell' + (side ? ' in the ' + side : '') + '.',
        why: `Sheet row ${region.row}, column ${region.column} · ${reason[issue]}`,
        fix:
          issue === 'header'
            ? `Inspect the worksheet. For two levels use ${side === 'revision' ? '--against-header-rows' : '--header-rows'} 2. Include every heading and no records.`
            : issue === 'label' && !fill
              ? side
                ? 'Use --fill-merged for one component of a composite key or supply an unmerged copy.'
                : 'Use --fill-merged on a group or filter label and choose a different --metric, or supply an unmerged copy.'
              : 'Provide an unmerged copy with one value per record and one row of unique headers.',
      });
    },
  });
  return { rows: projected, ...(mergedCells.regions || fill ? { mergedCells } : {}) };
}

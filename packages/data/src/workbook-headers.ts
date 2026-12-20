import { projectHeaderLabels, ZaoWuError } from '@zaowu-labs/core';
import type { WorksheetGrid } from './workbook-grid.js';
import { regions } from './workbook-merges.js';
import { dataTooLarge } from './input-limits.js';
import { normalizeHeaders } from './header-names.js';
import type { TableReadContext } from './source.js';

export function worksheetHeaders(
  rows: string[][],
  { depth, range, merges, hasStoredValue, column }: WorksheetGrid,
  comparison?: TableReadContext['comparison']
) {
  if (depth === 1) return normalizeHeaders(rows[0] ?? [], comparison, column);
  function invalid(why: string): never {
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message:
        'Cannot build worksheet column names' +
        (comparison ? ' in the ' + comparison.side : '') +
        '.',
      why,
      fix: `Inspect the original sheet. Choose ${comparison?.side === 'revision' ? '--against-header-rows' : '--header-rows'} to include all heading rows and no data rows, with a unique combined name for every column.`,
    });
  }
  if (!range || depth > rows.length) invalid('The worksheet has fewer rows than requested.');
  const headerGrid = rows.slice(0, depth);
  const labels = projectHeaderLabels({
    grid: headerGrid,
    origin: { row: range.s.r + 1, column: range.s.c + 1 },
    regions: regions(merges),
    hasStoredValue,
    budget: { remaining: 2_000_000 },
    tooLarge() {
      throw dataTooLarge();
    },
    reject(issue, span, repeatedColumn) {
      const reason = {
        crossing: 'a merged heading crosses into the data rows.',
        bounds: 'a merged heading is outside the used range.',
        conflict: 'heading merges overlap or a covered cell contains a value.',
        names: repeatedColumn
          ? 'The combined name repeats column ' + repeatedColumn + '.'
          : 'The combined name is blank.',
      };
      invalid(
        (span ? 'Sheet row ' + span.row + ', column ' + span.column + ' · ' : '') + reason[issue]
      );
    },
  });
  return { ...normalizeHeaders(labels, comparison, column), headerGrid, headerRows: depth };
}

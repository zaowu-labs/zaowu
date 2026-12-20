import { ZaoWuError, projectHeaderLabels } from '@zaowu-labs/core';
import { largeTable, type DocumentTable } from './table-grid.js';

function invalid(why: string): never {
  throw new ZaoWuError({
    code: 'OPTION_VALUE_INVALID',
    message: 'Cannot build document column names.',
    why,
    fix: 'Inspect zw doc tables <file> --json without header options. Select a table and choose --header-rows to cover the heading only.',
  });
}

// A heading contributes once to each column it covers. Continuations stay
// empty in the original grid. Only expand horizontal spans in the label.
export function projectHeaders(tables: DocumentTable[], depth: number, selected: boolean) {
  if (depth === 1) return tables;
  if (!Number.isSafeInteger(depth) || depth < 1)
    invalid('Header depth must be a positive integer.');
  if (!tables.length || (!selected && tables.length > 1))
    invalid('Choose one table or a compatible range before applying header rows.');
  const budget = { remaining: 2_000_000 };
  return tables.map((table) => {
    if (depth > table.rowCount + 1)
      invalid('Table ' + table.number + ' has fewer rows than requested.');
    const headerGrid = [table.headers, ...table.rows.slice(0, depth - 1)];
    const headers = projectHeaderLabels({
      grid: headerGrid,
      origin: { row: 1, column: 1 },
      regions: table.spans,
      budget,
      tooLarge: largeTable,
      reject(issue, region, repeatedColumn) {
        const label = 'Table ' + table.number + (region ? ', column ' + region.column : '');
        if (issue === 'names') {
          const reason = repeatedColumn ? ' repeats column ' + repeatedColumn : ' is blank';
          invalid(label + reason + ' after combining headings.');
        }
        if (issue === 'crossing')
          invalid(
            'A merged cell in table ' +
              table.number +
              ' crosses the boundary between headings and data.'
          );
        invalid(label + ' has inconsistent merged headings.');
      },
    });
    const rows = table.rows.slice(depth - 1);
    return { ...table, headerGrid, headers, rows, rowCount: rows.length };
  });
}

// Identical display names alone could hide different units or groupings.
// Include the physical header rows and merge boundaries in the comparison.
export function headerSignature(table: DocumentTable) {
  if (!table.headerGrid) return;
  return JSON.stringify([
    table.headerGrid,
    table.spans
      .filter((s) => s.row <= table.headerGrid!.length)
      .map((s) => [s.row, s.column, s.rowSpan, s.columnSpan]),
  ]);
}

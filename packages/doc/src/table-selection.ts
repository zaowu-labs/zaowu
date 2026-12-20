import { ZaoWuError } from '@zaowu-labs/core';
import { headerSignature } from './table-headers.js';
import type { DocumentTable } from './table-grid.js';

function incompatible(why: string): never {
  throw new ZaoWuError({
    code: 'OPTION_VALUE_INVALID',
    message: 'Cannot combine these tables safely.',
    why,
    fix: 'List tables with zw doc tables <file> using the same options. Select one number or a range of consecutive PDF tables with identical headers.',
  });
}

export function tableSelection(value: string | number | undefined, pdf: boolean) {
  if (value === undefined) return;
  const match = /^([1-9]\d{0,2})(?:-([1-9]\d{0,2}))?$/.exec(String(value));
  const first = Number(match?.[1]),
    last = Number(match?.[2] ?? match?.[1]);
  if (!match || last > 200 || (match[2] && first >= last))
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Invalid --table selection.',
      why: 'Choose a whole number between 1 and 200 or an increasing range within those bounds.',
      fix: 'Use --table 2 or --table 2-4 for consecutive PDF tables.',
    });
  if (first !== last && !pdf) incompatible('Only PDF tables have physical page numbers.');
  return { first, last };
}

export function validateContinuation(tables: readonly DocumentTable[]) {
  if (!tables.length) incompatible('The selection is empty.');
  if (tables.length === 1) return;
  const [first] = tables;
  const signature = headerSignature(first);
  const headers = first.headers.map((h) => h.trim());
  if (!headers.length || headers.includes('') || new Set(headers).size !== headers.length)
    incompatible('Each column needs a unique nonempty header.');
  for (const [i, table] of tables.entries()) {
    if (!first.page || table.page !== first.page + i || table.number !== first.number + i)
      incompatible('Table ' + table.number + ' is not on the next consecutive page.');
    if (!table.rows.length || table.paddedRows)
      incompatible('Table ' + table.number + ' has no data or contains incomplete rows.');
    if (
      (i > 0 && headerSignature(table) !== signature) ||
      table.headers.length !== headers.length ||
      table.headers.some((h, j) => h !== first.headers[j])
    )
      incompatible(
        'The header of table ' +
          table.number +
          ' differs from table ' +
          first.number +
          '. Check names, units and column order.'
      );
    if (!table.headerGrid && table.spans.some((span) => span.row === 1))
      incompatible('A header cell spans more than one row or column.');
  }
}

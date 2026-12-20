import { ZaoWuError } from '@zaowu-labs/core';
import type { CellObject } from 'xlsx';
import type { CellEvidence } from './contracts.js';
import type { WorksheetGrid } from './workbook-grid.js';
import type { TableReadContext } from './source.js';
import { MAX_DATA_COLUMNS } from './input-limits.js';

function refuse(sheet: string, address: string, reason: string, side?: string): never {
  throw new ZaoWuError({
    code: 'DATA_READ_FAILED',
    message: 'Cannot use a worksheet cell' + (side ? ' in the ' + side : '') + '.',
    why: `${sheet}!${address} · ${reason}`,
    fix: 'Correct cell errors and recalculate and save the workbook. Use literal headers and keys. To compare individual formulas in two workbooks, try --formulas.',
  });
}

export function requireSavedValues(evidence?: CellEvidence, sheet?: string, side?: string) {
  const issue = evidence?.examples.find((e) => e.kind !== 'cached');
  if (issue)
    refuse(
      sheet ?? '',
      issue.address,
      issue.kind === 'error'
        ? 'The saved cell contains an error.'
        : 'The formula has no saved result.',
      side
    );
}

export const formulaIndex = (row: number, column: number) => row * MAX_DATA_COLUMNS + column;

// SheetJS may omit an uncached cell unless sheetStubs is enabled. Even
// with stubs it can expose a synthetic zero. Inspect the cell type before
// any blank-row filtering, formatting or conversion to string.
export function projectCells(
  { sheet, name, rows, range, depth, utils, markUnavailable, hasSource }: WorksheetGrid,
  { comparison, requiredValues }: TableReadContext
) {
  const restricted = new Map<number, string>();
  const evidence: CellEvidence = { formulas: 0, errors: 0, uncached: 0, examples: [] };
  const shown = { error: 0, cached: 0, uncached: 0 };
  const mode = comparison?.formulas;
  // sheet_to_json reads only !ref. Check the sparse cells too, including
  // literal values outside a producer's stale used range.

  for (const address in sheet) {
    if (address.startsWith('!') || !Object.hasOwn(sheet, address)) continue;
    const cell: CellObject = sheet[address];
    const formula = typeof cell?.f === 'string' || !!cell?.F;
    const errorCell = cell?.t === 'e';
    if (!formula && !errorCell && (cell?.v == null || cell.v === '')) continue;
    const pos = utils.decode_cell(address);
    if (!range || pos.r < range.s.r || pos.c < range.s.c || pos.r > range.e.r || pos.c > range.e.c)
      throw new ZaoWuError({
        code: 'DATA_READ_FAILED',
        message:
          'Incomplete worksheet range' + (comparison ? ' in the ' + comparison.side : '') + '.',
        why: `${name}!${address} falls outside the saved range ${sheet['!ref'] ?? '(empty)'}. Reading it would omit data.`,
        fix: 'Open the worksheet and save a fresh copy with all cells included, or export the intended range to CSV.',
      });
    if (!hasSource(pos.r, pos.c))
      throw new ZaoWuError({
        code: 'DATA_READ_FAILED',
        message:
          'Cannot verify a worksheet cell' + (comparison ? ' in the ' + comparison.side : '') + '.',
        why: `${name}!${address} has no matching cell in the worksheet data.`,
        fix: 'Save a fresh XLSX copy without embedded XML examples, or export the intended sheet as CSV.',
      });
    if (!formula && !errorCell) continue;
    const row = pos.r - range.s.r,
      col = pos.c - range.s.c;
    const uncached = formula && (cell.t === 'z' || cell.v === undefined || cell.v === null);
    const error = cell.t === 'e' && !uncached;
    if (formula) evidence.formulas++;
    if (uncached) evidence.uncached++;
    if (error) evidence.errors++;
    const kind = error ? 'error' : uncached ? 'uncached' : 'cached';
    if (shown[kind]++ < 3) evidence.examples.push({ address, kind });
    if (depth > 1 && row < depth)
      refuse(name, address, 'Grouped headings must be literal values.', comparison?.side);
    if (mode) {
      if (!formula) refuse(name, address, 'An error has no formula to compare.', comparison?.side);
      if (cell.F || !cell.f)
        refuse(name, address, 'This cell does not have an independent formula.', comparison?.side);
      if (row === 0)
        refuse(name, address, 'Comparison needs literal headers and keys.', comparison?.side);
      rows[row][col] = '=' + cell.f;
      mode.cells.add(formulaIndex(pos.r + 1, col));
      if (!restricted.has(col)) restricted.set(col, address);
    } else if (error || uncached) {
      markUnavailable(pos.r + 1);
      if (requiredValues && !restricted.has(col)) restricted.set(col, address);
      rows[row][col] = '';
    }
  }
  if (comparison && !mode) requireSavedValues(evidence, name, comparison.side);
  // Resolve keys and filters against the final names after grouped headings
  // have been joined. Keep at most one problematic address per column.
  return (headers: string[]) => {
    for (const [i, address] of restricted) {
      if (mode?.keys.has(headers[i]))
        refuse(name, address, 'Comparison needs literal headers and keys.', comparison?.side);
      if (requiredValues?.has(headers[i]))
        throw new ZaoWuError({
          code: 'DATA_READ_FAILED',
          message: 'A selected worksheet value is unavailable.',
          why: 'Cell ' + address + ' contains an error or a formula without a saved result.',
          fix: 'Correct the error or recalculate and save the workbook before selecting records.',
        });
    }
    if (evidence.formulas || evidence.errors) return evidence;
  };
}

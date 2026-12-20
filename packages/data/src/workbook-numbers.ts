import { decimalIdentity, ZaoWuError } from '@zaowu-labs/core';
import type { WorkBook } from 'xlsx';
import { maxRow, maxColumn, type WorksheetGrid } from './workbook-grid.js';
import { visitPart, worksheetXml } from './workbook-xml.js';

function invalid(sheet: string, address: string): never {
  throw new ZaoWuError({
    code: 'DATA_READ_FAILED',
    message: 'Cannot verify a worksheet cell.',
    why: `${sheet}!${address} has invalid numeric text or an ambiguous cell position.`,
    fix: 'Check the cell address and saved value. Store identifiers as text and recalculate formulas before saving.',
  });
}

// Keep SheetJS's compact spelling for ordinary numbers. A decimal which
// changed during conversion must reach keys, traces and statistics intact.
function storedNumber(text: string, value: unknown, sheet: string, address: string) {
  if (typeof value !== 'number' || Number.isNaN(value) || Number(text) !== value)
    return invalid(sheet, address);
  if (Number.isFinite(value) && String(value) === text) return value;
  const identity = decimalIdentity(text);
  if (identity === undefined) return invalid(sheet, address);
  return identity === decimalIdentity(String(value)) ? value : text;
}

// Visit the selected sheet in source order. Read only direct cell values,
// never formula bodies, rich text or extension data. No per-cell XML tree.
export function restoreWorksheetNumbers(
  book: WorkBook,
  index: number,
  grid: WorksheetGrid,
  displayValues = false
) {
  const { name, range, utils, rows } = grid;
  let row = -1,
    col = -1;
  let address = '',
    numeric = false,
    inRange = false;
  let value: string | undefined;
  let reading = false;

  function beginCell(ref: string | undefined, type: string | undefined) {
    if (ref !== undefined) {
      if (!/^[A-Z]{1,3}[1-9]\d{0,6}$/.test(ref)) invalid(name, '?');
      const pos = utils.decode_cell(ref);
      if (pos.r !== row) invalid(name, ref);
      col = pos.c;
    } else col++;
    if (col >= maxColumn) invalid(name, '?');
    address = ref ?? utils.encode_cell({ r: row, c: col });
    inRange = grid.registerCell(row, col, address);
    numeric = type === undefined || type === 'n';
    value = undefined;
  }

  function finishValue() {
    if (!value) return;
    const token = value.trim();
    const exact = storedNumber(token, grid.sheet[address]?.v, name, address);
    // Sparse values outside !ref are reported by projectCells with the
    // saved range and comparison side. Never write them into the grid.
    if (inRange && range && !displayValues && typeof exact === 'string')
      rows[row - range.s.r][col - range.s.c] = exact;
  }

  visitPart(worksheetXml(book, index), name, 'worksheet', {
    open(path, { r, t }) {
      if (reading) invalid(name, address);
      if (path[1] !== 'sheetData' || path[2] !== 'row') return;
      if (path.length === 3) {
        row = r === undefined ? row + 1 : Number(r) - 1;
        if (!Number.isInteger(row) || row < 0 || row >= maxRow) invalid(name, '?');
        col = -1;
      } else if (path[3] === 'c' && path.length === 4) beginCell(r, t);
      else if (path[3] === 'c' && path[4] === 'v' && path.length === 5 && numeric) {
        if (value !== undefined) invalid(name, address);
        reading = true;
        value = '';
      }
    },
    text(part) {
      if (reading) value += part;
    },
    close() {
      if (reading) {
        reading = false;
        finishValue();
      }
    },
  });
}

import { ZaoWuError } from '@zaowu-labs/core';
import type { WorkSheet, CellObject, utils as SheetUtils } from 'xlsx';
import { assertTableSize, dataTooLarge, MAX_DATA_ROWS } from './input-limits.js';
import type { DataReadOptions } from './contracts.js';

export const maxRow = 1_048_576;
export const maxColumn = 16_384;
type Utils = typeof SheetUtils;

// SheetJS uses zero-based cell indexes. Convert coordinates in one place,
// before applying any row filters, header projection or empty-row removal.
export function worksheetGrid(
  sheet: WorkSheet,
  name: string,
  utils: Utils,
  options: DataReadOptions
) {
  const depth = options.headerRows ?? 1;
  if (depth > MAX_DATA_ROWS + 1) throw dataTooLarge();
  const reference = sheet['!ref'];
  const range = reference ? utils.decode_range(reference) : undefined;
  const firstRow = range?.s.r ?? 0,
    firstColumn = range?.s.c ?? 0;
  const width = range ? range.e.c - firstColumn + 1 : 0;
  const height = range ? range.e.r - firstRow + 1 : 0;
  if (range) {
    if (
      ![width, height, firstRow, firstColumn].every(Number.isSafeInteger) ||
      width < 1 ||
      height < 1 ||
      firstRow < 0 ||
      firstColumn < 0
    )
      throw new ZaoWuError({
        code: 'DATA_READ_FAILED',
        message: 'Cannot read the worksheet range.',
        why: 'The saved range of ' + name + ' does not form a valid rectangle.',
        fix: 'Save a fresh workbook or export a rectangular selection to CSV.',
      });
    if (range.e.r >= maxRow || range.e.c >= maxColumn) throw dataTooLarge();
    assertTableSize(Math.max(0, height - depth), width, Math.min(depth, height));
  }

  const rows = range
    ? utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        raw: !options.displayValues,
        blankrows: true,
        defval: '',
      })
    : [];
  if (rows.length !== height)
    throw new ZaoWuError({
      code: 'DATA_READ_FAILED',
      message: 'Cannot preserve worksheet positions.',
      why: 'The number of rows returned for ' + name + ' differs from its saved range.',
      fix: 'Save a fresh copy with all rows included and retry.',
    });

  // A row can be a real observation even when all its projected values
  // are empty. Keep one flag per row across label expansion.
  const unavailable = new Uint8Array(height);
  // One byte per position, bounded by the rectangular table limit. Match
  // reader cells against the XML, even when their contents are nonnumeric.
  const saved = new Uint8Array(width * height);
  function slot(row: number, column: number) {
    if (!range || row < firstRow || column < firstColumn || row > range.e.r || column > range.e.c)
      return -1;
    return (row - firstRow) * width + column - firstColumn;
  }
  function registerCell(row: number, column: number, address: string) {
    const i = slot(row, column);
    if (i < 0) return false;
    if (saved[i])
      throw new ZaoWuError({
        code: 'DATA_READ_FAILED',
        message: 'Duplicate worksheet cell.',
        why: `${name}!${address} occurs more than once in the saved worksheet.`,
        fix: 'Remove the duplicate cell definition or export a fresh XLSX copy.',
      });
    saved[i] = 1;
    return true;
  }
  const merges = sheet['!merges'] ?? [];
  const header =
    depth === 1 && range
      ? merges.find(
          ({ s, e }) =>
            s.r === firstRow &&
            s.c >= firstColumn &&
            s.c <= range.e.c &&
            e.r >= s.r &&
            e.c >= s.c &&
            e.r < maxRow &&
            e.c < maxColumn &&
            (e.r > s.r || e.c > s.c)
        )
      : undefined;
  function cellAt(row: number, column: number): CellObject | undefined {
    return sheet[utils.encode_cell({ r: row - 1, c: column - 1 })];
  }
  const hasStoredValue = (row: number, column: number) => {
    const cell = cellAt(row, column);
    return !!cell && (cell.f !== undefined || !!cell.F || (cell.v != null && cell.v !== ''));
  };
  return {
    sheet,
    name,
    utils,
    range,
    width,
    depth,
    rows,
    merges,
    hasStoredValue,
    registerCell,
    hasSource(row: number, column: number) {
      return saved[slot(row, column)] === 1;
    },
    markUnavailable(physicalRow: number) {
      unavailable[physicalRow - firstRow - 1] = 1;
    },
    hasUnavailableCell(physicalRow: number) {
      return unavailable[physicalRow - firstRow - 1] === 1;
    },
    cellAt,
    column: firstColumn + 1,
    firstDataRow: firstRow + depth + 1,
    mergedHeader: header ? utils.encode_range(header) : undefined,
  };
}
export type WorksheetGrid = ReturnType<typeof worksheetGrid>;

// Materialize the entire rectangle, including sparse trailing cells.
// Stored date serials remain available even when number formats are loaded.
export function normalizedGrid(grid: WorksheetGrid, displayValues = false) {
  const { width, rows, cellAt, firstDataRow, depth, column } = grid;
  let trimmedCellCount = 0;
  const normalized = rows.map((row, r) =>
    Array.from({ length: width }, (_, c) => {
      const value = row[c] ?? '';
      const stored =
        !displayValues && value instanceof Date
          ? (cellAt(firstDataRow - depth + r, column + c)?.v ?? '')
          : value;
      const text = String(stored),
        trimmed = text.trim();
      if (text !== trimmed) trimmedCellCount++;
      return r === 0 && depth === 1 ? text : trimmed;
    })
  );
  return { normalized, trimmedCellCount };
}

import { projectWorksheet } from './workbook-merges.js';
import { projectCells } from './workbook-evidence.js';
import { normalizedGrid } from './workbook-grid.js';
import { withWorkbook } from './workbook-reader.js';
import { readDataFile } from './input-limits.js';
import { decimalIdentity, ZaoWuError } from '@zaowu-labs/core';
import type { DataTable, DataReadOptions, DataSheetsResult } from './contracts.js';
import { worksheetHeaders } from './workbook-headers.js';
import { assertSupportedDataFile, type TableReadContext } from './source.js';

// 1900-system day 60 is Excel's fictitious leap day. Time-only formats
// and literal text do not establish a calendar date.
function workbookDay(source: string, format: unknown, epoch1904: boolean) {
  const value = Number(source);
  if (typeof format !== 'string' || !Number.isFinite(value)) return;
  const mask = format.replace(/"[^"]*"|\\.|\[[^\]]*\]|[_*]./g, '').split(';')[0];
  if (!/[yd]/i.test(mask)) return;
  let day = Math.floor(value);
  // A fraction just below midnight can round to tomorrow. Read the
  // integer part directly in that case, without expanding large exponents.
  if (Number.isInteger(value) && source !== String(value)) {
    const identity = decimalIdentity(source);
    if (!identity || identity.startsWith('-')) return;
    const [digits, power] = identity.split('e');
    const length = digits.length + Number(power ?? 0);
    if (length > 7) return;
    day = length <= 0 ? 0 : Number(digits.padEnd(length, '0').slice(0, length));
  }
  if (day < (epoch1904 ? 0 : 1) || day > 2958465 || (!epoch1904 && day === 60)) return;
  const date = epoch1904
    ? Date.UTC(1904, 0, 1) + day * 86400000
    : Date.UTC(1899, 11, 31) + (day > 60 ? day - 1 : day) * 86400000;
  const result = new Date(date);
  return result.getUTCFullYear() <= 9999 ? result.toISOString().slice(0, 10) : undefined;
}

export async function readWorkbookTable(
  filePath: string,
  options: DataReadOptions,
  context: TableReadContext = {}
): Promise<DataTable> {
  const { calendar, locations, comparison, selection: columns } = context;
  return withWorkbook(filePath, ({ names, open }) => {
    if (!names.length) {
      throw new ZaoWuError({
        code: 'DATA_SHEET_NOT_FOUND',
        message: 'XLSX sheet was not found.',
        why: `The workbook \`${filePath}\` contains no sheets.`,
        fix: 'Ensure the spreadsheet has at least one visible worksheet.',
      });
    }

    const firstSheetName = names[0];
    const requestedSheet = options.sheet ?? '';
    const sheetName = names.includes(requestedSheet)
      ? requestedSheet
      : requestedSheet.trim() || firstSheetName;

    if (!names.includes(sheetName)) {
      throw new ZaoWuError({
        code: 'DATA_SHEET_NOT_FOUND',
        message: 'XLSX sheet was not found.',
        why: `ZaoWu could not find a sheet named \`${options.sheet}\` in \`${filePath}\`.`,
        fix: `Use one of: ${names.join(', ') || 'no sheets available'}.`,
      });
    }

    const { grid, epoch1904 } = open(
      names.indexOf(sheetName),
      options,
      !!calendar && !options.displayValues
    );
    if (comparison) comparison.firstColumn = grid.column;
    const finishEvidence = projectCells(grid, context);
    const { normalized, trimmedCellCount } = normalizedGrid(grid, options.displayValues);
    const heading = worksheetHeaders(normalized, grid, comparison);
    const { headers } = heading;
    const cellEvidence = finishEvidence(headers);
    const projected = projectWorksheet(normalized, headers, grid, columns, comparison?.side);
    // Keep the original stored values for grouping, duplicates and numeric
    // comparisons. Only the daily trend consumes the calendar projection.
    const dateIndex = calendar ? headers.indexOf(calendar.column) : -1;
    const dataRows: string[][] = [];
    projected.rows.forEach((row, i) => {
      const physicalRow = grid.firstDataRow + i;
      if (!row.some(Boolean) && !grid.hasUnavailableCell(physicalRow)) return;
      if (calendar && dateIndex >= 0 && !options.displayValues) {
        const cell = grid.cellAt(physicalRow, grid.column + dateIndex);
        if (cell?.t === 'n' && typeof cell.v === 'number') {
          const day = workbookDay(row[dateIndex], cell.z, epoch1904);
          if (day) calendar.days.set(dataRows.length + 1, day);
        }
      }
      locations?.push({ kind: 'sheet', row: physicalRow, column: grid.column });
      dataRows.push(row);
    });

    return {
      filePath,
      format: 'xlsx',
      sheetName,
      cellMode: options.displayValues ? 'display' : 'stored',
      ...(projected.mergedCells ? { mergedCells: projected.mergedCells } : {}),
      ...(cellEvidence ? { cellEvidence } : {}),
      delimiter: ',',
      ...heading,
      ...(grid.mergedHeader ? { mergedHeader: grid.mergedHeader } : {}),
      rows: dataRows,
      emptyLineCount: projected.rows.length - dataRows.length,
      trimmedCellCount,
    };
  });
}

export const listSheets = async (filePath: string): Promise<DataSheetsResult> => {
  const source = assertSupportedDataFile(filePath);

  if (source.format === 'xlsx') {
    return withWorkbook(filePath, ({ names }) => ({
      schemaVersion: 1,
      status: 'ok',
      filePath,
      sheets: names,
    }));
  }

  await readDataFile(filePath);

  return {
    schemaVersion: 1,
    status: 'ok',
    filePath,
    sheets: ['default'],
  };
};

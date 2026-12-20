import type { SourceLocation } from './source-location.js';

export function formatSourceLocation(l: SourceLocation) {
  return l.kind === 'table'
    ? (l.page ? 'page ' + l.page + ' · ' : '') +
        (l.line ? 'line ' + l.line + ' · ' : '') +
        'table ' +
        l.table +
        ' · row ' +
        l.row +
        (l.column ? ' · column ' + l.column : '')
    : l.kind === 'sheet'
      ? 'sheet row ' + l.row + (l.column ? ' · ' + cellAddress(l.row, l.column) : '')
      : l.kind === 'json'
        ? l.index === null
          ? 'JSON root'
          : 'JSON /' + l.index
        : l.end === l.start
          ? 'line ' + l.start
          : 'lines ' + l.start + '–' + l.end;
}

export function cellAddress(row: number, column: number) {
  if (!Number.isSafeInteger(column) || column < 1 || !Number.isSafeInteger(row) || row < 1)
    throw new RangeError('Worksheet positions must be positive integers.');
  let letters = '';
  for (let i = column; i > 0; i = Math.floor((i - 1) / 26))
    letters = String.fromCharCode(65 + ((i - 1) % 26)) + letters;
  return letters + row;
}

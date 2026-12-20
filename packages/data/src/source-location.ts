import type { AnalysisGrid, DocumentTableSource } from './contracts.js';
export type SourceLocation =
  | { kind: 'lines'; start: number; end: number }
  | { kind: 'table'; table: number; row: number; column?: number; page?: number; line?: number }
  | { kind: 'sheet'; row: number; column?: number }
  | { kind: 'json'; index: number | null };

export function sourceLocation(
  format: AnalysisGrid['format'],
  locations: SourceLocation[],
  record: number,
  source?: DocumentTableSource,
  column?: number
): SourceLocation {
  if (!source) {
    if (format === 'json') return locations[0] ?? { kind: 'json', index: record - 1 };
    const origin = locations[record - 1];
    if (origin.kind !== 'sheet') return origin;
    // The internal row anchor is the left edge of the used range. Only
    // attribute a specific cell when the caller identifies the field.
    return column === undefined
      ? { kind: 'sheet', row: origin.row }
      : { kind: 'sheet', row: origin.row, column: (origin.column ?? 1) + column - 1 };
  }
  const segment = source?.segments?.find(
    (part) => record >= part.firstRecord && record < part.firstRecord + part.rowCount
  );
  return {
    kind: 'table',
    table: segment?.number ?? source.number,
    row: record - (segment?.firstRecord ?? 1) + 1 + (source.headerRows ?? 1),
    ...(source.page ? { page: segment?.page ?? source.page } : {}),
    ...(source.line ? { line: source.line + (source.headerRows ?? 1) + record } : {}),
    ...(column !== undefined ? { column } : {}),
  };
}

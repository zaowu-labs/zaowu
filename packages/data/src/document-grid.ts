import { resolveTableHeaders, ZaoWuError } from '@zaowu-labs/core';
import { assertTableSize } from './input-limits.js';
import type { AnalysisGrid, DocumentTableSource } from './contracts.js';

function validSegments(source: DocumentTableSource, rows: number) {
  const { segments, page } = source;
  if (segments === undefined) return true;
  if (
    source.format !== 'pdf' ||
    page === undefined ||
    !Array.isArray(segments) ||
    segments.length < 2 ||
    segments.length > 200
  )
    return false;
  let offset = 1;
  for (const [i, part] of segments.entries()) {
    if (
      !part ||
      part.number !== source.number + i ||
      part.number > 200 ||
      part.page !== page + i ||
      !Number.isSafeInteger(part.page) ||
      part.firstRecord !== offset ||
      !Number.isSafeInteger(part.rowCount) ||
      part.rowCount < 1 ||
      (part.inferred !== undefined && part.inferred !== true)
    )
      return false;
    offset += part.rowCount;
  }
  return offset === rows + 1 && segments.some((part) => part.inferred) === Boolean(source.inferred);
}

export function documentGrid(
  grid: Pick<AnalysisGrid, 'filePath' | 'headers' | 'rows' | 'mergedCells'>,
  source: DocumentTableSource,
  projectedColumn?: string,
  side?: 'baseline' | 'revision'
) {
  assertTableSize(grid.rows.length, grid.headers.length);
  const validIndex = (value: number) => Number.isSafeInteger(value) && value > 0;
  if (
    !validIndex(source.number) ||
    (source.headerRows !== undefined &&
      (!validIndex(source.headerRows) || source.headerRows < 2 || source.headerRows > 500000)) ||
    !Number.isSafeInteger((source.headerRows ?? 1) + grid.rows.length) ||
    !validSegments(source, grid.rows.length) ||
    (source.page !== undefined && (source.format !== 'pdf' || !validIndex(source.page))) ||
    (source.line !== undefined &&
      (source.format !== 'markdown' ||
        !validIndex(source.line) ||
        !validIndex(source.line + (source.headerRows ?? 1) + grid.rows.length))) ||
    (source.filledColumn !== undefined &&
      (!source.filledColumn.trim() || source.filledColumn !== projectedColumn))
  )
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Invalid source information for the selected table.',
      why: 'The document position or projected column is inconsistent.',
      fix: 'Pass one-based table and source coordinates and use the selected label header for filledColumn.',
    });
  const { headers, headerAdjustments } = resolveTableHeaders(grid.headers);
  const problem = headerAdjustments?.[0];
  const short = grid.rows.findIndex((row) => row.length !== headers.length);
  if (!headers.length || problem || short !== -1) {
    const problemAt = problem
      ? `column ${problem.column} ${problem.reason === 'blank' ? 'is blank' : 'repeats column ' + problem.keptColumn}`
      : !headers.length
        ? 'has no columns'
        : `data row ${short + 1} does not match the heading width`;
    const flag = side === 'revision' ? '--against-header-rows' : '--header-rows';
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message:
        'Cannot map the document table to named columns' + (side ? ' in the ' + side : '') + '.',
      why: `Table ${source.number} · ${problemAt}. Analysis requires unique nonempty headers and a rectangular table.`,
      fix: `Check zw doc tables <file> --json. For grouped headings try ${flag} 2 or choose a table with unique headers.`,
    });
  }
  const rows = grid.rows.map((row) => row.map((cell) => cell.trim()));
  return {
    table: {
      filePath: grid.filePath,
      headers,
      rows,
      ...(grid.mergedCells ? { mergedCells: grid.mergedCells } : {}),
      format: 'table' as const,
    },
    documentTable: {
      ...source,
      ...(source.segments ? { segments: source.segments.map((part) => ({ ...part })) } : {}),
    },
  };
}

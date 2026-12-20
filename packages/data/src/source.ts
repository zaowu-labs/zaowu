import type { DataTable, TableSourceInfo } from './contracts.js';
import path from 'node:path';
import { ZaoWuError } from '@zaowu-labs/core';

export const assertSupportedDataFile = (
  filePath: string
): { format: DataTable['format']; delimiter: ',' | '\t' } => {
  const extension = path.extname(filePath).toLowerCase();

  if (extension === '.csv') {
    return {
      format: 'csv',
      delimiter: ',',
    };
  }

  if (extension === '.tsv') {
    return {
      format: 'tsv',
      delimiter: '\t',
    };
  }

  if (extension === '.xlsx') {
    return {
      format: 'xlsx',
      delimiter: ',',
    };
  }

  if (extension === '.jsonl' || extension === '.ndjson') return { format: 'jsonl', delimiter: ',' };

  if (extension === '.json') {
    return {
      format: 'json',
      delimiter: ',',
    };
  }

  throw new ZaoWuError({
    code: 'DATA_FORMAT_UNSUPPORTED',
    message: 'Data format is not supported yet.',
    why: `ZaoWu can read CSV, TSV, XLSX, JSON and JSON Lines files. It cannot parse \`${extension || 'unknown'}\` files yet.`,
    fix: 'Export the data as `.csv`, `.tsv`, `.xlsx`, `.json` or `.jsonl`, or add a parser inside `packages/data` before using this format.',
  });
};

export interface TableReadContext {
  limit?: number;
  requiredValues?: ReadonlySet<string>;
  selection?: import('@zaowu-labs/core').ColumnSelection;
  calendar?: { column: string; days: Map<number, string> };
  locations?: import('./source-location.js').SourceLocation[];
  comparison?: {
    side: 'baseline' | 'revision';
    firstColumn: number;
    jsonTypes?: boolean;
    formulas?: { keys: ReadonlySet<string>; cells: Set<number> };
  };
}

// Share source metadata across inspection, sampling, analysis and export.
// Only inspection includes the raw multi-row heading grid.
export function tableSourceInfo(table: TableSourceInfo): TableSourceInfo {
  return {
    ...(table.headerAdjustments ? { headerAdjustments: table.headerAdjustments } : {}),
    sheetName: table.sheetName,
    cellMode: table.cellMode,
    ...(table.mergedHeader ? { mergedHeader: table.mergedHeader } : {}),
    ...(table.headerRows ? { headerRows: table.headerRows } : {}),
    ...(table.cellEvidence ? { cellEvidence: table.cellEvidence } : {}),
  };
}

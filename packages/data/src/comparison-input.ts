import { jsonIdentity } from './json-comparison.js';
import type { comparisonMapping } from './comparison-mapping.js';
import { formulaIndex } from './workbook-evidence.js';
import { indexByKey, invalidKey } from './comparison-key.js';
import type { AnalysisGrid, DataReadOptions, DocumentTableSource } from './contracts.js';
import { documentGrid } from './document-grid.js';
import { readTable } from './read-table.js';
import { sourceLocation, type SourceLocation } from './source-location.js';

export type ComparisonInput =
  | { filePath: string; sheet?: string; headerRows?: number; fillMerged?: string }
  | {
      filePath: string;
      headers: string[];
      rows: string[][];
      mergedCells?: AnalysisGrid['mergedCells'];
      documentTable: DocumentTableSource;
    };
export interface ComparedSource {
  filePath: string;
  format: AnalysisGrid['format'];
  records: number;
  sheetName?: string;
  headerRows?: number;
  mergedHeader?: string;
  mergedCells?: AnalysisGrid['mergedCells'];
  cellEvidence?: AnalysisGrid['cellEvidence'];
  documentTable?: DocumentTableSource;
}
export interface RecordPosition {
  record: number;
  location: SourceLocation;
}
type Side = 'baseline' | 'revision';

export async function comparisonInput(
  input: ComparisonInput,
  side: Side,
  keys: string[],
  mapping: ReturnType<typeof comparisonMapping>,
  { formulas, jsonTypes }: { formulas: boolean; jsonTypes: boolean }
) {
  const comparison = {
    side,
    firstColumn: 1,
    jsonTypes,
    formulas: formulas ? { keys: new Set(keys), cells: new Set<number>() } : undefined,
  };
  const locations: SourceLocation[] = [];
  let table: AnalysisGrid, source: DocumentTableSource | undefined;
  const fill = 'documentTable' in input ? input.documentTable.filledColumn : input.fillMerged;
  if (fill !== undefined && (keys.length < 2 || !keys.includes(fill)))
    invalidKey(side, 'A projected label must be part of a composite key.');
  if ('documentTable' in input) {
    const grid = documentGrid(input, input.documentTable, fill, side);
    table = grid.table;
    source = grid.documentTable;
  } else {
    const options: DataReadOptions = { sheet: input.sheet, headerRows: input.headerRows };
    table = await readTable(input.filePath, options, {
      locations,
      comparison,
      selection: { keys, fill },
    });
  }
  const { rows, headers, filePath, format, sheetName } = table;
  if (headers.some((h) => h.length > 256))
    invalidKey(side, 'A header exceeds the 256-character limit.');
  const columns = new Map(headers.map((h, i) => [h, i]));
  mapping.validate(side, columns);
  const locate = (i: number) => sourceLocation(format, locations, i + 1, source);
  const { records, keyAt } = indexByKey(side, keys, columns, rows, locate, jsonTypes);
  const info: ComparedSource = {
    filePath,
    format,
    records: rows.length,
    ...(sheetName ? { sheetName } : {}),
    ...(table.mergedHeader ? { mergedHeader: table.mergedHeader } : {}),
    ...(table.headerRows ? { headerRows: table.headerRows } : {}),
    ...(table.mergedCells ? { mergedCells: table.mergedCells } : {}),
    ...(table.cellEvidence ? { cellEvidence: table.cellEvidence } : {}),
    ...(source ? { documentTable: source } : {}),
  };
  const position = (i: number): RecordPosition => ({
    record: i + 1,
    location: locate(i),
  });
  function isFormula(i: number, column: number) {
    const location = locations[i];
    return (
      location?.kind === 'sheet' &&
      !!comparison.formulas?.cells.has(formulaIndex(location.row, column))
    );
  }
  return {
    info,
    columns,
    records,
    identity: (i: number) => (jsonTypes ? jsonIdentity(keyAt(i)) : { key: keyAt(i) }),
    rows,
    position,
    isFormula,
    firstColumn: comparison.firstColumn,
  };
}

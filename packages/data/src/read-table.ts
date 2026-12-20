import type { DataReadOptions, DataTable } from './contracts.js';
import { normalizeHeaders } from './header-names.js';
import type { PipedTable } from './pipe.js';
import { assertSupportedDataFile, type TableReadContext } from './source.js';
import { ZaoWuError, stripUtf8Bom } from '@zaowu-labs/core';
import { readDataText, assertTableSize } from './input-limits.js';
import { readJsonRecords } from './json-records.js';
import { readWorkbookTable } from './workbook.js';
import { parseCsvRecords, parseTsvRecords } from './delimited.js';

export const loadDataTable = (
  filePath: string,
  options: DataReadOptions = {}
): Promise<DataTable> => readTable(filePath, options);

export const readTable = async (
  input: string | PipedTable,
  options: DataReadOptions,
  context: TableReadContext = {}
): Promise<DataTable> => {
  try {
    return await parseTable(input, options, context);
  } catch (error) {
    if (!(error instanceof ZaoWuError) || error.code !== 'DATA_READ_FAILED' || !error.why)
      throw error;
    // A field or cell address can be identical in the two inputs. Include
    // the offending path once, keeping cell values out of diagnostics.
    const path = typeof input === 'string' ? input : '<stdin>';
    const label = JSON.stringify(path);
    const identified = error.why.includes(label) || error.why.includes('`' + path + '`');
    const where = context.comparison ? context.comparison.side + ' · ' : '';
    throw new ZaoWuError({
      code: error.code,
      message: error.message,
      fix: error.fix,
      exitCode: error.exitCode,
      why: where + (identified ? '' : label + ' · ') + error.why,
    });
  }
};

async function parseTable(
  input: string | PipedTable,
  options: DataReadOptions,
  context: TableReadContext
): Promise<DataTable> {
  const { limit = Infinity, locations, comparison } = context;
  const filePath = typeof input === 'string' ? input : '<stdin>';
  const source: ReturnType<typeof assertSupportedDataFile> =
    typeof input === 'string'
      ? assertSupportedDataFile(filePath)
      : { format: input.format, delimiter: input.format === 'tsv' ? '\t' : ',' };
  if (
    options.headerRows !== undefined &&
    (source.format !== 'xlsx' ||
      !Number.isSafeInteger(options.headerRows) ||
      options.headerRows < 1)
  )
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Cannot select worksheet headings.',
      why: 'Only an XLSX worksheet accepts a positive header row count in the table reader.',
      fix: 'Use --header-rows 2 with a workbook or remove the option for this input.',
    });
  if (context.selection?.fill !== undefined && source.format !== 'xlsx')
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Cannot repeat a label in this input.',
      why: 'Only worksheets and document tables carry merge information.',
      fix: 'Pass a workbook, select a document with --table or omit --fill-merged.',
    });
  if (options.displayValues && source.format !== 'xlsx')
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Formatted cells require an XLSX workbook.',
      why: 'Only XLSX inputs carry worksheet number formats.',
      fix: 'Remove --display-values for this input.',
    });
  if (options.sheet !== undefined && source.format !== 'xlsx')
    throw new ZaoWuError({
      code: 'DATA_SHEET_NOT_FOUND',
      message: 'Sheet selection requires an XLSX workbook.',
      why: 'CSV, TSV, JSON and JSON Lines inputs have a single table; a named sheet selector would be ignored.',
      fix: 'Remove --sheet for this input, or select a worksheet in an XLSX workbook.',
    });

  if (source.format === 'json' || source.format === 'jsonl') {
    const content =
      typeof input === 'string' ? await readDataText(filePath, source.format) : input.content;
    const { rows, sourceKeys, emptyLineCount } = readJsonRecords(content, source.format, context);
    return {
      filePath,
      format: source.format,
      delimiter: ',',
      ...normalizeHeaders(sourceKeys, comparison),
      rows,
      emptyLineCount,
      trimmedCellCount: 0,
    };
  }

  if (source.format === 'xlsx') return readWorkbookTable(filePath, options, context);
  const content = stripUtf8Bom(
    typeof input === 'string' ? await readDataText(filePath, source.format) : input.content
  );

  const { records, emptyLineCount, width } =
    source.delimiter === ','
      ? parseCsvRecords(content, limit, locations)
      : parseTsvRecords(content, limit, locations);
  const parsedHeaders = records[0] ?? { values: [], trimmedCells: 0 };
  const parsedRows = records.slice(1);
  assertTableSize(Math.max(0, records.length - 1), width);
  const trimmedCellCount =
    parsedHeaders.trimmedCells +
    parsedRows.reduce((count, parsedLine) => count + parsedLine.trimmedCells, 0);

  return {
    filePath,
    format: source.format,
    delimiter: source.delimiter,
    ...normalizeHeaders(
      Array.from({ length: width }, (_, i) => parsedHeaders.values[i] ?? ''),
      comparison
    ),
    rows: parsedRows.map((row) => row.values),
    emptyLineCount,
    trimmedCellCount,
  };
}

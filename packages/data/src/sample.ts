import { tableSourceInfo } from './source.js';
import type { DataReadOptions, DataSampleResult } from './contracts.js';
import { readTable } from './read-table.js';

export const sampleData = async (
  filePath: string,
  options: DataReadOptions & { rows?: number } = {}
): Promise<DataSampleResult> => {
  const requestedRows = options.rows ?? 5;
  const rowCount =
    Number.isFinite(requestedRows) && requestedRows > 0 ? Math.floor(requestedRows) : 5;
  const table = await readTable(filePath, options, { limit: rowCount });
  const rows = table.rows
    .slice(0, rowCount)
    .map((row) =>
      Object.fromEntries(table.headers.map((header, index) => [header, row[index] ?? '']))
    );

  return {
    schemaVersion: 1,
    status: 'ok',
    filePath,
    ...tableSourceInfo(table),
    rowCount: rows.length,
    columns: table.headers,
    rows,
  };
};

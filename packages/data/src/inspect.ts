import { tableSourceInfo } from './source.js';
import type { DataTable, DataReadOptions, DataInspectResult } from './contracts.js';
import { loadDataTable } from './read-table.js';

export const getMissingByColumn = (
  table: Pick<DataTable, 'headers' | 'rows'>
): Record<string, number> => {
  return Object.fromEntries(
    table.headers.map((header, index) => {
      let missing = 0;
      for (const row of table.rows) if (!row[index]) missing++;
      return [header, missing];
    })
  );
};

export const inspectData = async (
  filePath: string,
  options: DataReadOptions = {}
): Promise<DataInspectResult> => {
  const table = await loadDataTable(filePath, options);

  return {
    schemaVersion: 1,
    status: 'ok',
    filePath,
    ...tableSourceInfo(table),
    ...(table.headerGrid ? { headerGrid: table.headerGrid } : {}),
    rowCount: table.rows.length,
    columnCount: table.headers.length,
    columns: table.headers,
    missingByColumn: getMissingByColumn(table),
  };
};

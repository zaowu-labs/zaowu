import { tableSourceInfo } from './source.js';
import type {
  DataColumnSchema,
  DataTable,
  DataReadOptions,
  DataSchemaResult,
} from './contracts.js';
import { parseQuantity } from './quantity.js';
import { loadDataTable } from './read-table.js';

const isBoolean = (value: string): boolean => ['true', 'false'].includes(value.toLowerCase());

const isValidCalendarDate = (year: number, month: number, day: number): boolean => {
  if (month < 1 || month > 12 || day < 1) {
    return false;
  }

  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
};

const isDateLike = (value: string): boolean => {
  const trimmed = value.trim();

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    return isValidCalendarDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (slashMatch) {
    return isValidCalendarDate(Number(slashMatch[3]), Number(slashMatch[1]), Number(slashMatch[2]));
  }

  return false;
};

const isPercentLike = (value: string): boolean => {
  const trimmed = value.trim();

  return /^[-+]?(?:\d+(?:\.\d+)?|\.\d+)%$/.test(trimmed);
};

const isCurrencyLike = (value: string): boolean => {
  const amount = value.replace(
    /^(?:[$€£¥]|USD|EUR|GBP|CNY|JPY)\s*|\s*(?:USD|EUR|GBP|CNY|JPY)$/i,
    ''
  );
  return amount !== value && /^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(amount);
};

const getValueType = (value: string): Exclude<DataColumnSchema['type'], 'empty' | 'mixed'> => {
  if (typeof parseQuantity(value) === 'number') {
    return 'number';
  }

  if (isBoolean(value)) {
    return 'boolean';
  }

  if (isDateLike(value)) {
    return 'date';
  }

  if (isPercentLike(value)) {
    return 'percent';
  }

  if (isCurrencyLike(value)) {
    return 'currency';
  }

  return 'string';
};

const profileColumn = (table: DataTable, column: string, index: number): DataColumnSchema => {
  const examples = new Set<string>();
  let type: DataColumnSchema['type'] = 'empty';
  let nullable = false;

  for (const row of table.rows) {
    const value = row[index];
    if (!value) {
      nullable = true;
    } else if (!examples.has(value)) {
      if (examples.size < 3) examples.add(value);
      if (type !== 'mixed') {
        const next = getValueType(value);
        type = type === 'empty' || type === next ? next : 'mixed';
      }
    }
    // All three reported properties are final at this point.
    if (type === 'mixed' && nullable && examples.size === 3) break;
  }
  return { column, index, type, nullable, examples: [...examples] };
};

export const inferDataSchema = async (
  filePath: string,
  options: DataReadOptions = {}
): Promise<DataSchemaResult> => {
  const table = await loadDataTable(filePath, options);

  return {
    schemaVersion: 1,
    status: 'ok',
    filePath,
    ...tableSourceInfo(table),
    columns: table.headers.map((header, index) => profileColumn(table, header, index)),
  };
};

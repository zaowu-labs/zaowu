import { jsonKeyType } from './json-comparison.js';
import { ZaoWuError } from '@zaowu-labs/core';
import { MAX_DATA_COLUMNS } from './input-limits.js';
import { formatSourceLocation } from './location-output.js';
import type { SourceLocation } from './source-location.js';

export type ComparisonKey = string | readonly string[];

export function comparisonKeyColumns(key: ComparisonKey): string[] {
  const names = typeof key === 'string' ? [key] : key;
  if (
    !Array.isArray(names) ||
    !names.length ||
    names.length > MAX_DATA_COLUMNS ||
    names.some((name) => typeof name !== 'string' || !name.trim() || name.trim().length > 256)
  )
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Choose key columns for comparison.',
      why: 'Each record needs a stable identifier. Each selected header must contain 1 to 256 characters.',
      fix: 'Use --key id or repeat --key for each part, for example --key device --key run.',
    });
  const columns = names.map((name) => name.trim());
  if (new Set(columns).size !== columns.length)
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Repeated key column.',
      why: 'Selecting the same header twice cannot distinguish records.',
      fix: 'Use each --key header once, in the desired order.',
    });
  return columns;
}

export function invalidKey(side: 'baseline' | 'revision', why: string): never {
  throw new ZaoWuError({
    code: 'OPTION_VALUE_INVALID',
    message: 'Cannot match records in the ' + side + '.',
    why,
    fix: 'Check the headers and blank keys. For repeated identifiers, add another column with --key to make each combination unique.',
  });
}

// Store a collision-free lookup token internally. Read component values
// from the selected row for output, never by splitting the token.
export function indexByKey(
  side: 'baseline' | 'revision',
  keys: string[],
  columns: Map<string, number>,
  rows: string[][],
  locate: (index: number) => SourceLocation,
  jsonTypes = false
) {
  const indexes = keys.map((key, i) => {
    const index = columns.get(key);
    return index ?? invalidKey(side, `The selected key column is missing (component ${i + 1}).`);
  });
  const records = new Map<string, number>();
  const where = (i: number) => formatSourceLocation(locate(i));
  const keyAt = (i: number): ComparisonKey =>
    indexes.length === 1 ? (rows[i][indexes[0]] ?? '') : indexes.map((column) => rows[i][column]);
  for (let i = 0; i < rows.length; i++) {
    const parts = keyAt(i);
    const missing =
      typeof parts === 'string' ? (parts ? -1 : 0) : parts.findIndex((value) => !value);
    if (missing >= 0)
      invalidKey(side, `Record ${i + 1} has a blank key (component ${missing + 1}, ${where(i)}).`);
    if (jsonTypes) {
      const invalid = (typeof parts === 'string' ? [parts] : parts).findIndex(
        (token) => !jsonKeyType(token)
      );
      if (invalid >= 0)
        invalidKey(
          side,
          `Record ${i + 1} needs a nonblank JSON string, number or boolean key (component ${invalid + 1}, ${where(i)}).`
        );
    }
    const token = typeof parts === 'string' ? parts : JSON.stringify(parts);
    const prior = records.get(token);
    if (prior !== undefined)
      invalidKey(
        side,
        `Records ${prior + 1} and ${i + 1} have the same key (${where(prior)} and ${where(i)}).`
      );
    records.set(token, i);
  }
  return { records, keyAt };
}

import type { JsonKeyType } from './json-comparison.js';
import { textDifference, type TextDifference } from '@zaowu-labs/core';
import type { ComparisonKey } from './comparison-key.js';
import type { ComparisonInput, RecordPosition } from './comparison-input.js';
import {
  comparisonRecords,
  type ComparisonCounts,
  type ComparisonStart,
  type CellChange,
  type ComparisonOptions,
} from './comparison-records.js';

interface KeyExample<K extends ComparisonKey> {
  key: K;
  keyTruncated?: true;
  keyTypes?: JsonKeyType[];
}
interface ChangedRow<K extends ComparisonKey> extends KeyExample<K> {
  before: RecordPosition;
  after: RecordPosition;
  cells: (CellChange & { truncated?: true; difference?: TextDifference })[];
  omittedCells: number;
}
export interface DataCompareResult<K extends ComparisonKey = string> extends Omit<
  ComparisonStart<K>,
  'type' | 'layout'
> {
  schemaVersion: 1;
  status: 'ok';
  identical: boolean;
  counts: ComparisonCounts;
  examples: {
    added: (KeyExample<K> & RecordPosition)[];
    removed: (KeyExample<K> & RecordPosition)[];
    changed: ChangedRow<K>[];
  };
}
const exampleLimit = 10,
  cellLimit = 5;
const clip = (value: string) =>
  value.length <= 160 ? value : value.slice(0, 160).replace(/[\uD800-\uDBFF]$/u, '');
function describe({ key: value, keyTypes }: KeyExample<ComparisonKey>): KeyExample<ComparisonKey> {
  const types = keyTypes ? { keyTypes } : {};
  if (typeof value !== 'string') {
    const key = value.map(clip);
    return {
      key,
      ...types,
      ...(key.some((part, i) => part !== value[i]) ? { keyTruncated: true as const } : {}),
    };
  }
  const key = clip(value);
  return { key, ...types, ...(key === value ? {} : { keyTruncated: true as const }) };
}

function preview(cell: CellChange) {
  const before = clip(cell.before),
    after = clip(cell.after);
  if (cell.before === before && cell.after === after) return cell;
  const difference = textDifference(cell.before, cell.after);
  return {
    ...cell,
    before,
    after,
    truncated: true as const,
    ...(difference ? { difference } : {}),
  };
}

// The regular report retains bounded examples. Both output modes use the
// same key matching, coordinates, formula semantics and totals.
export function compareData(
  baseline: ComparisonInput,
  revision: ComparisonInput,
  key: string,
  options?: ComparisonOptions
): Promise<DataCompareResult>;
export function compareData(
  baseline: ComparisonInput,
  revision: ComparisonInput,
  key: ComparisonKey,
  options?: ComparisonOptions
): Promise<DataCompareResult<ComparisonKey>>;
export async function compareData(
  baseline: ComparisonInput,
  revision: ComparisonInput,
  key: ComparisonKey,
  options: ComparisonOptions = {}
): Promise<DataCompareResult<ComparisonKey>> {
  const records = await comparisonRecords(baseline, revision, key, options);
  const examples: DataCompareResult<ComparisonKey>['examples'] = {
    added: [],
    removed: [],
    changed: [],
  };
  let start: ComparisonStart<ComparisonKey> | undefined;
  for (const item of records) {
    switch (item.type) {
      case 'start':
        start = item;
        break;
      case 'added':
      case 'removed':
        if (examples[item.type].length < exampleLimit)
          examples[item.type].push({
            ...describe(item),
            record: item.record,
            location: item.location,
          });
        break;
      case 'changed':
        if (examples.changed.length < exampleLimit)
          examples.changed.push({
            ...describe(item),
            before: item.before,
            after: item.after,
            cells: item.cells.slice(0, cellLimit).map(preview),
            omittedCells: Math.max(0, item.cells.length - cellLimit),
          });
        break;
      case 'summary':
        if (start)
          return {
            schemaVersion: 1,
            status: 'ok',
            key: start.key,
            baseline: start.baseline,
            revision: start.revision,
            columns: start.columns,
            ...(start.jsonTypes ? { jsonTypes: true as const } : {}),
            ...(start.formulas ? { formulas: true as const } : {}),
            counts: item.counts,
            examples,
            identical: item.identical,
          };
    }
  }
  throw new Error('Missing comparison header or totals.');
}

import {
  jsonCellType,
  jsonCellText,
  type JsonCellType,
  type JsonKeyType,
} from './json-comparison.js';
import { comparisonMapping, type ColumnMapping } from './comparison-mapping.js';
import { comparisonKeyColumns, type ComparisonKey } from './comparison-key.js';
import { ZaoWuError } from '@zaowu-labs/core';
import {
  comparisonInput,
  type ComparisonInput,
  type ComparedSource,
  type RecordPosition,
} from './comparison-input.js';

export interface CellChange {
  column: string;
  beforeColumn: number;
  afterColumn: number;
  before: string;
  after: string;
  beforeType?: JsonCellType;
  afterType?: JsonCellType;
  beforeFormula?: boolean;
  afterFormula?: boolean;
}
export interface ComparisonCounts {
  added: number;
  removed: number;
  changed: number;
  unchanged: number;
  changedCells: number;
}
export interface ComparisonOptions {
  mapColumns?: readonly ColumnMapping[];
  formulas?: boolean;
  jsonTypes?: boolean;
}
type Table = Awaited<ReturnType<typeof comparisonInput>>;
type Layout = { headers: string[]; firstColumn: number };
export interface ComparisonStart<K extends ComparisonKey = string> {
  type: 'start';
  baseline: ComparedSource;
  revision: ComparedSource;
  layout: { baseline: Layout; revision: Layout };
  columns: { added: string[]; removed: string[]; mapped?: ColumnMapping[] };
  key: K;
  formulas?: true;
  jsonTypes?: true;
}
export type ComparisonRecord<K extends ComparisonKey = string> =
  | ComparisonStart<K>
  | ({
      type: 'added' | 'removed';
      key: K;
      keyTypes?: JsonKeyType[];
      values: string[];
      valueTypes?: JsonCellType[];
      formulaColumns?: number[];
    } & RecordPosition)
  | {
      type: 'changed';
      key: K;
      keyTypes?: JsonKeyType[];
      before: RecordPosition;
      after: RecordPosition;
      cells: CellChange[];
    }
  | { type: 'summary'; identical: boolean; counts: ComparisonCounts };

function layout(table: Table): Layout {
  return { headers: [...table.columns.keys()], firstColumn: table.firstColumn };
}

function fullRow(table: Table, i: number, { formulas, jsonTypes }: ComparisonOptions) {
  const values = Array.from({ length: table.columns.size }, (_, c) => table.rows[i][c] ?? '');
  return {
    ...table.position(i),
    ...(jsonTypes
      ? { values: values.map(jsonCellText), valueTypes: values.map(jsonCellType) }
      : { values }),
    ...(formulas
      ? {
          formulaColumns: values.flatMap((_, c) =>
            table.isFormula(i, c) ? [table.firstColumn + c] : []
          ),
        }
      : {}),
  };
}

// Validate both inputs, including the last key, before exposing an iterator.
// Inputs are bounded in memory. Only one changed row is materialized at a time.
export function comparisonRecords(
  baseline: ComparisonInput,
  revision: ComparisonInput,
  key: string,
  options?: ComparisonOptions
): Promise<Generator<ComparisonRecord, void, unknown>>;
export function comparisonRecords(
  baseline: ComparisonInput,
  revision: ComparisonInput,
  key: ComparisonKey,
  options?: ComparisonOptions
): Promise<Generator<ComparisonRecord<ComparisonKey>, void, unknown>>;
export async function comparisonRecords(
  baseline: ComparisonInput,
  revision: ComparisonInput,
  selection: ComparisonKey,
  { formulas = false, jsonTypes = false, mapColumns }: ComparisonOptions = {}
): Promise<Generator<ComparisonRecord<ComparisonKey>, void, unknown>> {
  const keys = comparisonKeyColumns(selection);
  const selected = new Set(keys);
  const mode = { formulas, jsonTypes };
  if (
    jsonTypes &&
    (formulas ||
      [baseline, revision].some(
        (input) => 'documentTable' in input || !/\.(json|jsonl|ndjson)$/i.test(input.filePath)
      ))
  )
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'JSON type comparison requires two JSON inputs.',
      why: 'Only JSON and JSON Lines preserve JSON field types. Worksheet formula checks apply to XLSX inputs.',
      fix: 'Select two .json, .jsonl or .ndjson files without --formulas, or omit --json-types for a text comparison.',
    });
  if (
    formulas &&
    [baseline, revision].some(
      (source) => 'documentTable' in source || !/\.xlsx$/i.test(source.filePath)
    )
  )
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Formula comparison requires two XLSX worksheets.',
      why: 'Text files and document tables do not distinguish formulas from literal text.',
      fix: 'Remove --formulas to compare saved values or supply two XLSX files.',
    });
  const mapping = comparisonMapping(mapColumns);
  const left = await comparisonInput(baseline, 'baseline', keys, mapping, mode);
  const right = await comparisonInput(
    revision,
    'revision',
    keys.map(mapping.target),
    mapping,
    mode
  );
  const matched = new Set<string>();
  const removed: string[] = [];
  const shared = [...left.columns].flatMap(([column, a]) => {
    const target = mapping.target(column);
    const b = right.columns.get(target);
    if (b === undefined) removed.push(column);
    else matched.add(target);
    return b !== undefined && !selected.has(column) ? [{ column, a, b }] : [];
  });
  const columns = {
    added: [...right.columns.keys()].filter((h) => !matched.has(h)),
    removed,
    ...(mapping.pairs.length ? { mapped: mapping.pairs } : {}),
  };
  return walk();

  function* walk(): Generator<ComparisonRecord<ComparisonKey>, void, unknown> {
    yield {
      type: 'start',
      baseline: left.info,
      revision: right.info,
      key: keys.length === 1 ? keys[0] : keys,
      layout: { baseline: layout(left), revision: layout(right) },
      columns,
      ...(formulas ? { formulas: true as const } : {}),
      ...(jsonTypes ? { jsonTypes: true as const } : {}),
    };
    const counts = { added: 0, removed: 0, changed: 0, unchanged: 0, changedCells: 0 };
    for (const [id, i] of left.records) {
      const j = right.records.get(id);
      if (j === undefined) {
        counts.removed++;
        yield { type: 'removed', ...left.identity(i), ...fullRow(left, i, mode) };
        continue;
      }
      const cells: CellChange[] = [];
      for (const { column, a, b } of shared) {
        const before = left.rows[i][a] ?? '',
          after = right.rows[j][b] ?? '';
        const beforeFormula = formulas && left.isFormula(i, a),
          afterFormula = formulas && right.isFormula(j, b);
        if (before === after && beforeFormula === afterFormula) continue;
        cells.push({
          column,
          beforeColumn: left.firstColumn + a,
          afterColumn: right.firstColumn + b,
          ...(jsonTypes
            ? {
                before: jsonCellText(before),
                after: jsonCellText(after),
                beforeType: jsonCellType(before),
                afterType: jsonCellType(after),
              }
            : { before, after }),
          ...(formulas ? { beforeFormula, afterFormula } : {}),
        });
      }
      if (!cells.length) {
        counts.unchanged++;
        continue;
      }
      counts.changed++;
      counts.changedCells += cells.length;
      yield {
        type: 'changed',
        ...left.identity(i),
        before: left.position(i),
        after: right.position(j),
        cells,
      };
    }
    for (const [id, j] of right.records) {
      if (left.records.has(id)) continue;
      counts.added++;
      yield { type: 'added', ...right.identity(j), ...fullRow(right, j, mode) };
    }
    yield {
      type: 'summary',
      counts,
      identical:
        !columns.added.length &&
        !columns.removed.length &&
        !counts.added &&
        !counts.removed &&
        !counts.changed,
    };
  }
}

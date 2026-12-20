import { ZaoWuError } from '@zaowu-labs/core';
import { MAX_DATA_COLUMNS } from './input-limits.js';

export interface ColumnMapping {
  before: string;
  after: string;
}

function invalid(why: string): never {
  throw new ZaoWuError({
    code: 'OPTION_VALUE_INVALID',
    message: 'Cannot align the comparison columns.',
    why,
    fix: 'Inspect both headers. Use --map-column old=new once per renamed field. Use baseline names for --key and --fill-merged.',
  });
}

// Resolve names simultaneously. Never mutate input headers or chain a
// mapping through a second one. A fully specified swap is unambiguous.
export function comparisonMapping(input: readonly ColumnMapping[] = []) {
  if (!Array.isArray(input) || input.length > MAX_DATA_COLUMNS)
    invalid('Supply at most ' + MAX_DATA_COLUMNS + ' column pairs.');
  const names = new Map<string, string>();
  const targets = new Set<string>();
  const pairs: ColumnMapping[] = [];
  for (const item of input) {
    const index = pairs.length + 1;
    const before = typeof item?.before === 'string' ? item.before.trim() : '';
    const after = typeof item?.after === 'string' ? item.after.trim() : '';
    if (!before || !after || before.length > 256 || after.length > 256 || before === after)
      invalid('Pair ' + index + ' needs two different headers of 1 to 256 characters.');
    if (names.has(before) || targets.has(after))
      invalid('Pair ' + index + ' repeats a baseline or revision header.');
    names.set(before, after);
    targets.add(after);
    pairs.push({ before, after });
  }
  const target = (header: string) => names.get(header) ?? header;
  function validate(side: 'baseline' | 'revision', columns: ReadonlyMap<string, number>) {
    for (const [i, { before, after }] of pairs.entries()) {
      if (!columns.has(side === 'baseline' ? before : after))
        invalid('Pair ' + (i + 1) + ' refers to a missing ' + side + ' header.');
      const conflict =
        side === 'baseline'
          ? columns.has(after) && !names.has(after)
          : columns.has(before) && !targets.has(before);
      if (conflict)
        invalid(
          'Pair ' + (i + 1) + ' would displace an unmapped shared header in the ' + side + '.'
        );
    }
  }
  return { pairs, target, validate };
}

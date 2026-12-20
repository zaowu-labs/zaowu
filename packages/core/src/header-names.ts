import { ZaoWuError } from './errors.js';

export type HeaderAdjustment =
  | { column: number; name: string; reason: 'blank' }
  | { column: number; name: string; reason: 'duplicate'; original: string; keptColumn: number };

// Reserve every real name before generating any. For JSON in particular,
// distinct keys may only collide after trimming, even across distant rows.
export function resolveTableHeaders(
  raw: readonly string[],
  firstColumn = 1
): { headers: string[]; headerAdjustments?: HeaderAdjustment[] } {
  if (
    !Number.isSafeInteger(firstColumn) ||
    firstColumn < 1 ||
    firstColumn - 1 > Number.MAX_SAFE_INTEGER - raw.length
  )
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Invalid starting column.',
      why: 'Each source column must have a positive, one-based integer position.',
      fix: 'Use 1 for a table starting in its first column, or the physical worksheet column.',
    });
  const names = raw.map((value) => value.trim());
  const owners = new Map<string, number>();
  for (const [i, name] of names.entries()) {
    const prior = owners.get(name);
    if (name && (prior === undefined || (raw[i] === name && raw[prior] !== name)))
      owners.set(name, i);
  }

  const used = new Set(owners.keys());
  const next = new Map<string, number>();
  const headerAdjustments: HeaderAdjustment[] = [];
  const headers = names.map((original, i) => {
    const owner = owners.get(original);
    if (owner === i) return original;
    const base = original || `column_${i + 1}`;
    let name = base,
      suffix = next.get(base) ?? 2;
    while (used.has(name)) name = base + '_' + suffix++;
    next.set(base, suffix);
    used.add(name);
    const column = firstColumn + i;
    headerAdjustments.push(
      owner === undefined
        ? { column, name, reason: 'blank' }
        : { column, name, reason: 'duplicate', original, keptColumn: firstColumn + owner }
    );
    return name;
  });
  return headerAdjustments.length ? { headers, headerAdjustments } : { headers };
}

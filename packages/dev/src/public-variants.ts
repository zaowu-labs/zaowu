import type ts from 'typescript';

type Tag = string | number | boolean;

// TypeScript accepts the loss of an optional field structurally. A reader
// can still narrow by a public literal tag and depend on that field.
export function pairVariants(
  compiler: typeof ts,
  checker: ts.TypeChecker,
  source: ts.Type,
  target: ts.Type,
  visible: (symbol: ts.Symbol) => boolean,
  budget: { remaining: number }
) {
  const next = source.isUnion() ? source.types : [source];
  const prior = target.isUnion() ? target.types : [target];
  if (
    !budget.remaining ||
    next.length > 32 ||
    prior.length > 32 ||
    ![...prior, ...next].every((t) => t.flags & compiler.TypeFlags.Object)
  )
    return;

  function tag(symbol: ts.Symbol | undefined): Tag | undefined {
    if (!symbol || symbol.flags & compiler.SymbolFlags.Optional || !visible(symbol)) return;
    const type = checker.getTypeOfSymbol(symbol);
    if (type.flags & compiler.TypeFlags.EnumLiteral) return;
    if (type.isStringLiteral() || type.isNumberLiteral()) return type.value;
    if (type === checker.getTrueType()) return true;
    if (type === checker.getFalseType()) return false;
  }

  function mapBy(branches: readonly ts.Type[], name: string) {
    const seen = new Map<Tag, ts.Type>();
    for (const branch of branches) {
      if (!budget.remaining) return;
      budget.remaining--;
      const key = tag(checker.getPropertyOfType(branch, name));
      if (key === undefined || seen.has(key)) return;
      seen.set(key, branch);
    }
    return seen;
  }

  let overlap: [ts.Type, ts.Type][] = [];
  for (const candidate of prior[0].getProperties().slice(0, 128)) {
    if (!budget.remaining) break;
    budget.remaining--;
    if (tag(candidate) === undefined) continue;
    const targets = mapBy(prior, candidate.name);
    if (!targets) continue;
    const sources = mapBy(next, candidate.name);
    if (!sources) continue;
    const pairs: [ts.Type, ts.Type][] = [];
    for (const [key, from] of sources) {
      const to = targets.get(key);
      if (to) pairs.push([from, to]);
    }
    if (pairs.length === sources.size) return { pairs, checkShared: false };
    // Keep a valid narrowing on an existing literal even when new tags
    // appear. No pair is inferred for a renamed or unmatched variant.
    if (pairs.length > overlap.length) overlap = pairs;
  }
  return { pairs: overlap, checkShared: true };
}

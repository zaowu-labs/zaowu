import { fieldExamples } from './public-member-locations.js';
import { pairVariants } from './public-variants.js';
import type ts from 'typescript';
import type { PublicApiIssue } from './public-report.js';

type FieldEvidence = Pick<
  PublicApiIssue,
  'memberPath' | 'additionalMemberPaths' | 'memberPathsTruncated' | 'memberDeclarations'
>;

function publicField(compiler: typeof ts, symbol: ts.Symbol) {
  if (symbol.name.length > 128 || !/^[$_\p{ID_Start}][$\p{ID_Continue}]*$/u.test(symbol.name))
    return false;
  return symbol.declarations?.some(
    (d) =>
      (compiler.isPropertySignature(d) || compiler.isPropertyDeclaration(d)) &&
      compiler.isIdentifier(d.name) &&
      !(
        compiler.getCombinedModifierFlags(d) &
        (compiler.ModifierFlags.Private | compiler.ModifierFlags.Protected)
      ) &&
      !d.getSourceFile().fileName.startsWith('/lib/')
  );
}

// Keep evidence bounded separately from the compiler's assignment decision.
// A repeated type on another branch still represents a distinct consumer read.
const maxPaths = 5;
export function fieldEvidence(
  compiler: typeof ts,
  checker: ts.TypeChecker,
  source: ts.Type,
  target: ts.Type,
  mode: 'incompatible' | 'lost' = 'incompatible'
): FieldEvidence {
  const lost = mode === 'lost';
  const examples = fieldExamples(compiler, checker);
  const { paths } = examples;
  const active = new Map<ts.Type, Set<ts.Type>>();
  const budget = { remaining: 1024 };
  const visible = (symbol: ts.Symbol) => publicField(compiler, symbol) === true;
  let found = 0;
  function record(path: string[], fields?: readonly ts.Symbol[]) {
    found++;
    examples.record(path, fields);
  }

  function unwrap(type: ts.Type) {
    // TypeScript narrows unknown to {} when nulls are removed. That
    // synthetic object cannot prove the loss of any particular member.
    if (type.flags & compiler.TypeFlags.Unknown) return type;
    const nonNull = checker.getNonNullableType(type);
    return nonNull.symbol?.name === 'Promise' &&
      nonNull.symbol.declarations?.some((d) => d.getSourceFile().fileName.startsWith('/lib/'))
      ? (checker.getAwaitedType(nonNull) ?? nonNull)
      : nonNull;
  }

  function indexed(type: ts.Type, name: string) {
    const key = checker.getStringLiteralType(name);
    return checker
      .getIndexInfosOfType(type)
      .some((info) => checker.isTypeAssignableTo(key, info.keyType));
  }

  function visit(left: ts.Type, right: ts.Type, path: string[], fields?: readonly ts.Symbol[]) {
    const from = unwrap(left),
      to = unwrap(right);
    const before = found;
    if (active.get(to)?.has(from)) return;
    if (
      path.length < 8 &&
      from !== to &&
      (from.isUnion() || !!(from.flags & compiler.TypeFlags.Object)) &&
      (to.isUnion() || !!(to.flags & compiler.TypeFlags.Object)) &&
      (lost || !checker.isTypeAssignableTo(from, to))
    ) {
      const parents = active.get(to) ?? new Set<ts.Type>();
      active.set(to, parents);
      parents.add(from);
      if (from.isUnion() || to.isUnion()) {
        const variants = pairVariants(compiler, checker, from, to, visible, budget);
        for (const [a, b] of variants?.pairs ?? []) {
          if (paths.length > maxPaths) break;
          if (lost || !checker.isTypeAssignableTo(a, b)) visit(a, b, path, fields);
        }
        // A union without a reliable tag still exposes its common
        // properties to ordinary readers. Ask the checker for that shared
        // surface instead of guessing which two branches correspond.
        if (lost && variants?.checkShared && paths.length <= maxPaths)
          inspectFields(from, to, path);
      } else if (checker.isArrayType(from) && checker.isArrayType(to)) {
        const a = from.getNumberIndexType(),
          b = to.getNumberIndexType();
        if (a && b && (lost || !checker.isTypeAssignableTo(a, b)))
          visit(a, b, [...path, '[]'], fields);
      } else {
        inspectFields(from, to, path);
      }
      parents.delete(from);
    }
    // On a failed assignment retain the narrowest visible location even if
    // the underlying leaf is a union, a literal or an inferred record.
    if (!lost && path.length && found === before) record(path, fields);
  }

  function inspectFields(from: ts.Type, to: ts.Type, path: string[]) {
    // Reserve room for all direct fields before descending. A wide first
    // child must not consume the budget for later properties on this level.
    if (!budget.remaining) return;
    const fields = to.getProperties().slice(0, Math.min(128, budget.remaining));
    budget.remaining -= fields.length;
    for (const prop of fields) {
      if (paths.length > maxPaths) break;
      if (!publicField(compiler, prop)) continue;
      const item = checker.getPropertyOfType(from, prop.name);
      const optional = !!(prop.flags & compiler.SymbolFlags.Optional);
      if (!item) {
        if (lost ? optional && !indexed(from, prop.name) : !optional)
          record([...path, prop.name], [prop]);
        continue;
      }
      if (!publicField(compiler, item)) continue;
      if (!lost && !optional && item.flags & compiler.SymbolFlags.Optional) {
        record([...path, prop.name], [item, prop]);
        continue;
      }
      const a = checker.getTypeOfSymbol(item),
        b = checker.getTypeOfSymbol(prop);
      if (lost || !checker.isTypeAssignableTo(a, b))
        visit(a, b, [...path, prop.name], [item, prop]);
    }
  }

  visit(source, target, []);
  if (!paths.length) return {};
  const memberDeclarations = examples.declarations(maxPaths);
  return {
    memberPath: paths[0],
    ...(memberDeclarations.length ? { memberDeclarations } : {}),
    ...(paths.length > 1 ? { additionalMemberPaths: paths.slice(1, maxPaths) } : {}),
    ...(paths.length > maxPaths ? { memberPathsTruncated: true as const } : {}),
  };
}

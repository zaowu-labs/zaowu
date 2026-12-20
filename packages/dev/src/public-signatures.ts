import type { PublicReport, PublicApiIssue } from './public-report.js';
import type ts from 'typescript';

export interface Range {
  min: number;
  max: number;
}

export function implicitJsParameters(compiler: typeof ts, declaration: ts.SignatureDeclaration) {
  return (
    /\.[cm]?jsx?$/i.test(declaration.getSourceFile().fileName) &&
    !compiler.getJSDocType(declaration) &&
    !declaration.parameters.some(
      (p) => compiler.getJSDocParameterTags(p).length || compiler.getJSDocType(p)
    )
  );
}

// Track accepted argument counts as disjoint intervals. Checking just the
// outer bounds misses deleted overloads in the middle of the range.
export function argumentCounts(
  compiler: typeof ts,
  checker: ts.TypeChecker,
  signatures: readonly ts.Signature[]
): Range[] | undefined {
  const ranges: Range[] = [];
  for (const signature of signatures) {
    const declaration = signature.getDeclaration();
    if (declaration && compiler.isConstructorDeclaration(declaration)) {
      const flags = compiler.getCombinedModifierFlags(declaration);
      if (flags & (compiler.ModifierFlags.Private | compiler.ModifierFlags.Protected)) continue;
    }
    const parameters = signature.getParameters();
    let min = 0,
      max = parameters.length;
    for (const [index, parameter] of parameters.entries()) {
      const node = parameter.valueDeclaration;
      if (!node || !compiler.isParameter(node)) return;
      const type = checker.getTypeOfSymbolAtLocation(parameter, node);
      if (node.dotDotDotToken) {
        if (checker.isTupleType(type)) {
          const tuple = (type as ts.TupleTypeReference).target;
          if (tuple.elementFlags.some((flag) => flag & compiler.ElementFlags.Variadic)) return;
          if (tuple.minLength) min = index + tuple.minLength;
          max = tuple.hasRestElement ? Infinity : index + tuple.fixedLength;
        } else if (checker.isArrayType(type)) max = Infinity;
        else return;
        continue;
      }
      const acceptsVoid = (type.isUnion() ? type.types : [type]).some(
        (t) => t.flags & compiler.TypeFlags.Void
      );
      if (!checker.isOptionalParameter(node) && !acceptsVoid) min = index + 1;
    }
    // A TS consumer of an unannotated JS implementation may omit all
    // arguments. Explicit JSDoc parameters restore the declared minimum.
    if (declaration && implicitJsParameters(compiler, declaration)) min = 0;
    ranges.push({ min, max });
  }
  return ranges.sort((a, b) => a.min - b.min);
}

// Return the smallest witness. A variadic overload has no finite maximum.
export function firstLostCount(before: Range[], after: Range[]) {
  let i = 0,
    next = 0;
  for (const range of before) {
    next = Math.max(next, range.min);
    while (i < after.length && after[i].min <= next) {
      next = Math.max(next, after[i].max + 1);
      i++;
    }
    if (next === Infinity) return;
    if (next <= range.max) return next;
  }
}

// Resolve arity from the very same type used for assignability. A value
// inferred from a platform import may initially have the error type.
export function callableShape(compiler: typeof ts, checker: ts.TypeChecker, type: ts.Type) {
  const declaration = type.getSymbol()?.valueDeclaration;
  const abstract =
    declaration &&
    compiler.isClassDeclaration(declaration) &&
    compiler.getCombinedModifierFlags(declaration) & compiler.ModifierFlags.Abstract;
  return {
    unknown: !!(type.flags & compiler.TypeFlags.Any),
    calls: argumentCounts(compiler, checker, type.getCallSignatures()),
    constructors: abstract ? [] : argumentCounts(compiler, checker, type.getConstructSignatures()),
  };
}

export function compareArity(
  old: ReturnType<typeof callableShape>,
  current: ReturnType<typeof callableShape>,
  site: Pick<PublicApiIssue, 'entry' | 'exportName' | 'before' | 'after'>,
  { issue, gap }: PublicReport
) {
  const { entry, exportName } = site;
  let unknown = old.unknown,
    broken = false;
  for (const key of ['calls', 'constructors'] as const) {
    const before = old[key],
      after = current[key];
    if (before && !before.length) continue;
    if (!before || !after || current.unknown) {
      unknown = true;
      continue;
    }
    const argumentCount = firstLostCount(before, after);
    if (argumentCount !== undefined) {
      broken = true;
      issue({ ...site, kind: key === 'calls' ? 'call-arity' : 'construct-arity', argumentCount });
    }
  }
  if (unknown) gap({ entry, exportName, reason: 'unknown-signature' });
  return !unknown && !broken && !!(old.calls?.length || old.constructors?.length);
}

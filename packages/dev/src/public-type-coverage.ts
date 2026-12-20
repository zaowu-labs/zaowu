import { implicitJsParameters } from './public-signatures.js';
import type ts from 'typescript';

// The compiler recovers missing types with an error type assignable to
// everything. Check accessible signature types before trusting assignment.
function known(compiler: typeof ts, checker: ts.TypeChecker, value: ts.Type) {
  const pending = new Set([value]);
  for (const type of pending) {
    if (pending.size > 512) return false;
    // Unreduced conditional types can hide unresolved branches. Treat
    // them as incomplete until their type arguments are concrete.
    if (type.flags & (compiler.TypeFlags.Any | compiler.TypeFlags.Conditional)) return false;
    if (type.isUnionOrIntersection()) {
      for (const member of type.types) pending.add(member);
      continue;
    }
    if (type.flags & compiler.TypeFlags.TypeParameter) {
      const constraint = type.getConstraint();
      if (constraint) pending.add(constraint);
      continue;
    }
    if (!(type.flags & compiler.TypeFlags.Object)) continue;
    if ((type as ts.ObjectType).objectFlags & compiler.ObjectFlags.Reference) {
      for (const arg of checker.getTypeArguments(type as ts.TypeReference)) pending.add(arg);
    }
    if (type.symbol?.declarations?.some((d) => d.getSourceFile().fileName.startsWith('/lib/')))
      continue;
    for (const signature of [...type.getCallSignatures(), ...type.getConstructSignatures()]) {
      for (const symbol of signature.getParameters()) pending.add(checker.getTypeOfSymbol(symbol));
      if (signature.thisParameter) pending.add(checker.getTypeOfSymbol(signature.thisParameter));
      for (const param of signature.typeParameters ?? []) pending.add(param);
      const predicate = checker.getTypePredicateOfSignature(signature);
      if (predicate?.type) pending.add(predicate.type);
      pending.add(signature.getReturnType());
    }
    for (const property of type.getProperties()) pending.add(checker.getTypeOfSymbol(property));
    for (const index of checker.getIndexInfosOfType(type)) pending.add(index.type);
  }
  return true;
}

export function typeCoverage(compiler: typeof ts, checker: ts.TypeChecker) {
  const reliable = new Map<ts.Type, boolean>();
  const usable = (type: ts.Type) => {
    if (!reliable.has(type)) reliable.set(type, known(compiler, checker, type));
    return reliable.get(type) === true;
  };

  function untypedJS(type: ts.Type) {
    const calls = [...type.getCallSignatures(), ...type.getConstructSignatures()];
    return (
      calls.length > 0 &&
      calls.every((signature) => {
        const d = signature.getDeclaration();
        return d && implicitJsParameters(compiler, d) && !compiler.getJSDocReturnType(d);
      })
    );
  }
  return { usable, untypedJS };
}

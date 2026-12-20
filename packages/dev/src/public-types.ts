import { callableShape, compareArity } from './public-signatures.js';
import type { TypeEnvironment } from './platform-declarations.js';
import { typeCoverage } from './public-type-coverage.js';
import { fieldEvidence } from './public-fields.js';
import type ts from 'typescript';
import type { PublicReport, PublicApiIssue, Site } from './public-report.js';
import type { SurfacePair, Snapshot } from './public-surface.js';
import { compareContracts, compareValue } from './public-shapes.js';
import { typeProgram } from './public-type-program.js';

const simple = (type: ts.Type) => {
  const calls = type.getCallSignatures();
  const call = calls[0];
  if (
    calls.length !== 1 ||
    type.getConstructSignatures().length ||
    call.typeParameters?.length ||
    call.thisParameter ||
    call.getDeclaration()?.parameters.some((p) => p.dotDotDotToken)
  )
    return;
  return call;
};

function explain(
  compiler: typeof ts,
  checker: ts.TypeChecker,
  before: ts.Type,
  after: ts.Type,
  control: ts.Type,
  complete: boolean,
  usable: (type: ts.Type) => boolean
): (Pick<PublicApiIssue, 'kind' | 'parameter'> & ReturnType<typeof fieldEvidence>) | undefined {
  const previous = simple(before),
    replacement = simple(after),
    reference = simple(control);
  if (previous && replacement && reference) {
    const params = replacement.getParameters();
    for (const [i, symbol] of previous.getParameters().entries()) {
      if (!params[i]) continue;
      const accepted = checker.getTypeOfSymbol(symbol),
        required = checker.getTypeOfSymbol(params[i]);
      if (
        usable(accepted) &&
        usable(required) &&
        !checker.isTypeAssignableTo(accepted, required) &&
        checker.isTypeAssignableTo(accepted, checker.getTypeOfSymbol(reference.getParameters()[i]))
      )
        return {
          kind: 'parameter-type',
          parameter: i + 1,
          ...fieldEvidence(compiler, checker, accepted, required),
        };
    }
    const result = previous.getReturnType();
    if (
      usable(result) &&
      usable(replacement.getReturnType()) &&
      !(result.flags & compiler.TypeFlags.Void) &&
      !checker.isTypeAssignableTo(replacement.getReturnType(), result) &&
      checker.isTypeAssignableTo(reference.getReturnType(), result)
    )
      return {
        kind: 'return-type',
        ...fieldEvidence(compiler, checker, replacement.getReturnType(), result),
      };
  }
  if (complete) return { kind: 'signature-type' };
}

export function contractReader(
  compiler: typeof ts,
  prior: Snapshot,
  current: Snapshot,
  roots: SurfacePair[],
  environment: TypeEnvironment
) {
  function initialize() {
    const program = typeProgram(compiler, prior, current, roots, environment);
    return { ...program, ...typeCoverage(compiler, program.checker) };
  }
  let system: ReturnType<typeof initialize> | undefined;
  const cache = new Map<ts.Type, ReturnType<typeof callableShape>>();
  function shape(value: ts.Type, source: ts.TypeChecker) {
    let found = cache.get(value);
    if (!found) {
      found = callableShape(compiler, source, value);
      cache.set(value, found);
    }
    return found;
  }
  function declared(from: string, to: string, site: Site, report: PublicReport) {
    const context = (system ??= initialize());
    compareContracts(compiler, context, site, report, context.declared(from, to, site.exportName));
  }
  function value(
    from: string,
    to: string,
    site: Site,
    original: ts.Type,
    changed: ts.Type,
    report: PublicReport
  ) {
    const { exportName } = site;
    const { gap, typeIssue: issue } = report;
    const { checker, lookup, usable, untypedJS } = (system ??= initialize());
    const old = lookup('before', from, exportName);
    const next = lookup('after', to, exportName);
    // A graph with ambient declarations may still prove an arity break
    // inside the original isolated programs. Never compare their types.
    const previous = old ? shape(old, checker) : shape(original, prior.checker());
    const replacement = next ? shape(next, checker) : shape(changed, current.checker());
    if (!previous.unknown && previous.calls?.length === 0 && previous.constructors?.length === 0) {
      compareValue(compiler, { checker, usable }, site, report, old, next, () =>
        lookup('control', from, exportName)
      );
      return;
    }
    if (!compareArity(previous, replacement, site, report)) return;
    function check() {
      const skip = () => {
        gap({ entry: site.entry, exportName, reason: 'unknown-types' });
        return false;
      };
      if (!old || !next) return skip();
      let complete = usable(old) && usable(next);
      if (
        !complete &&
        [site.before, site.after].every((loc) => /\.[cm]?jsx?$/i.test(loc.filePath)) &&
        [old, next].every((t) => usable(t) || untypedJS(t))
      )
        return false;
      if (!checker.isTypeAssignableTo(next, old)) {
        // Separate copies of unchanged declarations can be incompatible,
        // e.g. classes with private fields. Reject that evidence with a control.
        const copy = lookup('control', from, exportName);
        if (!copy) return skip();
        complete = complete && checker.isTypeAssignableTo(copy, old);
        const evidence = explain(compiler, checker, old, next, copy, complete, usable);
        if (evidence) issue({ ...site, ...evidence });
      }
      if (complete) {
        // Preserve a separate diagnostic for readers even when a
        // parameter or a different return property is incompatible.
        const result = simple(old)?.getReturnType();
        const returned = simple(next)?.getReturnType();
        if (result && returned) {
          const evidence = fieldEvidence(compiler, checker, returned, result, 'lost');
          if (evidence.memberPath) issue({ ...site, kind: 'lost-member', ...evidence });
        }
      }
      return complete || skip();
    }
    if (check()) report.checked('checkedCallables');
  }
  return { declared, value };
}

import type ts from 'typescript';
import type { PublicApiIssue, PublicReport, Site } from './public-report.js';
import { range, type Variants } from './public-type-probes.js';
import { fieldEvidence } from './public-fields.js';
import { firstLostCount } from './public-signatures.js';

interface Context {
  checker: ts.TypeChecker;
  usable: (type: ts.Type) => boolean;
}

function comparisons(
  compiler: typeof ts,
  { checker, usable }: Context,
  site: Site,
  report: PublicReport
) {
  const gap = () =>
    report.gap({ entry: site.entry, exportName: site.exportName, reason: 'unknown-types' });
  const seen = new Set<PublicApiIssue['kind']>();
  function check(
    kind: 'type-input' | 'type-output' | 'value-type',
    before: ts.Type,
    after: ts.Type,
    control: () => ts.Type | undefined
  ) {
    if (!usable(before) || !usable(after)) return false;
    const input = kind === 'type-input';
    const source = input ? before : after,
      target = input ? after : before;
    if (!seen.has(kind) && !checker.isTypeAssignableTo(source, target)) {
      // Nominal identities may differ even for two unchanged copies.
      const copy = control();
      if (
        !copy ||
        !usable(copy) ||
        !checker.isTypeAssignableTo(input ? before : copy, input ? copy : before)
      )
        return false;
      seen.add(kind);
      report.typeIssue({ ...site, kind, ...fieldEvidence(compiler, checker, source, target) });
    }
    // Assignability and an existing consumer's property reads can fail
    // independently, including on different generic instantiations.
    if (!input && !seen.has('lost-member')) {
      const evidence = fieldEvidence(compiler, checker, after, before, 'lost');
      if (evidence.memberPath) {
        seen.add('lost-member');
        report.typeIssue({ ...site, kind: 'lost-member', ...evidence });
      }
    }
    return true;
  }
  return { check, gap };
}

export function compareValue(
  compiler: typeof ts,
  context: Context,
  site: Site,
  report: PublicReport,
  old: ts.Type | undefined,
  next: ts.Type | undefined,
  copy: () => ts.Type | undefined
) {
  const { check, gap } = comparisons(compiler, context, site, report);
  if (old && next && check('value-type', old, next, copy)) report.checked('checkedValues');
  else gap();
}

// Type names can be used both to construct inputs and to read results.
export function compareContracts(
  compiler: typeof ts,
  context: Context,
  site: Site,
  report: PublicReport,
  variants: Variants | undefined
) {
  const { checker, usable } = context;
  const { check, gap } = comparisons(compiler, context, site, report);
  if (!variants) return gap();
  const { old, next, copy, at } = variants;
  const previous = range(old);
  const lost = firstLostCount([previous], [range(next)]);
  if (lost !== undefined) {
    report.issue({ ...site, kind: 'type-arity', argumentCount: lost });
    return;
  }
  const bound = (param: ts.TypeParameterDeclaration) =>
    param.constraint ? checker.getTypeFromTypeNode(param.constraint) : checker.getUnknownType();
  for (let i = 0; i < old.length; i++) {
    const source = bound(old[i]),
      target = bound(next[i]);
    if (!usable(source) || !usable(target)) return gap();
    if (!checker.isTypeAssignableTo(source, target)) {
      if (!checker.isTypeAssignableTo(source, bound(copy[i]))) return gap();
      report.typeIssue({ ...site, kind: 'type-constraint', parameter: i + 1 });
      return;
    }
  }
  let complete = true;
  for (let n = previous.min; n <= previous.max; n++) {
    const types = at(n);
    if (!types) return gap();
    const [before, after, reference] = types;
    if (!check('type-input', before, after, () => reference)) complete = false;
    if (!check('type-output', before, after, () => reference)) complete = false;
  }
  if (complete) report.checked('checkedTypes');
  else gap();
}

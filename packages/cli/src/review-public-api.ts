import { displayText } from './terminal.js';
import { at, declarationLines } from './review-declarations.js';
import type { PublicApiGap, PublicApiImpact, PublicApiIssue } from '@zaowu-labs/dev';

const guidance: Record<PublicApiGap['reason'], string> = {
  'no-public-entry':
    'No named public package in the baseline. Check package.json and the selected revision.',
  'ambiguous-package': 'Multiple packages share this name. Verify the intended package.',
  'invalid-manifest': 'Check the package name and JSON syntax.',
  'unsupported-entry': 'Check pattern or conditional exports with a consumer build.',
  'unresolved-entry':
    'Could not map this entry to local source. Check the export path and snapshot.',
  'incomplete-surface':
    'Check syntax, re-exports and missing declarations with the package compiler.',
  'unknown-signature': 'Verify the overloads with a consumer type check.',
  'unknown-types': 'Check unresolved types, any, or private members with your consumer’s settings.',
  limit: 'The public surface exceeded the review limit. Review the remaining packages separately.',
};

type Environment = NonNullable<PublicApiImpact['entries'][number]['typeEnvironment']>;
const environments: Record<Environment, string> = {
  es2022: 'ES2022',
  node20: 'ES2022 + Node 20',
  dom: 'ES2022 + DOM',
  'node20+dom': 'ES2022 + Node 20 + DOM',
};
function pathLabel(parts: string[]) {
  return parts.join('.').replaceAll('.[]', '[]');
}
function fieldList(item: PublicApiIssue) {
  if (!item.memberPath) return '';
  const paths = [item.memberPath, ...(item.additionalMemberPaths ?? [])].map(pathLabel);
  return paths.join(', ') + (item.memberPathsTruncated ? ' and more' : '');
}
function fieldHint(item: PublicApiIssue) {
  const path = item.memberPath;
  if (!path?.length) return '';
  const label = fieldList(item);
  if (path[0] !== '[]' || item.additionalMemberPaths) return ` Check ${label}.`;
  if (path.length === 1) return ' Check the array elements.';
  return ` Check the nested array path ${label}.`;
}

function describe(item: PublicApiIssue) {
  const member = fieldHint(item);
  switch (item.kind) {
    case 'removed-entry':
      return 'Package entry removed. Restore the import path or publish migration instructions.';
    case 'removed-export':
      return 'Export removed. Preserve the previous name with a re-export or update consumers.';
    case 'lost-value':
      return 'The runtime value is no longer exported. Check value imports.';
    case 'lost-type':
      return 'The type is no longer exported. Check type imports.';
    case 'lost-member':
      return `Optional property access may fail.${member} Update existing property reads.`;
    case 'type-constraint':
      return `Type parameter ${item.parameter} rejects a previously valid type argument. Check its constraint.`;
    case 'type-input':
      return `The new type rejects a previously valid input.${member} Preserve accepted inputs or migrate callers.`;
    case 'type-output':
      return `The new type allows results that old readers may reject.${member} Restore the guarantee or update readers.`;
    case 'value-type':
      return `The export no longer fits its previous value type.${member} Verify uses of this value.`;
    case 'type-arity':
      if (item.argumentCount === 0)
        return 'This type now requires type arguments. Restore the default or supply the missing arguments.';
      return `The type no longer accepts ${item.argumentCount} type ${item.argumentCount === 1 ? 'argument' : 'arguments'}. Check generic defaults.`;
    case 'parameter-type':
      return `Parameter ${item.parameter} rejects a previously accepted type.${member} Widen the input or add an overload.`;
    case 'return-type':
      return `The result no longer fits the previous return type.${member} Restore that guarantee or update consumers.`;
    case 'signature-type':
      return 'The new value cannot replace the old callable. Check overloads, constructors and generic constraints.';
    case 'call-arity':
    case 'construct-arity': {
      const call = item.kind === 'call-arity' ? 'Calls' : 'Constructor calls';
      const count = item.argumentCount;
      return `${call} with ${count} ${count === 1 ? 'argument' : 'arguments'} are no longer accepted. Check defaults and overloads.`;
    }
  }
}
// Keep directions and attribution distinct. For a large report, only
// repeat the field and locations, even if many types share one change.
function issueLines(api: PublicApiImpact) {
  const lines: string[] = [];
  const groups = new Map<string, PublicApiIssue[]>();
  for (const [i, item] of api.issues.entries()) {
    const key =
      api.issues.length <= 12
        ? String(i)
        : JSON.stringify([item.kind, item.parameter, item.argumentCount]);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  if (api.issues.length > 12) {
    const names = new Set(
      api.issues.filter((i) => i.exportName).map((i) => JSON.stringify([i.entry, i.exportName]))
    );
    lines.push(
      `Showing ${api.issues.length} findings · ${names.size} distinct path and name pairs`
    );
  }
  for (const group of groups.values()) {
    if (group.length > 1)
      lines.push(
        '- ' +
          group[0].kind +
          ' × ' +
          group.length +
          ' · ' +
          describe({ ...group[0], memberPath: undefined })
      );
    for (const item of group) {
      const name = [item.entry, item.exportName]
        .filter((part) => part !== undefined)
        .map(displayText)
        .join(' · ');
      const locations =
        'Before ' + at(item.before) + (item.after ? ' → now ' + at(item.after) : '');
      if (group.length === 1) lines.push('- ' + name + ' · ' + describe(item), '  ' + locations);
      else {
        const path = fieldList(item);
        lines.push('  - ' + name + (path ? ' · ' + path : '') + ' · ' + locations);
      }
    }
  }
  return lines;
}
export function formatPublicApi(api: PublicApiImpact) {
  const lines = [
    'Public package API',
    `Entries checked ${api.checkedEntries} · exports compared ${api.checkedExports} · callable types checked ${api.checkedCallables}`,
    `Type-only exports checked ${api.checkedTypes} · non-callable values checked ${api.checkedValues}`,
  ];
  const profiles = new Set(
    api.entries.flatMap((e) => (e.typeEnvironment ? [e.typeEnvironment] : []))
  );
  if (profiles.size)
    lines.push('Type environments · ' + [...profiles].map((p) => environments[p]).join(' · '));
  if (api.checkedEntries)
    lines.push(
      '  ' +
        api.entries
          .slice(0, 5)
          .map((item) =>
            profiles.size > 1 && item.typeEnvironment
              ? displayText(item.entry) + ' (' + environments[item.typeEnvironment] + ')'
              : displayText(item.entry)
          )
          .join(', ') +
        (api.checkedEntries > 5 ? ' · see --json for all entry paths' : '')
    );
  lines.push(...declarationLines(api.issues), ...issueLines(api));
  if (api.omitted) lines.push('Additional compatibility issues · ' + api.omitted);
  for (const gap of api.examples)
    lines.push(
      '- ' +
        ['Unchecked', gap.entry, gap.exportName, gap.manifest, guidance[gap.reason]]
          .filter((part) => part !== undefined)
          .map(displayText)
          .join(' · ')
    );
  if (api.gaps > api.examples.length)
    lines.push('Additional gaps · ' + (api.gaps - api.examples.length));
  if (!api.gaps && !api.issues.length)
    lines.push('No public compatibility issues detected within these checks.');
  return [
    ...lines,
    'Test type-level operations, external declarations and runtime behavior with downstream consumers.',
    '',
  ];
}

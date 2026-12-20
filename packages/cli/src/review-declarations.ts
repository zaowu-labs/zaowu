import { displayText } from './terminal.js';
import type { PublicApiIssue, PublicMemberDeclaration } from '@zaowu-labs/dev';

type Location = PublicApiIssue['before'];
export function at(location: Location) {
  return `${displayText(location.filePath)}:${location.line}:${location.column}`;
}

function revisions(before?: Location, after?: Location) {
  if (!before) return after ? 'Now ' + at(after) : '';
  if (!after) return 'Previously at ' + at(before);
  return at(before) === at(after)
    ? 'Both revisions · ' + at(before)
    : 'Before ' + at(before) + ' → now ' + at(after);
}

interface Group {
  name: string;
  declaration: PublicMemberDeclaration;
  findings: Set<PublicApiIssue>;
  names: Set<string>;
}

// Group by source, not just by the displayed field. Two wrappers may
// expose the same declaration, including twice within one finding.
export function declarationLines(issues: PublicApiIssue[]) {
  const groups = new Map<string, Group>();
  for (const item of issues) {
    for (const declaration of item.memberDeclarations ?? []) {
      const { path, before, after, beforeType, afterType } = declaration;
      const name = path.filter((segment) => segment !== '[]').at(-1);
      if (!name) continue;
      const key = JSON.stringify([name, before, after, beforeType, afterType]);
      let group = groups.get(key);
      if (!group) {
        group = { name, declaration, findings: new Set(), names: new Set() };
        groups.set(key, group);
      }
      group.findings.add(item);
      if (item.exportName) group.names.add(JSON.stringify([item.entry, item.exportName]));
    }
  }
  if (!groups.size) return [];
  const lines = ['Field declarations in shown findings'];
  const ranked = [...groups.values()].sort((a, b) => b.findings.size - a.findings.size);
  for (const { name, declaration, findings, names } of ranked.slice(0, 5)) {
    const { before, after, beforeType, afterType } = declaration;
    const counts =
      findings.size === 1
        ? ''
        : ` · ${findings.size} findings · ${names.size} export${names.size === 1 ? '' : 's'}`;
    lines.push('  - ' + name + counts + ' · ' + revisions(before, after));
    const types = revisions(beforeType, afterType);
    if (types) lines.push('    Type alias · ' + types);
  }
  if (ranked.length > 5) lines.push(`  ${ranked.length - 5} more field declarations · see --json`);
  return lines;
}

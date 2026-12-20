import { displayText } from './terminal.js';
import { lineSummary, moreLines, pathRank, representative } from './review-locations.js';
import type { DevReviewFinding, DevReviewResult } from '@zaowu-labs/dev';
import { formatFinding } from './handler-utils.js';

type Review = Pick<DevReviewResult, 'findings' | 'impact'>;

export function reviewChecks({ findings, impact }: Review) {
  return {
    ...(impact?.publicApi
      ? {
          apiBreaks: impact.publicApi.issues.length + impact.publicApi.omitted,
          apiGaps: impact.publicApi.gaps,
        }
      : {}),
    warnings: findings.filter((f) => f.severity === 'warning').length,
    callerErrors:
      (impact?.issues.length ?? 0) +
      (impact?.omitted ?? 0) +
      (impact?.python?.issues.length ?? 0) +
      (impact?.python?.omitted ?? 0),
    incompleteConsumers:
      (impact?.incompleteConsumers ?? 0) + (impact?.python?.incompleteConsumers ?? 0),
  };
}

function firstCaller<T extends { filePath: string }>(issues: readonly T[] = []) {
  return [...issues].sort((a, b) => pathRank(a.filePath) - pathRank(b.filePath))[0];
}
function priority(f: DevReviewFinding) {
  return { high: 0, medium: 1, low: 2 }[f.priority];
}
function rank(f: DevReviewFinding) {
  return priority(f) * 10 + (f.line && f.filePath ? pathRank(f.filePath) : f.filePath ? 4 : 5);
}
function location(f: DevReviewFinding) {
  return (
    (f.filePath ? displayText(f.filePath) : '') +
    (f.line ? ':' + f.line : f.hunkHeader ? ' ' + f.hunkHeader : '')
  );
}

export function reviewOverview(
  { impact, findings }: Review,
  checks: ReturnType<typeof reviewChecks>
) {
  const count =
    'Warnings ' +
    checks.warnings +
    (impact
      ? ' · caller errors ' +
        checks.callerErrors +
        ' · incomplete callers ' +
        checks.incompleteConsumers
      : '');
  const lines = [count, ...lineSummary(findings)];
  if (impact?.publicApi)
    lines.push(`Public API breaks ${checks.apiBreaks} · gaps ${checks.apiGaps}`);
  if (impact?.python?.skippedCalls) {
    lines.push(
      `Python calls needing manual review · ${impact.python.skippedCalls} (excluded from strict checks)`
    );
  }
  const notes: string[] = [];
  const ts = firstCaller(impact?.issues),
    py = firstCaller(impact?.python?.issues);
  if (ts)
    notes.push(
      `${displayText(ts.filePath)}:${ts.line}${ts.column ? ':' + ts.column : ''} · TS${ts.code} (${ts.kind})`
    );
  if (py) notes.push(`${displayText(py.filePath)}:${py.line}:${py.column} · Python (${py.kind})`);
  const api = impact?.publicApi?.issues[0];
  if (api) {
    const at = api.after ?? api.before;
    notes.push(
      `${api.after ? '' : 'Previously at '}${displayText(at.filePath)}:${at.line} · ${displayText(api.entry)} ${api.exportName ? displayText(api.exportName) : ''} (${api.kind})`
    );
  }
  const incomplete = impact?.incompleteFiles[0] ?? impact?.python?.incompleteFiles[0];
  if (incomplete) notes.push(displayText(incomplete) + ' · incomplete caller check');
  const candidates = findings
    .filter((f) => f.severity === 'warning' && f.filePath && f.line !== undefined)
    .sort((a, b) => rank(a) - rank(b));
  // Show one example per category, then use free space for other
  // application files. Do not repeat locations from the same file.
  const categories = new Set<string>(),
    paths = new Set<string>();
  for (const distinct of [true, false]) {
    for (const f of candidates) {
      if (notes.length === 5) break;
      if (!f.filePath || paths.has(f.filePath)) continue;
      if (distinct ? categories.has(f.category) : pathRank(f.filePath) > 0) continue;
      categories.add(f.category);
      paths.add(f.filePath);
      // Several rules can describe the same guard. Keep one location
      // without hiding the other changes behind the first title.
      const titles = new Set([f.title]);
      if (f.ruleId) {
        for (const related of candidates) {
          if (related.ruleId && related.filePath === f.filePath && related.line === f.line)
            titles.add(related.title);
        }
      }
      notes.push(
        location(f) +
          ' · ' +
          [...titles].join(' · ') +
          (f.lineEvidence ? ' (' + f.lineEvidence.total + ' lines)' : '')
      );
    }
  }
  if (notes.length) lines.push('Check first', ...notes.map((note) => '  - ' + note));
  return lines;
}

// Repeated local guidance is printed once. Keep all high priority
// locations, all model findings and the original JSON result.
export function formatFindings(findings: readonly DevReviewFinding[]): string[] {
  if (!findings.length) return ['- none'];
  const single = (f: DevReviewFinding) => formatFinding(f) + moreLines(f);
  if (findings.length <= 12) return findings.map(single);
  const groups = new Map<string, DevReviewFinding[]>();
  for (const [i, f] of findings.entries()) {
    const key =
      f.origin || !f.filePath
        ? String(i)
        : JSON.stringify([f.severity, f.priority, f.category, f.ruleId, f.title, f.detail]);
    const group = groups.get(key) ?? [];
    group.push(f);
    groups.set(key, group);
  }
  const lines: string[] = [];
  let hidden = 0;
  for (const group of [...groups.values()]
    .map(representative)
    .sort((a, b) => rank(a[0]) - rank(b[0]))) {
    if (group.length === 1) {
      lines.push(single(group[0]));
      continue;
    }
    const first = group[0];
    lines.push(
      formatFinding({
        ...first,
        filePath: undefined,
        hunkHeader: undefined,
        line: undefined,
        title: first.title + ' × ' + group.length,
      })
    );
    const count = first.priority === 'high' ? group.length : 3;
    for (const f of group.slice(0, count)) lines.push('  - ' + location(f) + moreLines(f));
    if (group.length > count) {
      hidden += group.length - count;
      lines.push('  ' + (group.length - count) + ' more with this guidance.');
    }
  }
  if (hidden) lines.push('Use --json to inspect all ' + findings.length + ' findings.');
  return lines;
}

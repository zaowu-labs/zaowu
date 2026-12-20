import { isTestFile, type DevReviewFinding } from '@zaowu-labs/dev';

// Display hints only. These path groups never change a strict decision.
function area(name: string) {
  if (isTestFile(name) || /(?:^|\/)(?:__fixtures__|fixtures)\//.test(name)) return 'tests';
  if (/(?:^|\/)(?:scripts|\.github\/workflows)\//.test(name)) return 'scripts';
  return 'other';
}
export function pathRank(name: string) {
  const group = area(name);
  if (group === 'tests') return 3;
  if (group === 'scripts') return 2;
  return /(?:^|\/)docs\/|\.md$/i.test(name) ? 1 : 0;
}

export function lineSummary(findings: readonly DevReviewFinding[]) {
  let located = 0,
    large = 0,
    other = 0;
  const hits = { other: 0, scripts: 0, tests: 0 };
  for (const f of findings) {
    if (f.severity !== 'warning') continue;
    if (f.filePath && f.line) {
      located++;
      hits[area(f.filePath)] += f.lineEvidence?.total ?? 1;
    } else if (f.category === 'quality' && f.hunkHeader && !f.origin) large++;
    else other++;
  }
  if (located + large + other <= 12) return [];
  const result = [
    `Warnings by scope · at a line ${located} · large hunks ${large} · other ${other}`,
  ];
  if (located)
    result.push(
      `Line matches across rules · tests and fixtures ${hits.tests} · scripts and workflows ${hits.scripts} · other paths ${hits.other}`
    );
  return result;
}

// Compact only consecutive lines actually present in the evidence.
// Never turn an omitted middle section into an apparent continuous range.
export function moreLines({ lineEvidence: e }: DevReviewFinding) {
  if (!e) return '';
  const ranges: string[] = [];
  for (let i = 1; i < e.lines.length; i++) {
    const start = e.lines[i];
    while (e.lines[i + 1] === e.lines[i] + 1) i++;
    ranges.push(start === e.lines[i] ? String(start) : start + '–' + e.lines[i]);
  }
  return (
    (e.lines.length === 2 ? ' · also line ' : ' · also lines ') +
    ranges.join(', ') +
    (e.omitted
      ? ' · ' +
        e.omitted +
        (e.omitted === 1 ? ' intermediate line omitted' : ' intermediate lines omitted')
      : '')
  );
}

// Select distinct files before repeating any one path at the same rank.
export function representative(group: DevReviewFinding[]) {
  const first: DevReviewFinding[] = [],
    rest: DevReviewFinding[] = [];
  const paths = new Set<string>();
  for (const f of group) {
    const key = f.filePath ?? '';
    (paths.has(key) ? rest : first).push(f);
    paths.add(key);
  }
  return [...first, ...rest].sort(
    (a, b) => pathRank(a.filePath ?? '') - pathRank(b.filePath ?? '')
  );
}

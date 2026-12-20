import { declarationLines } from './review-declarations.js';
import { expect, it } from 'vitest';
import { type DevReviewFinding, type PublicApiImpact } from '@zaowu-labs/dev';
import { formatFindings, reviewOverview, reviewChecks } from './review-findings.js';
import { formatPublicApi } from './review-public-api.js';
import { moreLines } from './review-locations.js';

const finding = (filePath: string, line: number): DevReviewFinding => ({
  filePath,
  line,
  priority: 'medium',
  category: 'filesystem',
  severity: 'warning',
  title: 'Write',
  detail: 'Check writes.',
});

it('prioritizes applicable locations and counts distinct warnings and matching lines separately', () => {
  const findings = [
    finding('scripts/tool.ts', 8),
    ...Array.from({ length: 10 }, (_, i) => finding('tests/fixture.ts', i + 1)),
    { ...finding('z.ts', 1), lineEvidence: { total: 4, lines: [1, 3, 4, 8], omitted: 0 } },
    finding('z.ts', 5),
    finding('other.ts', 9),
    finding('last.ts', 12),
  ];
  const json = JSON.stringify(findings);
  const checks = reviewChecks({ findings });
  const overview = reviewOverview({ findings }, checks).join('\n');
  expect(overview).toContain('Warnings 15');
  expect(overview).toContain('tests and fixtures 10 · scripts and workflows 1 · other paths 7');
  expect(overview).toContain('z.ts:1 · Write (4 lines)');
  expect(overview).not.toContain('tests/fixture');
  const body = formatFindings(findings).join('\n');
  expect(body).toContain('z.ts:1 · also lines 3–4, 8');
  expect(body).toContain('other.ts:9');
  expect(body).toContain('last.ts:12');
  expect(body).not.toContain('z.ts:5');
  expect(body).toContain('12 more with this guidance');
  expect(JSON.stringify(findings)).toBe(json);
});

it('does not merge gaps when the evidence is capped, even in small reports', () => {
  const f = {
    ...finding('src/main.ts', 1),
    lineEvidence: {
      total: 90,
      lines: [...Array.from({ length: 49 }, (_, i) => i + 1), 100],
      omitted: 40,
    },
  };
  expect(moreLines(f)).toBe(' · also lines 2–49, 100 · 40 intermediate lines omitted');
  expect(formatFindings([f])[0]).toContain(moreLines(f));
  const repeated = { ...finding('a.ts', 1), lineEvidence: { total: 2, lines: [1, 3], omitted: 0 } };
  expect(formatFindings([repeated])[0]).toContain('also line 3');
});

it('keeps all names and locations while separating input and output advice', () => {
  const issues: PublicApiImpact['issues'] = Array.from({ length: 16 }, (_, i) => ({
    entry: 'lib',
    exportName: 'Shape' + Math.floor(i / 2),
    kind: i % 2 ? 'type-input' : 'type-output',
    memberPath: ['rows', '[]', 'value'],
    before: { filePath: 'old.ts', line: i + 1, column: 1 },
    after: { filePath: 'fresh.ts', line: i + 2, column: 1 },
  }));
  const text = formatPublicApi({
    entries: [
      {
        entry: 'lib',
        before: 'old.ts',
        after: 'fresh.ts',
        typeEnvironment: 'es2022',
        checkedExports: 8,
      },
    ],
    checkedExports: 8,
    checkedTypes: 8,
    checkedValues: 0,
    checkedCallables: 0,
    checkedEntries: 1,
    issues,
    omitted: 0,
    gaps: 0,
    examples: [],
  }).join('\n');
  expect(text).toContain('Showing 16 findings · 8 distinct path and name pairs');
  expect(text).toContain('type-input × 8');
  expect(text).toContain('type-output × 8');
  for (const [i, item] of issues.entries()) {
    expect(text).toContain(
      `lib · ${item.exportName} · rows[].value · Before old.ts:${i + 1}:1 → now fresh.ts:${i + 2}:1`
    );
  }
});

it('keeps optional read examples with the correct export in large and small reviews', () => {
  const issue: PublicApiImpact['issues'][number] = {
    entry: 'lib',
    exportName: 'load',
    kind: 'lost-member',
    memberPath: ['rows', '[]', 'unit'],
    additionalMemberPaths: [['rows', '[]', 'note'], ['label'], ['key'], ['size']],
    memberPathsTruncated: true,
    before: { filePath: 'old.ts', line: 1, column: 1 },
    after: { filePath: 'current.ts', line: 1, column: 1 },
  };
  const review = (count: number) =>
    formatPublicApi({
      entries: [{ entry: 'lib', before: 'old.ts', after: 'current.ts', checkedExports: count }],
      checkedEntries: 1,
      checkedCallables: count,
      checkedExports: count,
      checkedTypes: 0,
      checkedValues: 0,
      omitted: 0,
      gaps: 0,
      examples: [],
      issues: Array.from({ length: count }, (_, i) =>
        i
          ? {
              ...issue,
              exportName: 'field' + i,
              memberPath: ['id'],
              additionalMemberPaths: undefined,
              memberPathsTruncated: undefined,
            }
          : issue
      ),
    });
  for (const count of [1, 16]) {
    const lines = review(count);
    expect(
      lines.filter((s) => s.includes('rows[].unit, rows[].note, label, key, size and more'))
    ).toEqual([expect.stringContaining('lib · load')]);
  }
});

it('ranks shared declarations by distinct findings without conflating names or revisions', () => {
  const before = { filePath: 'old.ts', line: 8, column: 5 };
  const after = { filePath: 'new.ts', line: 7, column: 2 };
  const alias = { filePath: 'units.ts', line: 2, column: 6 };
  const site = { path: ['unit'], before, after, beforeType: alias, afterType: alias };
  const issue = { entry: 'lib', exportName: 'load', kind: 'type-input' as const, before, after };
  const items: PublicApiImpact['issues'] = [
    { ...issue, memberDeclarations: [{ path: ['unit'], before }] },
    { ...issue, memberDeclarations: [site, { ...site, path: ['rows', '[]', 'unit'] }] },
    {
      ...issue,
      kind: 'type-output',
      memberDeclarations: [{ path: ['unit'], after, before, afterType: alias, beforeType: alias }],
    },
    { ...issue, entry: 'lib/other', memberDeclarations: [site] },
    { ...issue, memberDeclarations: [{ path: ['unit'], after }] },
    { ...issue, memberDeclarations: [{ path: ['unit'], before: { ...before, line: 3 }, after }] },
    { ...issue, memberDeclarations: [{ path: ['period', '[]'], before, after }] },
    { ...issue, memberDeclarations: [{ path: ['extra'], before, after }] },
  ];
  expect(declarationLines(items)).toEqual([
    'Field declarations in shown findings',
    '  - unit · 3 findings · 2 exports · Before old.ts:8:5 → now new.ts:7:2',
    '    Type alias · Both revisions · units.ts:2:6',
    '  - unit · Previously at old.ts:8:5',
    '  - unit · Now new.ts:7:2',
    '  - unit · Before old.ts:3:5 → now new.ts:7:2',
    '  - period · Before old.ts:8:5 → now new.ts:7:2',
    '  1 more field declarations · see --json',
  ]);
  expect(declarationLines([issue])).toEqual([]);
});

it('distinguishes filenames that contain a non-breaking space from ordinary spaces', () => {
  const file = 'project/one\u00a0unit.ts';
  const issue = {
    entry: 'example',
    exportName: 'load',
    kind: 'return-type' as const,
    before: { filePath: file, line: 7, column: 1 },
  };
  const declarations = declarationLines([
    { ...issue, memberDeclarations: [{ path: ['value'], before: issue.before }] },
  ]);
  const report = { findings: [finding(file, 7), finding('project/one unit.ts', 5)] };
  const text = [
    ...declarations,
    ...reviewOverview(report, reviewChecks(report)),
    ...formatFindings(report.findings),
  ].join('\n');
  expect(text).not.toContain('\u00a0');
  expect(text).toContain('"project/one\\u00a0unit.ts":7:1');
  expect(text).toContain('project/one unit.ts:5');
});

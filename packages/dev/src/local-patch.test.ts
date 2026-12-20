import { it, expect } from 'vitest';
import { parseLocalPatch } from './local-patch.js';
import { toPublicDiffHunks } from './changes.js';
import { addDiffHeuristicFindings } from './diff-rules.js';
import type { DevReviewFinding } from './contracts.js';

it('separates changed ranges, keeps lexical state within one window and discards context in output', () => {
  const { hunks } = parseLocalPatch(
    [
      'diff --git a/view.ts b/view.ts',
      '@@ -1,9 +1,9 @@',
      '-// removed first',
      ' /* private context',
      '-x <= .25',
      '+x <= .5',
      ' another line',
      '-x <= 2',
      '+x <= 3',
      ' */',
      '-const ok = dt <= 1.20e-3;',
      '+const ok = dt <= 1.50e-3;',
      ' const end = 1;',
      '+const added = 3;',
      ' export {ok};',
    ].join('\n')
  );
  const results = toPublicDiffHunks(hunks);
  expect(results.map((h) => [h.header, h.startLine, h.endLine])).toEqual([
    ['@@ -1 +0,0 @@', 0, 0],
    ['@@ -3 +2 @@', 2, 2],
    ['@@ -5 +4 @@', 4, 4],
    ['@@ -7 +6 @@', 6, 6],
    ['@@ -8,0 +8 @@', 8, 8],
  ]);
  const findings: DevReviewFinding[] = [];
  addDiffHeuristicFindings(findings, hunks);
  expect(findings).toMatchObject([{ line: 6, ruleId: 'threshold', hunkHeader: '@@ -7 +6 @@' }]);
  expect(JSON.stringify({ results, findings })).not.toContain('private context');
});

it('starts new lexical state across disjoint windows and accepts suppressed blank context', () => {
  const { hunks } = parseLocalPatch(
    [
      'diff --git a/a.py b/a.py',
      '@@ -1,3 +1,3 @@',
      ' """',
      '-x < 1',
      '+x < 2',
      ' end',
      '@@ -30,2 +30,2 @@',
      '',
      '-x < 3',
      '+x < 4',
      '\\ No newline at end of file',
    ].join('\n')
  );
  const findings: DevReviewFinding[] = [];
  addDiffHeuristicFindings(findings, hunks);
  expect(findings).toMatchObject([{ line: 31, ruleId: 'threshold', hunkHeader: '@@ -31 +31 @@' }]);
});

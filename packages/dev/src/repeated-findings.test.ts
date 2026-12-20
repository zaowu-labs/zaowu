import { expect, it } from 'vitest';
import { parseLocalPatch } from './local-patch.js';
import { addDiffHeuristicFindings } from './diff-rules.js';
import type { DevReviewFinding } from './contracts.js';

function inspect(code: string[], name = 'input.ts') {
  const diff = [
    'diff --git a/' + name + ' b/' + name,
    '@@ -0,0 +6,' + code.length + ' @@',
    ...code.map((s) => '+' + s),
  ];
  const result: DevReviewFinding[] = [];
  addDiffHeuristicFindings(result, parseLocalPatch(diff.join('\n')).hunks);
  return result;
}

it('keeps line numbers for each matching rule without duplicating calls on the same line', () => {
  const findings = inspect([
    'import cp from "node:child_process";',
    'import * as io from "fs";',
    'cp.exec("hidden argument"); cp.fork(path);',
    'await io.promises.rename(a,b);',
    'await io?.["mkdir"]?.(dst);',
    'cp["fork"](file);',
    'await fetch(url);',
    'await fetch?.(url); await io.rename(a,b);',
  ]);
  expect(findings).toMatchObject([
    { category: 'execution', line: 8, lineEvidence: { total: 2, lines: [8, 11], omitted: 0 } },
    { category: 'filesystem', line: 9, lineEvidence: { total: 3, lines: [9, 10, 13], omitted: 0 } },
    { category: 'network', line: 12, lineEvidence: { total: 2, lines: [12, 13], omitted: 0 } },
  ]);
  expect(JSON.stringify(findings)).not.toContain('hidden argument');
});

it('handles named, destructured and dynamic imports without treating arbitrary methods as effects', () => {
  const findings = inspect([
    'const { fork: run }=require("child_process");',
    'const fs=await import("node:fs/promises");',
    'import { rename as move, copyFile } from "node:fs";',
    'run(file);',
    'await fs.rename(x,y);',
    'move(src,dst);',
    'copyFile(src,dst);',
    'function local(run,fs,move,copyFile){',
    '  run(); fs.rename(); move(); copyFile();',
    '}',
    'const tree = {fork(){}, rename(){}};',
    'tree.fork(); tree.rename(); obj.fs.rename(); /pattern/.exec(text);',
    'fs.rename(file,backup);',
  ]);
  expect(findings).toMatchObject([
    { category: 'execution', line: 9 },
    {
      category: 'filesystem',
      line: 10,
      lineEvidence: { total: 4, lines: [10, 11, 12, 18], omitted: 0 },
    },
  ]);
  expect(findings[0]).not.toHaveProperty('lineEvidence');
});

it('does not infer a Node binding from a type-only import, nested receiver or chained initializer', () => {
  expect(
    inspect([
      'import type * as cp from "child_process";',
      'const renamed=require("node:fs").adapter;',
      'import cache from "./fs";',
      'cp.exec(text); cache.rename(a,b); renamed.copyFile(src,dst);',
    ])
  ).toEqual([]);
});

it('keeps the first 49 and final match without including a duplicate location or literal value', () => {
  const [large, execution] = inspect(
    Array.from({ length: 200 }, (_, i) =>
      i % 2 === 0 ? 'spawn(bin); spawn(other);' : '// no call here'
    )
  );
  expect(large.title).toBe('Large diff hunk');
  expect(execution.lineEvidence).toEqual({
    total: 100,
    lines: [...Array.from({ length: 49 }, (_, i) => 6 + i * 2), 204],
    omitted: 50,
  });
});

it('preserves distinct focused tests and Git command locations and gives actual commands priority over comparisons', () => {
  const results = inspect(
    [
      'expect(text.includes("git reset --hard"));',
      'it.only("private case",fn);',
      'execSync("git reset --hard");',
      'test.only("another case",fn);',
      'execSync("git clean -f");',
    ],
    'checks.test.ts'
  );
  expect(results.find((f) => f.category === 'test')?.lineEvidence?.lines).toEqual([7, 9]);
  expect(results.find((f) => f.category === 'git')).toMatchObject({
    severity: 'warning',
    line: 8,
    lineEvidence: { lines: [8, 10] },
  });
  expect(JSON.stringify(results)).not.toContain('private case');
});

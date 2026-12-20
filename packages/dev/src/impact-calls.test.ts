import { expect, it } from 'vitest';
import ts from 'typescript';
import { annotatePatch } from './impact-patch.js';
import { program } from './impact-compiler.js';
import { parseLocalPatch } from './local-patch.js';
import { addDiffHeuristicFindings } from './diff-rules.js';
import type { DevReviewFinding } from './contracts.js';

function inspect(
  prelude: string[],
  edits: string[],
  prior: string[] = [],
  actual = edits,
  name = 'patch.ts'
) {
  const top = prelude.length + 1;
  const patch = [
    'diff --git a/' + name + ' b/' + name,
    '@@ -' + top + ',' + prior.length + ' +' + top + ',' + edits.length + ' @@',
    ...prior.map((l) => '-' + l),
    ...edits.map((l) => '+' + l),
  ];
  const { hunks } = parseLocalPatch(patch.join('\n'));
  const src = [...prelude, ...actual].join('\r\n');
  const snapshot = program(ts, new Map([[name, src]]), new Set([name]));
  annotatePatch(ts, snapshot, hunks);
  const findings: DevReviewFinding[] = [];
  addDiffHeuristicFindings(findings, hunks);
  return {
    resolved: !!hunks[0].resolvedCalls,
    findings: findings.map((f) => [f.category, ...(f.lineEvidence?.lines ?? [f.line])]),
  };
}

it('uses declarations outside a change and distinguishes method names from calls', () => {
  expect(
    inspect(
      [
        "import type {fork as skip} from 'child_process';",
        "import {promises as files} from 'fs';",
        "import worker from 'node:child_process';",
        "import {rename as move} from 'node:fs/promises';",
        "const {fork: run}=require('child_process');",
        "const fs=await import('node:fs');",
        'const previous=worker.fork(entry);',
      ],
      [
        'files.mkdir(path);',
        "worker?.['exec']?.(job);",
        'move!(file,backup);',
        '(fs as any).promises.rename(src,dst);',
        'run(file);',
        'skip(file);',
        "require('node:fs').copyFile(src,dst);",
        'function inspect(move:any,worker:any){move(); worker.fork();}',
        'const handle=(files:any)=>files.rename();',
        "function test(require:any){const local=require('fs'); local.rename();}",
        'const match=/value/.exec(text);',
        'const repository={fetch() {return 42}};',
        "const action = client.fetch?.('path');",
      ]
    )
  ).toEqual({
    resolved: true,
    findings: [
      ['execution', 9, 12],
      ['filesystem', 8, 10, 11, 14],
      ['network', 20],
    ],
  });
});

it('keeps JS calls from the selected file and suppresses unchanged expressions', () => {
  expect(
    inspect(
      ["const {rename:save}=require('fs');"],
      ['  save(src, dst);', 'save(other, dst);'],
      ['save(src,dst);'],
      undefined,
      'tool.cjs'
    )
  ).toEqual({ resolved: true, findings: [['filesystem', 3]] });
});

it('falls back to the patch for a stale or syntactically incomplete snapshot', () => {
  const importLine = "import {rename as move} from 'fs';";
  for (const [prelude, actual] of [
    [[importLine], ['move(src,dst);', 'removed();']],
    [
      [importLine, 'const broken=;'],
      ['move(src,dst);', 'fetch(url);'],
    ],
  ]) {
    const result = inspect(prelude, ['move(src,dst);', 'fetch(url);'], [], actual);
    expect(result).toEqual({ resolved: false, findings: [['network', prelude.length + 2]] });
  }
});

import { ok as assert } from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** @param {import("./runner.mjs").Contracts} context */
export async function verifyDev({
  validators,
  fixture,
  assertValid,
  runCliJson,
  runCliErrorJson,
  runGit,
}) {
  const apiDir = await fixture('public-api');
  runGit(apiDir, ['init', '--quiet']);
  await writeFile(
    path.join(apiDir, 'package.json'),
    '{"name":"@example/time","exports":"./index.ts"}'
  );
  const file = path.join(apiDir, 'index.ts');
  const baseline = 'export function score(x:number,y=0){return x + y}\nexport const label="demo"';
  await writeFile(file, baseline);
  runGit(apiDir, ['add', '--', '.']);
  const flags = ['dev', 'review', '--worktree', '--public-api', '--strict'];
  for (const [text, exit, issues, gaps] of [
    ['export function score(x:number,y:number){return x + y}', 1, 2, 0],
    ['export * from "./missing";', 1, 0, 1],
    [baseline.replace('x:number', 'x:1'), 1, 1, 0],
    [baseline.replace('return x + y', 'return [x + y]'), 1, 1, 0],
    [baseline.replace('return x + y', 'return String(x + y)'), 1, 1, 0],
    [baseline.replace('x:number', 'x:any'), 1, 0, 1],
    [baseline + '\n// unchanged', 0, 0, 0],
  ]) {
    await writeFile(file, String(text));
    const result = runCliJson(flags, { cwd: apiDir, exit: Number(exit) });
    assertValid('devReview', result);
    assert(result.reviewChecks.apiBreaks === issues && result.reviewChecks.apiGaps === gaps);
  }
  await writeFile(
    path.join(apiDir, 'tsconfig.json'),
    JSON.stringify({ compilerOptions: { types: ['node'], lib: ['dom', 'es2022'] } })
  );
  await writeFile(
    file,
    'export declare function load():Buffer; export declare function panel():HTMLElement;'
  );
  runGit(apiDir, ['add', '--', '.']);
  await writeFile(
    file,
    'export declare function load():Uint8Array; export declare function panel():Element;'
  );
  const mixed = runCliJson(flags, { cwd: apiDir, exit: 1 });
  assertValid('devReview', mixed);
  assert(mixed.impact.publicApi.entries[0].typeEnvironment === 'node20+dom');
  assert(mixed.reviewChecks.apiBreaks === 2 && !mixed.reviewChecks.apiGaps);
  await writeFile(
    file,
    [
      'export type Item<T=string>={key:T};',
      'export type Entry<T>={key:T};',
      'export interface Input {size?:number}',
      'export interface Row {id:number;note?:string;unit?:string;a?:number;b?:number;c?:number;d?:number}',
      'export const options={days:1};',
      'export type Job<T>={task:T};',
    ].join('\n')
  );
  runGit(apiDir, ['add', '--', '.']);
  await writeFile(
    file,
    [
      'export type Item<T>={key:T};',
      'export type Entry<T>={key?:T};',
      'export interface Input {size:number}',
      'export interface Row {id:number}',
      'export const options={};',
      'export type Job<T extends string>={task:T};',
    ].join('\n')
  );
  const shapes = runCliJson(flags, { cwd: apiDir, exit: 1 });
  assertValid('devReview', shapes);
  const api = shapes.impact.publicApi;
  assert(api.checkedTypes === 3 && api.checkedValues === 1 && !api.checkedCallables && !api.gaps);
  const missing = api.issues.find((i) => i.kind === 'lost-member');
  assert(
    missing?.memberPath?.[0] === 'note' &&
      missing.additionalMemberPaths?.length === 4 &&
      missing.memberPathsTruncated === true &&
      missing.memberDeclarations?.length === 5 &&
      missing.memberDeclarations[0].before?.line === 4 &&
      missing.memberDeclarations[0].before?.filePath === 'index.ts' &&
      missing.memberDeclarations[0].path[0] === 'note' &&
      !missing.memberDeclarations[0].after
  );
  for (const invalid of [
    [],
    [{ path: ['note'] }],
    [{ path: ['note'], before: missing.before, afterType: missing.before }],
    [{ path: ['note'], before: { ...missing.before, column: 0 } }],
    [...missing.memberDeclarations, { path: ['d'], before: missing.before }],
  ]) {
    const copy = globalThis.structuredClone(shapes);
    copy.impact.publicApi.issues[api.issues.indexOf(missing)].memberDeclarations = invalid;
    assert(!validators.devReview(copy), 'Invalid declaration evidence passed JSON validation.');
  }
  assert(shapes.reviewChecks.apiBreaks === 6 && new Set(api.issues.map((i) => i.kind)).size === 6);
  runCliErrorJson(['dev', 'review', '--ai', '--public-api'], 'OPTION_VALUE_INVALID', {
    cwd: apiDir,
  });
  const devReviewCliFixture = await fixture('review');

  const sourceDir = path.join(devReviewCliFixture, 'packages', 'dev', 'src');
  const sourceFile = path.join(sourceDir, 'index.ts');

  runGit(devReviewCliFixture, ['init', '--quiet']);
  runGit(devReviewCliFixture, ['config', 'user.email', 'test@example.com']);
  runGit(devReviewCliFixture, ['config', 'user.name', 'test']);

  await writeFile(path.join(devReviewCliFixture, 'README.md'), '# Initial');
  runGit(devReviewCliFixture, ['add', 'README.md']);
  const tree = runGit(devReviewCliFixture, ['write-tree']);
  const initial = runGit(devReviewCliFixture, ['commit-tree', tree, '-m', 'initial']);
  runGit(devReviewCliFixture, ['update-ref', 'HEAD', initial]);

  await mkdir(sourceDir, { recursive: true });
  await writeFile(
    sourceFile,
    [
      'import { execFileSync } from "node:child_process";',
      '',
      'execFileSync("git", ["status"]);',
      'execFileSync("git", ["diff"]);',
      '',
    ].join('\n')
  );
  runGit(devReviewCliFixture, ['add', 'packages/dev/src/index.ts']);

  const cliStatus = runCliJson(['dev', 'status'], { cwd: devReviewCliFixture });
  const cliCommit = runCliJson(['dev', 'commit'], { cwd: devReviewCliFixture });
  assertValid(
    'devReview',
    runCliJson(['dev', 'review', '--base', 'HEAD', '--impact', '--strict'], {
      cwd: devReviewCliFixture,
    })
  );
  const cliReview = runCliJson(['dev', 'review', '--staged'], { cwd: devReviewCliFixture });
  const cliDevSync = runCliJson(['dev', 'sync'], { cwd: devReviewCliFixture });

  assertValid('devStatus', cliStatus);
  assertValid('devCommit', cliCommit);
  assertValid('devReview', cliReview);

  const strictReport = runCliJson(['dev', 'review', '--staged', '--strict'], {
    cwd: devReviewCliFixture,
    exit: 1,
  });
  assertValid('devReview', strictReport);
  assert(
    strictReport.strictPassed === false && strictReport.reviewChecks.warnings > 0,
    'Strict review explains the rejected patch.'
  );
  assertValid(
    'devReview',
    runCliJson(['dev', 'review', '--staged', '--impact'], { cwd: devReviewCliFixture })
  );
  for (const report of [cliReview, cliCommit, strictReport]) {
    const match = report.findings.find((f) => f.category === 'execution');
    assert(
      match.line === 3 &&
        match.lineEvidence?.total === 2 &&
        match.lineEvidence.lines.join(',') === '3,4'
    );
  }
  assertValid('devSync', cliDevSync);
  assert(cliStatus.schemaVersion === 1, 'CLI dev status schemaVersion must be 1.');
  assert(cliDevSync.schemaVersion === 1, 'CLI dev sync schemaVersion must be 1.');
  assert(cliDevSync.status === 'preview', 'CLI dev sync should preview by default.');
  assert(
    cliDevSync.operationPlan?.confirmationRequired === true,
    'CLI dev sync preview should require confirmation.'
  );
  assert(
    cliDevSync.operationPlan?.executes?.includes('git reset --hard <verified-origin-commit>'),
    'CLI dev sync preview should disclose its hard reset target.'
  );
  assert(
    cliDevSync.operationPlan?.subjects?.some((subject) => subject.startsWith('git-head:')),
    'CLI dev sync preview should bind the current HEAD.'
  );
  assert(
    cliDevSync.operationPlan?.subjects?.some((subject) =>
      /^git-status-sha256:[a-f0-9]{64}$/.test(subject)
    ),
    'CLI dev sync preview should bind the current Git status.'
  );
  assert(
    cliStatus.operationPlan?.executes?.includes(
      'git status --porcelain=v1 --branch --untracked-files=normal'
    ),
    'CLI dev status operation plan should disclose git status.'
  );
  assert(cliCommit.schemaVersion === 1, 'CLI dev commit schemaVersion must be 1.');
  assert(
    cliCommit.suggestion?.title === cliCommit.message,
    'CLI dev commit suggestion title must match message.'
  );
  assert(
    cliCommit.findings.some((finding) => finding.title === 'Shell execution added'),
    'CLI dev commit should expose deterministic shell-execution findings.'
  );
  assert(
    cliCommit.operationPlan?.reads?.includes('staged git diff'),
    'CLI dev commit operation plan should disclose staged diff reads.'
  );
  assert(
    cliCommit.operationPlan?.executes?.includes('git diff --cached'),
    'CLI dev commit operation plan should disclose git diff execution.'
  );
  assert(
    cliReview.summary.files.includes('packages/dev/src/index.ts'),
    'CLI dev review should expose staged fixture files.'
  );
  assert(
    cliReview.findings.some((finding) => finding.title === 'Shell execution added'),
    'CLI dev review should expose deterministic shell-execution findings.'
  );
  assert(
    cliReview.findings.some(
      (finding) =>
        finding.title === 'Shell execution added' &&
        Number.isInteger(finding.line) &&
        finding.line > 0
    ),
    'CLI dev review should expose line-specific findings.'
  );
  await writeFile(
    path.join(devReviewCliFixture, 'tools.py'),
    'def run(n): pass\nrun(*[])\nrun(**opts)\nrun(1, 2, *rows)\n'
  );

  runGit(devReviewCliFixture, ['add', '--', 'tools.py']);
  await writeFile(
    path.join(devReviewCliFixture, 'optional.ts'),
    'export function run(f?:()=>string){return f();}\nexport function missing():number{}\nexport function allowed(phase:"ready"){return phase==="active"}'
  );
  await writeFile(path.join(devReviewCliFixture, 'extra.py'), 'from tools import run\nrun()\n');
  const local = runCliJson(['dev', 'review', '--worktree', '--impact', '--include-untracked'], {
    cwd: devReviewCliFixture,
  });
  assertValid('devReview', local);
  assertValid(
    'devReview',
    runCliJson(['dev', 'review', '--worktree', '--impact', '--include-untracked', '--strict'], {
      cwd: devReviewCliFixture,
      exit: 1,
    })
  );
  assert(
    local.impact.untracked.included.includes('extra.py') &&
      local.impact.issues.some((i) => i.kind === 'nullability' && i.code === 2722) &&
      local.impact.issues.some((i) => i.kind === 'comparison' && i.code === 2367) &&
      local.impact.issues.some((i) => i.kind === 'return' && i.code === 2355),
    'Include eligible new files on request.'
  );
  const pythonReview = runCliJson(['dev', 'review', '--staged', '--impact'], {
    cwd: devReviewCliFixture,
  });
  assertValid('devReview', pythonReview);
  assert(
    pythonReview.impact.python.issues[0]?.kind === 'missing-argument' &&
      pythonReview.impact.python.dynamicCallsChecked === 1 &&
      pythonReview.impact.python.issues[1]?.dynamicArguments === true &&
      pythonReview.impact.python.issues[1]?.kind === 'too-many-positional' &&
      pythonReview.impact.python.skippedExamples[0].line === 3 &&
      pythonReview.impact.python.skippedExamples[0].reason === 'dynamicArguments',
    'Check the Python issue schema.'
  );

  const emptyDevCliFixture = await fixture('empty');
  runGit(emptyDevCliFixture, ['init', '--quiet']);
  runCliErrorJson(['dev', 'commit'], 'NO_STAGED_CHANGES', { cwd: emptyDevCliFixture });
  runCliErrorJson(['dev', 'review', '--staged'], 'NO_CHANGES_TO_REVIEW', {
    cwd: emptyDevCliFixture,
  });

  const inspectText = async (lines) => {
    await writeFile(path.join(emptyDevCliFixture, 'check.mjs'), lines.join('\n') + '\n');
    runGit(emptyDevCliFixture, ['add', 'check.mjs']);
    const report = runCliJson(['dev', 'review', '--staged'], { cwd: emptyDevCliFixture });
    assertValid('devReview', report);
    return report.findings.find((f) => f.category === 'git');
  };
  // Reuse the exact command disclosed by the CLI in a generated assertion.
  // The fixture is staged and inspected as text. It is never loaded.
  const reset = cliDevSync.operationPlan.executes.find((item) => item.startsWith('git reset '));
  const expectedText = `plan.executes.includes(${JSON.stringify(reset)});`;
  const note = await inspectText([expectedText]);
  assert(
    note?.severity === 'info' && note.line === 1,
    'A preview comparison should be informational.'
  );
  const actual = await inspectText([
    expectedText,
    "spawnSync('git', [",
    "  'reset',",
    "  '--hard'",
    ']);',
  ]);
  assert(
    actual?.severity === 'warning' && actual.line === 2,
    'Prefer the actual multiline invocation.'
  );
}

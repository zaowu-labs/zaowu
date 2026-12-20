import { ok as assert } from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { rejectedOutput } from '../rejected-output.mjs';
import { checkStrictReview } from '../contracts/semantics.mjs';
export function verifyReview(zw, appDir) {
  // Use an isolated index and leave any enclosing checkout untouched.
  const git = (...args) => execFileSync('git', args, { cwd: appDir, stdio: 'pipe' });
  git('init', '--quiet');
  // The dependency tree and package archives belong to the installer,
  // not the sample change under review.
  writeFileSync(path.join(appDir, '.gitignore'), '/node_modules/\n/tarballs/\n', { flag: 'wx' });
  writeFileSync(path.join(appDir, 'api.ts'), 'export function f(n:number){}');
  writeFileSync(path.join(appDir, 'caller.ts'), 'import {f} from "./api";\nf(1);');
  writeFileSync(path.join(appDir, 'limit.py'), 'def ok(t):\n    return t < 1.2e-3\n');
  git('add', '--', 'api.ts', 'caller.ts', 'limit.py');
  writeFileSync(path.join(appDir, 'api.ts'), 'export function f(n:string){}');
  git('config', 'user.name', 'fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  const base = git('commit-tree', git('write-tree').toString().trim(), '-m', 'base')
    .toString()
    .trim();
  git('update-ref', 'HEAD', base);
  const empty = JSON.parse(zw(['dev', 'review', '--base', 'HEAD', '--json']));
  assert(
    empty.range?.mergeBase === base && empty.findings.length === 0,
    'Committed review must ignore the working tree.'
  );
  writeFileSync(path.join(appDir, 'limit.py'), 'def ok(t):\n    return t <= 1.4e-3\n');
  const review = JSON.parse(zw(['dev', 'review', '--impact', '--worktree', '--json']));
  assert(
    ['threshold', 'boundary'].every((rule) =>
      review.findings.some((f) => f.ruleId === rule && f.filePath === 'limit.py' && f.line === 2)
    ),
    'Installed review must find the limit and boundary changes together.'
  );
  const impact = review.impact;
  writeFileSync(path.join(appDir, 'limit.py'), 'def ok(t):\n    return t < 1.2e-3\n');
  assert(
    impact.issues.some((i) => i.filePath === 'caller.ts' && i.code === 2345),
    'Installed CLI must include the impact compiler and find the broken call.'
  );

  function rejectedReview() {
    try {
      zw(['dev', 'review', '--impact', '--worktree', '--strict', '--json']);
    } catch (error) {
      return JSON.parse(rejectedOutput(error));
    }
    throw new Error('Expected strict review to reject incompatible calls.');
  }
  const rejection = rejectedReview();

  checkStrictReview(rejection, 1);
  assert(
    rejection?.strictPassed === false && rejection.reviewChecks.callerErrors === 1,
    'Installed strict review must return its report even on exit 1.'
  );
  writeFileSync(path.join(appDir, 'api.ts'), 'export function f(n:number){}');
  writeFileSync(path.join(appDir, 'caller.ts'), 'import {f} from "./api";\nf("wrong");');
  const edited = JSON.parse(zw(['dev', 'review', '--worktree', '--impact', '--json'])).impact;
  assert(
    edited.directChecks === 1 && edited.issues[0]?.code === 2345,
    'Installed CLI should find the caller-only regression.'
  );
  writeFileSync(
    path.join(appDir, 'standalone.ts'),
    'export const n:number="wrong";\nexport function run(f?:()=>void){f()}\nexport function missing():number{}\nconst row={run_id:1}; row["sample_id"];\nexport function allowed(phase:"ready"){switch(phase){case "active":return true}}'
  );
  const solo = JSON.parse(
    zw(['dev', 'review', '--worktree', '--impact', '--include-untracked', '--json'])
  ).impact;
  assert(
    solo.standaloneChecks >= 1 &&
      solo.issues.some(
        (i) => i.filePath === 'standalone.ts' && i.kind === 'property' && i.code === 7053
      ) &&
      solo.issues.some((i) => i.kind === 'nullability' && i.code === 2722) &&
      solo.issues.some((i) => i.kind === 'comparison' && i.code === 2678) &&
      solo.issues.some((i) => i.kind === 'return' && i.code === 2355) &&
      solo.issues.some((issue) => issue.filePath === 'standalone.ts' && issue.code === 2322),
    'Installed review must inspect standalone changes.'
  );
  writeFileSync(path.join(appDir, 'standalone.ts'), 'export const n:number=1;\n');
  git('add', '--', 'standalone.ts');
  writeFileSync(path.join(appDir, 'api.py'), 'def score(n, weight=1): pass\n');
  writeFileSync(
    path.join(appDir, 'use.py'),
    'from api import score\nscore(*(2, 3))\nscore(*unknown)\nscore(x for k,x in rows)\nscore(1, 2, *rows)\n'
  );
  git('add', '--', 'api.py', 'use.py');
  writeFileSync(path.join(appDir, 'api.py'), 'def score(n, *, weight=1): pass\n');
  const mixed = rejectedReview();
  assert(
    mixed.impact.python.issues[0]?.kind === 'too-many-positional' &&
      mixed.impact.python.checkedCalls === 3 &&
      mixed.impact.python.dynamicCallsChecked === 1 &&
      mixed.impact.python.issues[1]?.line === 5 &&
      mixed.impact.python.issues[1]?.dynamicArguments === true &&
      mixed.impact.python.skippedExamples[0]?.line === 3 &&
      mixed.reviewChecks.callerErrors === 3,
    'Installed CLI must check both Python and TypeScript callers.'
  );
  writeFileSync(path.join(appDir, 'new.py'), 'from api import score\nscore()\n');
  mkdirSync(path.join(appDir, 'checks'));
  writeFileSync(path.join(appDir, 'checks/units.py'), 'def report(value, *, unit): pass\n');
  writeFileSync(
    path.join(appDir, 'checks/test.py'),
    'from units import report\nif __name__ == "__main__": report(1)\n'
  );
  const newlyAdded = JSON.parse(
    zw(['dev', 'review', '--worktree', '--impact', '--include-untracked', '--json'])
  );
  assert(
    newlyAdded.impact.python.issues.some(
      (i) =>
        i.source === 'checks/units.py' &&
        i.filePath === 'checks/test.py' &&
        i.kind === 'missing-argument'
    ) &&
      newlyAdded.impact.untracked.included.includes('new.py') &&
      newlyAdded.impact.python.issues.some(
        (i) => i.filePath === 'new.py' && i.kind === 'missing-argument'
      ),
    'Installed CLI must check new local modules before staging.'
  );
  mkdirSync(path.join(appDir, 'timing'));
  writeFileSync(
    path.join(appDir, 'timing/package.json'),
    '{"name":"@fixtures/timing","exports":"./index.ts"}'
  );
  const source = path.join(appDir, 'timing/index.ts');
  writeFileSync(source, 'export function read(x=0){return x}');
  git('add', '--', 'timing');
  writeFileSync(source, 'export function read(x:number){return x}');
  const api = JSON.parse(zw(['dev', 'review', '--worktree', '--public-api', '--json'])).impact
    .publicApi;
  assert(
    api.issues.some(
      (i) => i.entry === '@fixtures/timing' && i.exportName === 'read' && i.argumentCount === 0
    ),
    'Installed review must compare public functions without local callers.'
  );
  writeFileSync(source, 'export function read(x=0){return String(x)}');
  const typed = JSON.parse(zw(['dev', 'review', '--worktree', '--public-api', '--json'])).impact
    .publicApi;
  assert(
    typed.checkedCallables >= 1 &&
      typed.issues.some(
        (i) => i.entry === '@fixtures/timing' && i.exportName === 'read' && i.kind === 'return-type'
      ),
    'Installed review must compare typed results independently of arity.'
  );
  writeFileSync(
    path.join(appDir, 'timing/tsconfig.json'),
    JSON.stringify({ compilerOptions: { types: ['node'] } })
  );
  writeFileSync(source, 'export declare function read():Buffer; export const dir=process.cwd;');
  git('add', '--', 'timing');
  writeFileSync(
    source,
    'export declare function read():Uint8Array; export const dir=(n:number)=>String(n);'
  );
  const platform = JSON.parse(zw(['dev', 'review', '--worktree', '--public-api', '--json'])).impact
    .publicApi;
  assert(
    platform.entries.some(
      (e) => e.entry === '@fixtures/timing' && e.typeEnvironment === 'node20'
    ) &&
      platform.issues.some((i) => i.exportName === 'read' && i.kind === 'return-type') &&
      platform.issues.some(
        (i) => i.exportName === 'dir' && i.kind === 'call-arity' && i.argumentCount === 0
      ),
    'Installed review must supply Node declarations and resolve platform function aliases.'
  );

  writeFileSync(
    source,
    'export type Page<T>={rows:T[];total:number}; export const config={size:10}'
  );
  git('add', '--', 'timing');
  writeFileSync(source, 'export type Page<T>={rows?:T[];total?:number}; export const config={}');
  const shapes = JSON.parse(zw(['dev', 'review', '--worktree', '--public-api', '--json'])).impact
    .publicApi;
  assert(
    shapes.checkedTypes >= 1 &&
      shapes.checkedValues >= 1 &&
      shapes.issues.some(
        (i) =>
          i.exportName === 'Page' &&
          i.kind === 'type-output' &&
          i.memberPath?.[0] === 'rows' &&
          i.additionalMemberPaths?.[0]?.[0] === 'total' &&
          i.memberDeclarations?.[0]?.before?.filePath === 'timing/index.ts' &&
          i.memberDeclarations[0].after?.filePath === 'timing/index.ts' &&
          i.memberDeclarations[1]?.path[0] === 'total'
      ) &&
      shapes.issues.some((i) => i.exportName === 'config' && i.kind === 'value-type'),
    'Installed review must compare generic type exports and non-callable values.'
  );
  writeFileSync(
    path.join(appDir, 'effects.ts'),
    [
      "import { writeFile as save } from 'node:fs/promises';",
      'interface Store { writeFile(text: string): void }',
      "export async function persist(text: string){ await save?.('result.txt',text); }",
      '',
    ].join('\n'),
    { flag: 'wx' }
  );
  git('add', '--', 'effects.ts');
  const effects = JSON.parse(zw(['dev', 'review', '--staged', '--json'])).findings.filter(
    (f) => f.filePath === 'effects.ts' && f.category === 'filesystem'
  );
  assert(
    effects.length === 1 && effects[0].line === 3,
    'Installed review must point to the optional alias call and skip the method signature.'
  );
}

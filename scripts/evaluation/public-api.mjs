import { mkdirSync } from 'node:fs';
import path from 'node:path';

// All consumers are external. The original package still has a valid entry
// module after a breaking edit, so caller diagnostics alone cannot detect it.
export function packageChanges({ cwd, git, put, check }) {
  mkdirSync(path.join(cwd, 'timing'));
  put('timing/package.json', JSON.stringify({ name: '@fixtures/timing', exports: './index.ts' }));
  put('timing/index.ts', 'export * from "./read";\n');
  const old = 'export function read(ms=0){return ms}\nexport const label="time";\n';
  const next = 'export function read(ms:number){return ms}\n';
  put('timing/read.ts', old);
  git('add', '--', '.');
  put('timing/read.ts', next);
  const flags = ['dev', 'review', '--worktree', '--public-api', '--strict'];
  const evidence = ({ reviewChecks, strictPassed, impact: { publicApi: api } }) => [
    strictPassed,
    reviewChecks.callerErrors,
    reviewChecks.apiBreaks,
    reviewChecks.apiGaps,
    api.issues.map((i) => [i.entry, i.exportName, i.kind, i.argumentCount ?? null, i.before.line]),
  ];
  check(
    'dev',
    'detect lost compatibility without any in-repository callers',
    flags,
    [
      false,
      0,
      2,
      0,
      [
        ['@fixtures/timing', 'read', 'call-arity', 0, 1],
        ['@fixtures/timing', 'label', 'removed-export', null, 2],
      ],
    ],
    evidence,
    { exit: 1 }
  );
  put('timing/read.ts', old.replace('ms=0', 'ms=1'));
  check(
    'dev',
    'preserve the old call shape after changing an implementation',
    flags,
    [true, 0, 0, 0, []],
    evidence
  );
  put('timing/index.ts', 'export * from "./missing";\n');
  check(
    'dev',
    'separate an unavailable re-export from a removed public name',
    flags,
    [false, 0, 1, 'incomplete-surface'],
    (r) => [
      r.strictPassed,
      r.reviewChecks.apiBreaks,
      r.reviewChecks.apiGaps,
      r.impact.publicApi.examples[0].reason,
    ],
    { exit: 1 }
  );
  put('timing/index.ts', 'export * from "./read";\n');
  const contract = [
    'export declare function read(id:number|string):number;',
    'export declare function name(id:number):string;',
    'export declare function store(input:{id:number;tag?:string}):void;',
    'export declare function batch(file:string):Promise<string[]>;',
    'export declare function update(value:string):number;',
  ];
  put('timing/read.ts', contract.join('\n'));
  git('add', '--', '.');
  const compatible = contract.join('\n').replace('value:string):number', 'value:string|number):1');
  put(
    'timing/read.ts',
    compatible
      .replace('id:number|string', 'id:number')
      .replace('):string;', '):string|null;')
      .replace('tag?:', 'tag:')
      .replace('string[]', '(string|null)[]')
  );
  const typed = (r) => {
    const api = r.impact.publicApi;
    return [
      r.strictPassed,
      r.reviewChecks.callerErrors,
      r.reviewChecks.apiBreaks,
      r.reviewChecks.apiGaps,
      api.checkedCallables,
      api.issues.map((i) => [i.exportName, i.kind, i.parameter ?? null, i.memberPath ?? null]),
    ];
  };
  check(
    'dev',
    'find narrowed inputs and nullable results in re-exported functions',
    flags,
    [
      false,
      0,
      4,
      0,
      5,
      [
        ['read', 'parameter-type', 1, null],
        ['name', 'return-type', null, null],
        ['store', 'parameter-type', 1, ['tag']],
        ['batch', 'return-type', null, ['[]']],
      ],
    ],
    typed,
    { exit: 1 }
  );
  put('timing/read.ts', compatible);
  check(
    'dev',
    'accept wider parameters and more precise results',
    flags,
    [true, 0, 0, 0, 5, []],
    typed
  );

  platformChanges({ put, git, check }, flags);
}

function platformChanges({ put, git, check }, flags) {
  put('timing/tsconfig.json', JSON.stringify({ compilerOptions: { types: ['node'] } }));
  const original = [
    'import type { Readable } from "node:stream";',
    'export declare function read(input:Readable):Buffer;',
    'export declare function start(signal:AbortSignal):void;',
    'export declare function configure(env:NodeJS.ProcessEnv):void;',
    'export declare function safe(buf:Buffer):number;',
    'export const directory=process.cwd;',
  ].join('\n');
  put('timing/read.ts', original);
  git('add', '--', 'timing');
  const platform = ({ strictPassed, reviewChecks, impact: { publicApi: api } }) => [
    strictPassed,
    reviewChecks.callerErrors,
    reviewChecks.apiBreaks,
    reviewChecks.apiGaps,
    api.entries.find((e) => e.entry === '@fixtures/timing')?.typeEnvironment ?? null,
    api.checkedCallables,
    api.issues.map((i) => [i.exportName, i.kind, i.argumentCount ?? null]),
  ];
  const safe = original.replace('buf:Buffer):number', 'buf:Uint8Array):1');
  put(
    'timing/read.ts',
    safe
      .replace('):Buffer;', '):Uint8Array;')
      .replace('signal:AbortSignal', 'signal:AbortSignal & {job:string}')
      .replace('env:NodeJS.ProcessEnv', 'env:NodeJS.ProcessEnv & {job:string}')
      .replace('process.cwd', '(id:number)=>String(id)')
  );
  check(
    'dev',
    'identify typed Node inputs, buffers and inferred platform functions',
    flags,
    [
      false,
      0,
      4,
      0,
      'node20',
      4,
      [
        ['directory', 'call-arity', 0],
        ['read', 'return-type', null],
        ['start', 'parameter-type', null],
        ['configure', 'parameter-type', null],
      ],
    ],
    platform,
    { exit: 1 }
  );
  put('timing/read.ts', safe);
  check(
    'dev',
    'accept wider buffer inputs and unchanged platform aliases',
    flags,
    [true, 0, 0, 0, 'node20', 5, []],
    platform
  );

  put(
    'timing/tsconfig.json',
    JSON.stringify({ compilerOptions: { lib: ['DOM', 'ES2022'], types: [] } })
  );
  put('timing/read.ts', 'export declare function cards():Promise<HTMLElement[]>;');
  git('add', '--', 'timing');
  put('timing/read.ts', 'export declare function cards():Promise<Element[]>;');
  check(
    'dev',
    'track a broadened browser element type through a promise and array',
    flags,
    [false, 0, 1, 0, 'dom', 1, [['cards', 'return-type', null]]],
    platform,
    { exit: 1 }
  );
}

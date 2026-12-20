import { it, expect } from 'vitest';
import ts from 'typescript';
import { compareImpact } from './impact.js';
import { comparePublicApi } from './public-api.js';
import { program } from './impact-compiler.js';

const manifest = (options: object = {}) =>
  JSON.stringify({ name: '@lab/time', exports: './index.js', ...options });
type Files = Record<string, string>;
function check(before: Files, after: Files) {
  const make = (revision: Files) =>
    program(ts, new Map(Object.entries(revision)), new Set(Object.keys(revision)));
  return comparePublicApi(ts, make(before), make(after));
}
const compare = (before: string, after: string) => {
  const source = (text: string) => ({ 'package.json': manifest(), 'index.ts': text });
  return check(source(before), source(after));
};
it('compares public paths, aliases, overload holes, constructors and type-only names without local callers', () => {
  const common = {
    'package.json': manifest({
      exports: {
        '.': { types: './dist/index.d.ts', import: './dist/index.js' },
        './types': './dist/kinds.js',
      },
    }),
    'src/kinds.ts': 'export interface Unit { n:number }',
  };
  const report = check(
    {
      ...common,
      'src/index.ts':
        'export * from "./tools";\nexport { default } from "./tools";\nexport type { Unit } from "./kinds";',
      'src/tools.ts': [
        'export function measure(x=1){ return x }',
        'export default class Clock { constructor(t:number){} }',
        'export const label = "private-contents"',
        'export class UnitName {}',
        'export declare function read():string;',
        'export declare function read(x:number):string;',
        'export declare function read(x:number,y:number):string;',
      ].join('\n'),
    },
    {
      ...common,
      'src/index.ts': [
        'export function measure(x:number){return x}',
        'export default class Clock { constructor(t:number, zone:string){} }',
        'export interface UnitName {}',
        'export declare function read():string;',
        'export declare function read(x:number,y:number):string;',
      ].join('\n'),
    }
  );
  expect(report).toMatchObject({ checkedEntries: 2, checkedExports: 7, gaps: 0, omitted: 0 });
  expect(report.issues).toHaveLength(6);
  expect(report.issues).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        exportName: 'measure',
        kind: 'call-arity',
        argumentCount: 0,
        before: expect.objectContaining({ filePath: 'src/tools.ts', line: 1 }),
      }),
      expect.objectContaining({ exportName: 'read', kind: 'call-arity', argumentCount: 1 }),
      expect.objectContaining({ exportName: 'default', kind: 'construct-arity', argumentCount: 1 }),
      expect.objectContaining({ exportName: 'label', kind: 'removed-export' }),
      expect.objectContaining({ exportName: 'UnitName', kind: 'lost-value' }),
      expect.objectContaining({ exportName: 'Unit', kind: 'removed-export', entry: '@lab/time' }),
    ])
  );
  expect(JSON.stringify(report)).not.toContain('private-contents');
});
it('preserves a moved export and detects a type-only re-export or loss of a type name', () => {
  const old = {
    'package.json': manifest(),
    'index.ts': 'export class Metric {}\nexport const value=(n:number)=>n;\nexport interface Id {}',
  };
  const next = {
    'other/package.json': manifest(),
    'other/index.ts':
      'export type { Metric } from "./secondary";\nexport {current as value} from "./secondary";\nexport const Id=1;',
    'other/secondary.ts':
      'export class Metric {}\nexport function current(renamed=1) {return renamed}',
  };
  const api = check(old, next);
  expect(api.gaps).toBe(0);
  expect(api.issues.map((x) => [x.exportName, x.kind]).sort()).toEqual([
    ['Id', 'lost-type'],
    ['Metric', 'lost-value'],
  ]);
});
it('tracks dropped subpaths and removed packages, excluding private packages', () => {
  const old = {
    'lib/package.json': manifest({ exports: { '.': './index.ts', './extras': './index.ts' } }),
    'lib/index.ts': 'export const a=1;',
    'app/package.json': manifest({ private: true, name: 'app' }),
    'app/index.ts': 'export const b=1;',
  };
  expect(check(old, {})).toMatchObject({
    gaps: 0,
    issues: [
      { entry: '@lab/time', kind: 'removed-entry' },
      { entry: '@lab/time/extras', kind: 'removed-entry' },
    ],
  });
  expect(check(old, { ...old, 'lib/package.json': manifest() })).toMatchObject({
    gaps: 0,
    checkedExports: 1,
    issues: [{ entry: '@lab/time/extras', kind: 'removed-entry' }],
  });
});
it('checks tuple rest, defaulted parameters, abstract classes, disappeared calls and optional expansion', () => {
  const first = [
    'export function log(this: object,...args:[number,string?]){}',
    'export function send(a:number,b=1){}',
    'export class Used{}',
    'export function measure(x:number){}',
    'export function widen(v:number){}',
    'export function later(a=0,b:number){}',
  ];
  const after = [
    'export function log(...args:[number]){}',
    'export function send(...args:number[]){}',
    'export abstract class Used{}',
    'export const measure=0',
    'export function widen(v?:number){}',
    'export function later(a:number,b:number){}',
  ];
  const r = compare(first.join('\n'), after.join('\n'));
  expect(r.gaps).toBe(0);
  expect(r.issues.map((i) => [i.exportName, i.kind, i.argumentCount]).sort()).toEqual([
    ['Used', 'construct-arity', 0],
    ['later', 'signature-type', undefined],
    ['log', 'call-arity', 2],
    ['measure', 'call-arity', 1],
    ['send', 'signature-type', undefined],
  ]);
});
it('refuses to turn ambiguous and incomplete export sets into named deletions', () => {
  const old = { 'package.json': manifest(), 'index.ts': 'export const x=1' };
  for (const [files, reason] of [
    [{}, 'no-public-entry'],
    [{ ...old, 'nested/package.json': manifest() }, 'ambiguous-package'],
    [{ ...old, 'package.json': '{' }, 'invalid-manifest'],
    [{ ...old, 'package.json': manifest({ exports: './missing.js' }) }, 'unresolved-entry'],
    [
      { ...old, 'package.json': manifest({ exports: { './*': './src/*.ts' } }) },
      'unsupported-entry',
    ],
    [{ ...old, 'index.ts': 'export * from "./missing"' }, 'incomplete-surface'],
    [{ ...old, 'index.ts': 'export const = ' }, 'incomplete-surface'],
    [{ ...old, 'index.ts': 'export * from "external"' }, 'incomplete-surface'],
  ] as const) {
    expect(check(reason === 'no-public-entry' ? {} : old, files)).toMatchObject({
      gaps: 1,
      examples: [{ reason }],
      issues: [],
    });
  }
});
it('bounds details while preserving totals for strict mode', () => {
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => 'export const item' + i + ' = 1;').join('\n');
  const api = compare(many(68), many(1));
  expect(api.issues).toHaveLength(50);
  expect(api).toMatchObject({ checkedExports: 68, omitted: 17, gaps: 0 });
  const old = {
    'package.json': manifest({
      exports: Object.fromEntries(
        Array.from({ length: 21 }, (_, i) => ['./p' + i, './unknown.ts'])
      ),
    }),
  };
  expect(check(old, old)).toMatchObject({ issues: [], gaps: 21, examples: expect.any(Array) });
  expect(check(old, old).examples).toHaveLength(10);
});
it('keeps ordinary impact reports stable and treats unsupported spread types as unknown', () => {
  const files = new Map([
    ['package.json', manifest()],
    ['index.ts', 'export function f(...input:[number]|[number,number]){}'],
  ]);
  expect(compareImpact(ts, files, files, new Set())).not.toHaveProperty('publicApi');
  const updated = new Map(files).set('index.ts', 'export function f(x:number){}');
  expect(
    compareImpact(ts, files, updated, new Set(['index.ts']), { publicApi: true }).publicApi
  ).toMatchObject({
    issues: [],
    gaps: 1,
    examples: [{ reason: 'unknown-signature', exportName: 'f' }],
  });
});

it('keeps untyped JavaScript arguments optional until annotated with JSDoc', () => {
  const js = (body: string) => ({ 'package.json': manifest(), 'index.js': body });
  const loose = js('export function take(x) {return x}');
  const defaulted = js('export function take(x=0) {return x}');
  const typed = js('/** @param {number} x */\nexport function take(x) {return x}');
  const optional = js('/** @param {number} [x] */\nexport function take(x) {return x}');
  expect(check(defaulted, loose)).toMatchObject({ gaps: 0, issues: [] });
  expect(check(loose, optional)).toMatchObject({ gaps: 0, issues: [] });
  expect(check(loose, typed).issues).toMatchObject([{ kind: 'call-arity', argumentCount: 0 }]);
});

it('points to the correct old manifest key when an entry disappears', () => {
  const before = {
    'lib/index.ts': 'export const k=1',
    'lib/package.json': [
      '{',
      '  "name":"clock",',
      '  "exports":{',
      '    ".":"./index.ts",',
      '    "./v1":"./index.ts"',
      '  }',
      '}',
    ].join('\n'),
  };
  const after = {
    ...before,
    'lib/package.json': manifest({ name: 'clock', exports: './index.ts' }),
  };
  const api = check(before, after);
  expect(api.entries).toEqual([
    {
      entry: 'clock',
      before: 'lib/index.ts',
      after: 'lib/index.ts',
      checkedExports: 1,
      typeEnvironment: 'es2022',
    },
    { entry: 'clock/v1', before: 'lib/index.ts', checkedExports: 0 },
  ]);
  expect(api.issues).toEqual([
    {
      entry: 'clock/v1',
      kind: 'removed-entry',
      before: { filePath: 'lib/package.json', line: 5, column: 5 },
    },
  ]);
});

it('does not silently replace an unresolved explicit main with a coincidental index file', () => {
  const old = { 'package.json': manifest(), 'index.ts': 'export const data=0' };
  expect(
    check(old, { ...old, 'package.json': '{"name":"@lab/time","main":"./missing.js"}' })
  ).toMatchObject({
    issues: [],
    gaps: 1,
    examples: [{ reason: 'unresolved-entry' }],
  });
});

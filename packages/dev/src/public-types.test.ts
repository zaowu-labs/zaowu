import { expect, it } from 'vitest';
import ts from 'typescript';
import { comparePublicApi } from './public-api.js';
import { program } from './impact-compiler.js';

const pkg = JSON.stringify({ name: 'sample', exports: './index.js' });
function snapshot(text: string, files: Record<string, string> = {}) {
  const sources = new Map(Object.entries({ 'package.json': pkg, 'index.ts': text, ...files }));
  return program(ts, sources, new Set(sources.keys()));
}
const compare = (before: string, after: string) =>
  comparePublicApi(ts, snapshot(before), snapshot(after));

it('locates tightened payloads and nullable results while accepting wider inputs and narrower outputs', () => {
  const old = [
    'export declare function send(id:number, payload:{tag?:string}):void;',
    'export declare function load(): Promise<string[]>;',
    'export declare function read(v:number):string;',
    'export const version = "1";',
  ].join('\n');
  const next = old
    .replace('tag?:', 'tag:')
    .replace('string[]', '(string|null)[]')
    .replace('v:number):string', 'renamed:number | string):"private-value"');
  const api = compare(old, next);
  expect(api).toMatchObject({
    checkedExports: 4,
    checkedCallables: 3,
    gaps: 0,
    issues: [
      {
        exportName: 'send',
        kind: 'parameter-type',
        parameter: 2,
        before: { line: 1 },
        after: { line: 1 },
      },
      { exportName: 'load', kind: 'return-type', before: { line: 2 } },
    ],
  });
  expect(JSON.stringify(api)).not.toContain('private-value');
});

it('resolves identical aliases against each snapshot and follows renamed imports in a cycle', () => {
  const version = (dir: string, field: string) =>
    snapshot('export {default as lookup} from "./read";', {
      'tsconfig.json': JSON.stringify({
        compilerOptions: { paths: { '@model': ['./' + dir + '/api.ts'] } },
      }),
      'read.ts':
        'import type {Result} from "@model"; export default function read():Result {throw 0}',
      [dir + '/api.ts']:
        `import type {Link} from "./link";export interface Result {value:${field};link?:Link}`,
      [dir + '/link.ts']: 'import type {Result} from "./api";export type Link = {next:Result};',
    });
  const base = version('v1', 'string');
  expect(comparePublicApi(ts, base, version('v2', 'string'))).toMatchObject({
    gaps: 0,
    issues: [],
    checkedCallables: 1,
  });
  expect(comparePublicApi(ts, base, version('v2', 'string | null'))).toMatchObject({
    gaps: 0,
    checkedCallables: 1,
    issues: [{ exportName: 'lookup', kind: 'return-type', after: { filePath: 'read.ts' } }],
  });
});

it('checks same-arity overloads, type predicates, constructor types and generic constraints', () => {
  const old = [
    'export declare function read(x:"a"):1;',
    'export declare function read(x:"b"):2;',
    'export declare class Store {constructor(x:string)}',
    'export declare function id<T>(x:T):T;',
    'export declare function isName(x:unknown):x is string;',
  ].join('\n');
  const api = compare(
    old,
    old
      .replace('x:"b"', 'x:"c"')
      .replace('x:string', 'x:number')
      .replace('<T>', '<T extends number>')
      .replace('x is string', 'boolean')
  );
  expect(api).toMatchObject({ checkedCallables: 4, gaps: 0 });
  expect(api.issues.map((i) => i.exportName).sort()).toEqual(['Store', 'id', 'isName', 'read']);
  expect(api.issues.every((i) => i.kind === 'signature-type')).toBe(true);
});

it('does not claim nominal incompatibilities when an unchanged copy also fails assignment', () => {
  const code = 'export class Timer {private value=1}\nexport declare function create():Timer;';
  expect(compare(code, code.replace('=1', '=2'))).toMatchObject({
    checkedCallables: 0,
    gaps: 2,
    issues: [],
    examples: [{ reason: 'unknown-types' }, { reason: 'unknown-types' }],
  });
});

it('keeps independent evidence when a declaration is unavailable', () => {
  const code = [
    'import type {Data} from "external";',
    'export declare function read(x:{d?:Data}):string;',
    'export declare function send(x:string):Promise<Data>;',
    'export declare function list():Promise<Data[]>;',
    'export declare function save(x:any):void;',
  ].join('\n');
  const api = compare(
    code,
    code.replace('):string;', '):string|null;').replace('x:string', 'x:number')
  );
  expect(api).toMatchObject({
    checkedCallables: 0,
    gaps: 4,
    issues: [
      { exportName: 'read', kind: 'return-type' },
      { exportName: 'send', kind: 'parameter-type', parameter: 1 },
    ],
  });
});

it('quarantines ambient dependencies and triple-slash references from the other revision', () => {
  const code = 'import "./settings";export declare function read():number;';
  const old = snapshot(code, { 'settings.ts': 'export const a=0;' });
  for (const settings of [
    'export {}; declare global { interface Array<T> { count:number } }',
    '/// <reference path="../../before/index.ts" />\nexport const a=1;',
    'declare const a:number;',
    'export {}; declare module "./index" { function read():boolean }',
  ])
    expect(comparePublicApi(ts, old, snapshot(code, { 'settings.ts': settings }))).toMatchObject({
      issues: [],
      gaps: 1,
      examples: [{ reason: 'unknown-types', exportName: 'read' }],
    });
});

it('keeps arity evidence ahead of typed findings, bounding details and counting repairs', () => {
  const declarations = Array.from(
    { length: 55 },
    (_, i) => `export declare function f${i}(x:string):number;`
  ).join('\n');
  const old = declarations + '\nexport declare function removed():string;';
  const api = compare(
    old,
    old.replaceAll('x:string', 'x:number').replace('removed()', 'removed(x:number)')
  );
  expect(api).toMatchObject({ checkedCallables: 55, checkedExports: 56, gaps: 0, omitted: 6 });
  expect(api.issues).toHaveLength(50);
  expect(api.issues[0]).toMatchObject({ exportName: 'removed', argumentCount: 0 });
  expect(api.issues[1]).toMatchObject({ exportName: 'f0', parameter: 1 });
  expect(compare(old, old)).toMatchObject({ checkedCallables: 56, gaps: 0, issues: [] });
});

it('points to public fields across promises and arrays, omitting inferred and literal keys', () => {
  const old = [
    'export declare function load():Promise<{rows:{user:{id:number}}[]}>;',
    'export declare function save(x:{account?:string}):void;',
    'export declare function query():{"private-key":number};',
    'export function example(){return {internal:12}}',
  ].join('\n');
  const api = compare(
    old,
    old.replaceAll('number', 'string').replace('account?:', 'account:').replace('12', '"abc"')
  );
  expect(api.issues.map((i) => [i.exportName, i.memberPath])).toEqual([
    ['load', ['rows', '[]', 'user', 'id']],
    ['save', ['account']],
    ['query', undefined],
    ['example', undefined],
  ]);
  expect(JSON.stringify(api)).not.toMatch(/private-key|internal|abc/);
});

it('suppresses nominal differences without hiding independent parameter or result breaks', () => {
  const code = [
    'class Session {private connection=0}',
    'export declare function load(s:Session):string;',
    'export declare function save(x:number,s:Session):Session;',
    'export declare function keep(s:Session):Session;',
  ].join('\n');
  const api = compare(code, code.replace('):string;', '):string|null;').replace('x:number', 'x:1'));
  expect(api).toMatchObject({
    checkedCallables: 0,
    gaps: 3,
    issues: [
      { exportName: 'load', kind: 'return-type' },
      { exportName: 'save', kind: 'parameter-type', parameter: 1 },
    ],
  });
});
it('distinguishes untyped JavaScript from unresolved JSDoc and preserves independent evidence', () => {
  const js = (result: string) =>
    snapshot('export {}', {
      'package.json': JSON.stringify({ name: 'sample', exports: './main.js' }),
      'main.js': `/** @param {import("external").Payload} value */\nexport function send(value){return ${result}}`,
    });
  expect(comparePublicApi(ts, js('1'), js('"changed"'))).toMatchObject({
    checkedCallables: 0,
    gaps: 1,
    issues: [{ exportName: 'send', kind: 'return-type' }],
  });
});
it('reports a gap for a type graph over budget and for an unknown predicate', () => {
  const large = Array.from({ length: 540 }, (_, n) => n).join('|');
  const code = `export declare function score(x:${large}):void;
    export declare function ok(x:unknown): x is MissingType;`;
  expect(compare(code, code)).toMatchObject({ checkedCallables: 0, gaps: 2, issues: [] });
});

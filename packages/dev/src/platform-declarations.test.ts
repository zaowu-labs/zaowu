import { expect, it } from 'vitest';
import ts from 'typescript';
import { program } from './impact-compiler.js';
import { comparePublicApi } from './public-api.js';
import { virtualProgram } from './virtual-compiler.js';

const manifest = (name: string, extra = {}) =>
  JSON.stringify({ name, exports: './index.ts', ...extra });
const node = { devDependencies: { '@types/node': '^20' } };
const config = (compilerOptions: object) => JSON.stringify({ compilerOptions });
const snapshot = (files: Record<string, string>) =>
  program(ts, new Map(Object.entries(files)), new Set());
const compare = (before: Record<string, string>, after: Record<string, string>) =>
  comparePublicApi(ts, snapshot(before), snapshot({ ...before, ...after }));

it('supplies complete standard library declarations without consulting project type roots', () => {
  for (const env of ['es2022', 'node20', 'dom', 'node20+dom'] as const) {
    const source = [
      'export const values: Array<Promise<number>> = [Promise.resolve([1].at(0) ?? 0)];',
      ...(env === 'es2022'
        ? []
        : [
            'export const request = new Request("https://example.test");',
            'export const signal:AbortSignal = request.signal;',
            'export const res:Promise<Response> = fetch(request);',
          ]),
      ...(env === 'dom' || env === 'es2022'
        ? []
        : [
            'import { Readable } from "node:stream";',
            'export const input: Readable = process.stdin;',
            'export const data: Buffer = Buffer.from("example");',
          ]),
      ...(env === 'node20' || env === 'es2022'
        ? []
        : ['export const body: HTMLElement = document.body;']),
    ].join('\n');
    const graph = virtualProgram(
      ts,
      new Map([['/project/index.ts', source]]),
      () => undefined,
      env
    );
    // Check the declarations themselves as well as the example. This catches
    // missing transitive references and collisions among ambient globals.
    graph.getCompilerOptions().skipLibCheck = false;
    expect(ts.getPreEmitDiagnostics(graph).map((d) => d.code)).toEqual([]);
    expect(
      graph
        .getSourceFiles()
        .every((f) => f.fileName === '/project/index.ts' || f.fileName.startsWith('/lib/'))
    ).toBe(true);
  }
}, 30000);

it('keeps browser, node, mixed and unconfigured projects isolated in both directions', () => {
  const files: Record<string, string> = { 'package.json': JSON.stringify(node) };
  const modified: Record<string, string> = {};
  for (const [name, settings] of Object.entries({
    browser: { lib: ['ES2022', 'DOM'], types: [] },
    server: {},
    none: { types: [] },
    both: { types: ['node'], lib: ['dom'] },
  })) {
    files[name + '/package.json'] = manifest('@fixture/' + name);
    files[name + '/tsconfig.json'] = config(settings);
    const source =
      'export declare function read():Buffer;\nexport declare function panel():HTMLElement;';
    files[name + '/index.ts'] = source;
    modified[name + '/index.ts'] = source
      .replace('Buffer', 'Uint8Array')
      .replace('HTMLElement', 'Element');
  }
  const api = compare(files, modified);
  expect(api.entries.map((x) => x.typeEnvironment)).toEqual([
    'dom',
    'node20',
    'es2022',
    'node20+dom',
  ]);
  expect(api).toMatchObject({ checkedCallables: 4, gaps: 4, checkedExports: 8 });
  expect(api.issues.map((x) => [x.entry, x.exportName, x.kind])).toEqual([
    ['@fixture/browser', 'panel', 'return-type'],
    ['@fixture/server', 'read', 'return-type'],
    ['@fixture/both', 'read', 'return-type'],
    ['@fixture/both', 'panel', 'return-type'],
  ]);
  expect(api.examples.map((x) => [x.entry, x.exportName])).toEqual([
    ['@fixture/browser', 'read'],
    ['@fixture/server', 'panel'],
    ['@fixture/none', 'read'],
    ['@fixture/none', 'panel'],
  ]);
}, 30000);

it('checks inferred aliases of platform functions, distinguishing non-callable platform values', () => {
  const files = {
    'package.json': manifest('library', node),
    'index.ts':
      'export const dir=process.cwd; export const kind=Buffer.isEncoding; export const pid=process.pid;',
  };
  expect(
    compare(files, {
      'index.ts':
        'export const dir=(mode:number)=>"here"; export const kind=(v:string)=>true;export const pid=process.pid;',
    })
  ).toMatchObject({
    checkedExports: 3,
    checkedCallables: 1,
    gaps: 0,
    issues: [
      { kind: 'call-arity', exportName: 'dir', argumentCount: 0 },
      { kind: 'signature-type', exportName: 'kind' },
    ],
  });
  expect(compare(files, {})).toMatchObject({
    issues: [],
    checkedCallables: 2,
    checkedValues: 1,
    gaps: 0,
  });
});

it('never resolves an external type from a project package, plugin or inherited setting', () => {
  const files = {
    'package.json': manifest('library'),
    'tsconfig.json': JSON.stringify({
      extends: './base',
      compilerOptions: {
        types: ['node', 'unavailable'],
        typeRoots: ['./custom'],
        plugins: [{ name: 'extension' }],
      },
    }),
    'base.json': config({ lib: ['dom'] }),
    'index.ts': [
      'import type {Payload} from "unavailable";',
      'export declare function read(x:NodeJS.ProcessEnv):Buffer;',
      'export declare function convert(x:Payload):string;',
      'export declare function find():HTMLElement;',
      'export declare function map(x:Map<string,Payload>):void;',
    ].join('\n'),
  };
  const api = compare(files, { 'index.ts': files['index.ts'].replace('):Buffer', '):Uint8Array') });
  expect(api).toMatchObject({
    gaps: 3,
    checkedCallables: 1,
    issues: [{ exportName: 'read', kind: 'return-type' }],
  });
});

it('requires evidence on both revisions and respects explicit empty type lists', () => {
  const source = 'export declare function read():Buffer;';
  const old = { 'package.json': manifest('library', node), 'index.ts': source };
  const next = {
    'package.json': manifest('library'),
    'index.ts': source.replace('Buffer', 'Uint8Array'),
  };
  for (const [from, to] of [
    [old, next],
    [next, old],
    [old, { ...old, 'tsconfig.json': config({ types: [] }) }],
  ]) {
    expect(compare(from, to)).toMatchObject({
      entries: [{ typeEnvironment: 'es2022' }],
      checkedCallables: 0,
      gaps: 1,
      issues: [],
    });
  }
});

it('keeps the old callable visible as unchecked when the entire symbol is opaque', () => {
  const files = {
    'package.json': manifest('library'),
    'index.ts': 'export const dir=unavailable.cwd;',
  };
  expect(compare(files, { 'index.ts': 'export function dir(input:number){}' })).toMatchObject({
    checkedExports: 1,
    gaps: 1,
    issues: [],
    examples: [{ reason: 'unknown-signature' }],
  });
});

it('limits explicit standard references to the importing subgraph including re-exports', () => {
  const files = {
    'package.json': JSON.stringify({
      name: 'tools',
      exports: { '.': './index.ts', './plain': './plain.ts' },
    }),
    'index.ts': 'export * from "./types";',
    'types.d.ts':
      '/// <reference types="node" />\n/// <reference lib="dom" />\nexport declare function f(input:Buffer):HTMLElement;',
    'plain.ts': 'export declare function g():HTMLElement;',
  };
  const api = compare(files, {
    'types.d.ts': files['types.d.ts'].replace('HTMLElement', 'Element'),
  });
  expect(api).toMatchObject({
    entries: [{ typeEnvironment: 'node20+dom' }, { typeEnvironment: 'es2022' }],
    gaps: 1,
    checkedCallables: 1,
    issues: [{ entry: 'tools', exportName: 'f', kind: 'return-type' }],
    examples: [{ exportName: 'g', reason: 'unknown-types' }],
  });
  expect(
    compare(files, { 'types.d.ts': files['types.d.ts'].replace('types="node"', 'types="custom"') })
  ).toMatchObject({ gaps: 2, issues: [] });
});

import ts from 'typescript';
import { expect, it } from 'vitest';
import { compareImpact } from './impact.js';

const config = (options: object) => JSON.stringify({ compilerOptions: options });
function compare(previous: Record<string, string>, updates: Record<string, string>) {
  return compareImpact(
    ts,
    new Map(Object.entries(previous)),
    new Map(Object.entries({ ...previous, ...updates })),
    new Set(Object.keys(updates))
  );
}

it('resolves a Node type guard on new files without hiding real type errors', () => {
  const pkg = { 'package.json': '{"name":"kit","devDependencies":{"@types/node":"20"}}' };
  const body = [
    'import {types} from "node:util";',
    'export function read(value: unknown): Uint8Array {',
    '  if(!types.isUint8Array(value)) throw Error();',
    '  return value;',
    '}',
  ].join('\n');
  const api = compare(pkg, {
    'encoder.ts': body,
    'wrong.ts': body.replace('return value', 'return 3'),
  });
  expect(api.issues).toMatchObject([
    { filePath: 'wrong.ts', kind: 'assignment', code: 2322, line: 4 },
  ]);
});

it('checks each caller against selected libraries across re-exports, preserving existing errors', () => {
  const old = {
    'node/tsconfig.json': config({ types: ['node'] }),
    'node/bytes.ts': 'export declare const data: Buffer;',
    'node/index.ts': 'export {data} from "./bytes";',
    'node/client.ts': 'import {data} from "./index";\ndata.readUInt16BE(0);\ndata.invalid();',
    'web/tsconfig.json': config({ lib: ['es2022', 'DOM'], types: [] }),
    'web/ui.ts': 'export declare const button:HTMLButtonElement;',
    'web/client.ts': 'import {button} from "./ui";\nbutton.disabled = true;',
    'plain/tsconfig.json': config({ types: [] }),
  };
  const next = {
    'node/bytes.ts': 'export declare const data: Uint8Array;',
    'web/ui.ts': 'export declare const button:HTMLElement;',
    'plain/client.ts':
      'export const id: string=process.pid;export const link:number=document.title;',
  };
  const result = compare(old, next);
  expect(result.issues.map((i) => [i.filePath, i.line, i.kind]).sort()).toEqual([
    ['node/client.ts', 2, 'property'],
    ['web/client.ts', 2, 'property'],
  ]);
  expect(
    compare(old, {
      ...next,
      'node/client.ts': old['node/client.ts'].replace('readUInt16BE', 'at'),
      'web/client.ts': old['web/client.ts'].replace('disabled', 'hidden'),
    }).issues
  ).toEqual([]);
}, 15000);

it('follows standard reference directives across local imports without adding globals to unrelated callers', () => {
  const old = {
    'decl.ts': '/// <reference lib="dom"/>\nexport declare const item:HTMLElement;',
    'web.ts': 'import {item} from "./decl"; export const n:string=item.title;',
    'client.ts': 'export const title:string=document.title;',
  };
  const result = compare(old, {
    'web.ts': old['web.ts'].replace(':string', ':number'),
    'client.ts': old['client.ts'].replace(':string', ':number'),
  });
  expect(result.issues).toMatchObject([{ filePath: 'web.ts', kind: 'assignment', code: 2322 }]);
}, 15000);

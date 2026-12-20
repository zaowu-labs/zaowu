import ts from 'typescript';
import { it, expect } from 'vitest';
import { compareImpact } from './impact.js';
import { impactSnapshot } from './impact-snapshot.js';

it('compares consumers through barrels and ignores existing errors, external modules and source literals', () => {
  const before = new Map(
    Object.entries({
      'api.ts': 'export function collect(n:number){return [{key:n}]}; export const token=1',
      'bridge.ts': 'export {collect as get} from "./api.js";',
      'consumer.ts':
        'import {get} from "./bridge";\nconst old:number="unrelated";\nget(3)[0].key;\nget(4)[0].key;',
      'secondary.js': 'import {collect} from "./api";\ncollect(1);',
      'other.ts': 'import {token} from "./api";import "external";',
      'gone.ts': 'export const gone=1',
      'reader.ts': 'import {gone} from "./gone";',
      'partial.ts': 'import {collect} from "./api";import "./untracked";collect(1);',
      'unrelated.ts': 'const old:number="unrelated";',
    })
  );
  const after = new Map(before);
  after.set('api.ts', 'export function collect(n:"SECRET sample"){return [{id:n}]}');
  after.delete('gone.ts');
  after.set('unrelated.ts', 'const independent:number="something else";');
  const r = compareImpact(ts, before, after, new Set(['api.ts', 'gone.ts', 'unrelated.ts']));
  expect(r.issues.map((i) => [i.filePath, i.line, i.code])).toEqual(
    expect.arrayContaining([
      ['consumer.ts', 3, 2345],
      ['consumer.ts', 3, 2339],
      ['consumer.ts', 4, 2345],
      ['consumer.ts', 4, 2339],
      ['secondary.js', 2, 2345],
      ['other.ts', 1, 2305],
      ['reader.ts', 1, 2307],
      ['unrelated.ts', 1, 2322],
    ])
  );
  expect(r.standaloneChecks).toBe(2);
  expect(r.issues).toHaveLength(8);
  expect(r.incompleteConsumers).toBe(2);
  expect(r.incompleteFiles.sort()).toEqual(['partial.ts', 'reader.ts']);
  expect(r.unresolvedRelativeImports).toBe(2);
  expect(JSON.stringify(r)).not.toContain('SECRET');
}, 15000);

it('counts additional occurrences and caps evidence even if the same call appears many times', () => {
  const before = new Map([
    ['a.ts', 'export function f(n:number){}'],
    ['b.ts', 'import {f} from "./a";\nf("a");'],
  ]);
  const after = new Map([
    ['a.ts', 'export function f(n:number){return n}'],
    ['b.ts', before.get('b.ts')! + '\nf("a");'.repeat(56)],
  ]);
  const result = compareImpact(ts, before, after, new Set(['a.ts', 'b.ts']));
  expect(result.issues).toHaveLength(50);
  expect(result.omitted).toBe(6);
}, 15000);

it('rejects ambiguous indexes and inconsistent objects without reading any paths', () => {
  for (const entry of ['100644 abc 2\ta.ts\0', '100644 abc 0\ta.ts\0']) {
    expect(() =>
      impactSnapshot(
        (_, args) => (args[0] === 'ls-files' ? entry : 'def blob 1\na\n'),
        '.',
        'staged'
      )
    ).toThrow('consistent impact snapshot');
  }
});

it('tracks named package exports, inherited fields, and removed subpaths', () => {
  const manifest = 'modules/lib/package.json';
  const api = 'modules/lib/src/index.ts';
  const before = new Map(
    Object.entries({
      [manifest]: JSON.stringify({
        name: '@local/lib',
        exports: { '.': { types: './dist/index.d.ts' }, './extra': './dist/extra.js' },
      }),
      [api]: 'export interface View { size:number; name:string }',
      'modules/lib/src/extra.ts': 'export const tag=1',
      'modules/client/src/widget.ts':
        'import {View} from "@local/lib";\ninterface Item extends View { id:number }\nexport function name(item:Item){return item.name;}\nexport function size(item:Item){return item.size;}',
      'modules/client/src/extra.ts': 'import {tag} from "@local/lib/extra";',
    })
  );
  const after = new Map(before);
  after.set(api, 'export interface View { size:number }');
  after.set(manifest, JSON.stringify({ name: '@local/lib', exports: { '.': './dist/index.js' } }));
  const result = compareImpact(ts, before, after, new Set([api, manifest]));
  expect(result).toMatchObject({
    files: 4,
    manifests: 1,
    changedSources: 1,
    changedManifests: 1,
    workspaceImports: 1,
    unresolvedWorkspaceImports: 1,
  });
  expect(result.issues).toHaveLength(2);
  expect(result.issues).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ filePath: 'modules/client/src/widget.ts', code: 2339, line: 3 }),
      expect.objectContaining({ filePath: 'modules/client/src/extra.ts', code: 2307, line: 1 }),
    ])
  );
});
it('does not resolve ambiguous names, escaping manifest paths or external packages', () => {
  const before = new Map(
    Object.entries({
      'a/package.json': '{"name":"dup","main":"index.js"}',
      'b/package.json': '{"name":"dup","main":"index.js"}',
      'c/package.json': '{"name":"escape","exports":"../a/index.js"}',
      'a/index.ts': 'export const tag=1;',
      'b/index.ts': 'export const tag=2;',
      'app.ts': 'import {tag} from "dup";import "external";import "escape";',
    })
  );
  const result = compareImpact(ts, before, before, new Set(['a/index.ts']));
  expect(result).toMatchObject({
    workspaceImports: 0,
    unresolvedWorkspaceImports: 1,
    issues: [],
    consumers: 0,
  });
});
it('preserves suppressed blank lines and rejects stale Git metadata', () => {
  const patch =
    ':100644 100644 abc 000 M\0a.ts\0\0diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1,3 +1,3 @@\n a\n\n-c\n+d\n\\ No newline at end of file\n';
  const snapshot = (id: string) =>
    impactSnapshot(
      (_, args) => {
        if (args[0] === 'ls-files') return '100644 ' + id + ' 0\ta.ts\0';
        if (args[0] === 'cat-file') return id + ' blob 5\na\n\nc\n\n';
        expect(args.indexOf('--no-ext-diff')).toBeLessThan(args.indexOf('--'));
        return patch;
      },
      '.',
      'working-tree'
    );
  const result = snapshot('abc');
  expect(result.before.get('a.ts')).toBe('a\n\nc\n');
  expect(result.after.get('a.ts')).toBe('a\n\nd');
  expect(() => snapshot('def')).toThrow('consistent impact snapshot');
});

it('keeps equally worded diagnostics at different call sites separate and tolerates line shifts', () => {
  const before = new Map([
    ['api.ts', 'export function f(n:number){};export function g(n:string){}'],
    ['user.ts', 'import {f,g} from "./api";\nf(1);\ng(2);\nconst old:string=3;'],
    ['pair.ts', 'import {f,g} from "./api";\nf(1);g(2);'],
  ]);
  const after = new Map(before);
  after.set('api.ts', 'export function f(n:string){};export function g(n:number){}');
  after.set('user.ts', '\n' + before.get('user.ts'));
  const result = compareImpact(ts, before, after, new Set(['user.ts', 'api.ts']));
  expect(result.issues).toMatchObject([
    { filePath: 'user.ts', line: 3, column: 3, code: 2345 },
    { filePath: 'pair.ts', line: 2, column: 3, code: 2345 },
  ]);
}, 15000);

it('resolves explicit compiler mappings within the selected snapshot and makes unresolved aliases visible', () => {
  const before = new Map([
    ['tsconfig.json', '{"compilerOptions":{"paths":{"@/*":["wrong/*"]}}}'],
    [
      'pkg/tsconfig.json',
      '{ // local mappings\n "extends":"/not-read", "compilerOptions":{"rootDir":"src","outDir":"out","baseUrl":".","paths":{"@/*":["missing/*","src/*"],"@/exact":["src/a.ts"],"@/bad":["../../escape.ts"],"*":["external/*"]}}}',
    ],
    ['pkg/src/a.ts', 'export function f(n:number){}'],
    ['pkg/src/user.ts', 'import {f} from "@/a";import "external";f(1);'],
    ['pkg/client.ts', 'import {f} from "@/exact";f(1);'],
    ['pkg/partial.ts', 'import {f} from "@/exact";import "@/bad";f(1);'],
    ['tools/build.ts', 'import {f} from "../pkg/out/a.js";f(1);'],
    ['invalid/tsconfig.json', '{missing'],
  ]);
  const after = new Map(before);
  after.set('pkg/src/a.ts', 'export function f(n:string){}');
  const report = compareImpact(ts, before, after, new Set(['pkg/src/a.ts']));
  expect(report).toMatchObject({
    project: {
      configs: 3,
      ignoredConfigs: 1,
      unresolvedAliases: 1,
      aliasImports: 3,
      mappedOutputs: 1,
    },
    files: 5,
    changedSources: 1,
    consumers: 4,
    incompleteFiles: ['pkg/partial.ts'],
  });
  expect(report.issues.map((x) => x.filePath).sort()).toEqual([
    'pkg/client.ts',
    'pkg/src/user.ts',
    'tools/build.ts',
  ]);
}, 15000);

it('propagates coverage gaps through re-exports without hiding unrelated checked callers', () => {
  const before = new Map([
    ['shape.ts', 'export interface Shape {label:string}'],
    [
      'bridge.ts',
      'import type {Shape} from "./shape"; export interface Public extends Shape { id:number }',
    ],
    ['use.ts', 'import type {Public} from "./bridge"; declare const x:Public; x.label;'],
    ['api.ts', 'export function f(n:number){}'],
    ['other.ts', 'import {f} from "./api";f(1);'],
  ]);
  const after = new Map(before);
  after.delete('shape.ts');
  after.set('api.ts', 'export function f(n:string){}');
  const r = compareImpact(ts, before, after, new Set(['shape.ts', 'api.ts']));
  expect(r.incompleteFiles.sort()).toEqual(['bridge.ts', 'use.ts']);
  expect(r.issues.map((x) => [x.filePath, x.code])).toEqual([
    ['bridge.ts', 2307],
    ['other.ts', 2345],
  ]);
}, 15000);

it('does not manufacture a caller path by combining edges from different snapshots', () => {
  const before = new Map([
    ['api.ts', 'export const x=1;'],
    ['bridge.ts', 'export const y=1;'],
    ['use.ts', 'import {y} from "./bridge";const n:number=y;'],
  ]);
  const after = new Map(before);
  after.set('api.ts', 'export const x=2;');
  after.set('bridge.ts', 'export {x as y} from "./api";');
  after.set('use.ts', 'const n:number="wrong";');
  const r = compareImpact(ts, before, after, new Set(['api.ts', 'bridge.ts', 'use.ts']));
  expect(r.issues).toMatchObject([{ filePath: 'use.ts', code: 2322, sources: ['bridge.ts'] }]);
}, 15000);

it('checks edited local consumers even when their dependencies did not change', () => {
  const before = new Map([
    ['lib.ts', 'export function f(n:number){}'],
    ['use.ts', 'import {f} from "./lib";\nf(1);\nf("old");'],
  ]);
  const after = new Map(before);
  after.set('use.ts', 'import {f} from "./lib";\nf("private");\nf("old");');
  after.set('new.ts', 'import {f} from "./lib";f();');
  after.set('ok.ts', 'import {f} from "./lib";f(2);');
  const r = compareImpact(ts, before, after, new Set(['use.ts', 'new.ts', 'ok.ts']));
  expect(r).toMatchObject({
    consumers: 3,
    directChecks: 3,
    incompleteConsumers: 0,
    issues: [
      { filePath: 'use.ts', line: 2, code: 2345, sources: ['use.ts'] },
      { filePath: 'new.ts', code: 2554, sources: ['new.ts'] },
    ],
  });
  expect(JSON.stringify(r)).not.toMatch(/private|old/);
}, 15000);
it('reports new parse errors separately from incomplete dependent checks', () => {
  const before = new Map([
    ['lib.ts', 'export function f(n:number){}'],
    ['use.ts', 'import {f} from "./lib";f(1);'],
  ]);
  const after = new Map(before);
  after.set('lib.ts', 'export function f(n:number){');
  const result = compareImpact(ts, before, after, new Set(['lib.ts']));
  expect(result.issues).toMatchObject([{ filePath: 'lib.ts', kind: 'syntax', code: 1005 }]);
  expect(result.incompleteFiles.sort()).toEqual(['lib.ts', 'use.ts']);
}, 15000);

it('locates a new unresolved local specifier without repeating an old one or external modules', () => {
  const before = new Map([['user.ts', 'import {f} from "./old";\nimport {g} from "external";']]);
  const after = new Map(before);
  after.set(
    'user.ts',
    'import {x} from "./typo";\n' + before.get('user.ts') + '\nimport {z} from "other";'
  );
  const r = compareImpact(ts, before, after, new Set(['user.ts']));
  expect(r.incompleteConsumers).toBe(1);
  expect(r.issues).toMatchObject([{ kind: 'import', code: 2307, line: 1, filePath: 'user.ts' }]);
}, 15000);

it('accepts a clean repair even if the prior syntax prevented type analysis', () => {
  const before = new Map([
    ['lib.ts', 'export function f(n:number){'],
    ['use.ts', 'import {f} from "./lib";f(1);'],
  ]);
  const after = new Map(before);
  after.set('lib.ts', 'export function f(n:number){}');
  const changed = new Set(['lib.ts']);
  expect(compareImpact(ts, before, after, changed)).toMatchObject({
    issues: [],
    incompleteConsumers: 0,
  });
  after.set('lib.ts', 'export function f(n:string){}');
  expect(compareImpact(ts, before, after, changed)).toMatchObject({
    issues: [],
    incompleteFiles: ['use.ts'],
  });
}, 15000);

it('detects local declaration conflicts in modules and skips unrelated script globals', () => {
  const before = new Map([
    ['a.mjs', 'export const note = "existing";'],
    ['b.ts', 'const label = 1;'],
  ]);
  const after = new Map(before);
  after.set('a.mjs', 'export const note = "existing";\nconst note=2;');
  after.set('c.ts', 'const label = 2;');
  after.set('d.mjs', 'export {}; const sample=1;\nconst sample=2;');
  const { issues } = compareImpact(ts, before, after, new Set(['a.mjs', 'c.ts', 'd.mjs']));
  expect(issues).toMatchObject([
    { filePath: 'a.mjs', kind: 'declaration', line: 1, code: 2395 },
    { filePath: 'a.mjs', kind: 'declaration', line: 2, code: 2395 },
    { filePath: 'd.mjs', kind: 'declaration', line: 1, code: 2451 },
    { filePath: 'd.mjs', kind: 'declaration', line: 2, code: 2451 },
  ]);
  expect(JSON.stringify(issues)).not.toContain('existing');
});

it('identifies new absent receivers and missing returns without leaking identifiers or prior diagnostics', () => {
  const before = new Map([
    [
      'api.ts',
      'export interface Task { description: string; run:()=>number; }\nexport function get(): Task { throw 1; }',
    ],
    ['barrel.ts', 'export {get} from "./api";'],
    [
      'client.ts',
      'import {get} from "./barrel";\nconst privateName=get();\nprivateName.description.trim();\nprivateName.run();',
    ],
    [
      'guarded.ts',
      'import {get} from "./barrel";\nconst job=get();\njob.description?.trim();\njob.run?.();',
    ],
    ['old.ts', 'declare const prior: number|undefined;\nprior.toFixed();'],
    [
      'local.ts',
      'export function choose(n:number):number {return n;}\nexport function empty():number {return 1;}\nexport class C {get length(){return 1;}}',
    ],
  ]);
  const after = new Map(before);
  after.set(
    'api.ts',
    before
      .get('api.ts')!
      .replace('description: string', 'description: string|null')
      .replace('run:', 'run?:')
  );
  after.set('old.ts', '// shifted\n' + before.get('old.ts'));
  after.set(
    'local.ts',
    'export function choose(n:number):number {if(n)return n;}\nexport function empty():number {}\nexport class C {get length(){}}'
  );
  const changes = new Set(['api.ts', 'local.ts', 'old.ts']);
  const result = compareImpact(ts, before, after, changes);
  expect(result.issues).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        filePath: 'client.ts',
        line: 3,
        code: 18047,
        kind: 'nullability',
        sources: ['api.ts'],
      }),
      expect.objectContaining({
        filePath: 'client.ts',
        line: 4,
        code: 2722,
        kind: 'nullability',
        sources: ['api.ts'],
      }),
      ...[2366, 2355, 2378].map((code, i) =>
        expect.objectContaining({ filePath: 'local.ts', line: i + 1, code, kind: 'return' })
      ),
    ])
  );
  expect(result.issues).toHaveLength(5);
  expect(JSON.stringify(result)).not.toContain('privateName');
  expect(compareImpact(ts, after, before, changes).issues).toEqual([]);
}, 15000);

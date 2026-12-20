import { expect, it } from 'vitest';
import ts from 'typescript';
import { comparePublicApi } from './public-api.js';
import { program } from './impact-compiler.js';

function snapshot(body: string, name = 'api') {
  const sources = new Map([
    ['package.json', '{"name":"sample","exports":"./index.js"}'],
    ['index.ts', `export * from "./${name}";`],
    [name + '.ts', body],
  ]);
  return program(ts, sources, new Set(sources.keys()));
}
const compare = (old: string, next: string) =>
  comparePublicApi(ts, snapshot(old), snapshot(next, 'moved'));

it('distinguishes writes, reads and values with nested paths across re-exports', () => {
  const old = [
    'export interface Options { book?: { limit?: number } }',
    'export type Reading = { batches: { size:number }[] };',
    'export type Mode = "mean"|"total";',
    'export const defaults = { limit: 12, privateLabel: "internal text" };',
    'export type Packet<T> = {payload:T};',
  ].join('\n');
  const api = compare(
    old,
    old
      .replace('limit?', 'limit')
      .replace('size:', 'size?:')
      .replace('"total"', '"total"|"latest"')
      .replace(', privateLabel: "internal text"', '')
      .replace('payload:', 'payload?:')
  );
  expect(api).toMatchObject({
    checkedExports: 5,
    checkedTypes: 4,
    checkedValues: 1,
    checkedCallables: 0,
    gaps: 0,
    issues: [
      { exportName: 'Options', kind: 'type-input', memberPath: ['book', 'limit'] },
      { exportName: 'Reading', kind: 'type-output', memberPath: ['batches', '[]', 'size'] },
      { exportName: 'Mode', kind: 'type-output' },
      { exportName: 'defaults', kind: 'value-type' },
      {
        exportName: 'Packet',
        kind: 'type-output',
        memberPath: ['payload'],
        before: { filePath: 'api.ts', line: 5 },
        after: { filePath: 'moved.ts', line: 5 },
      },
    ],
  });
  expect(JSON.stringify(api)).not.toMatch(/privateLabel|internal text|latest|__zwTypeProbe/);
});

it('compares each accepted generic use with the same arguments including defaults', () => {
  const old = [
    'export type Pair<A,B=A>={first:A,other:B};',
    'export interface Options<T=string> {value:T}',
    'export type Removed<A,B>=[A,B];',
    'export type Plain={key:string};',
    'export interface Wrapper<T extends string> {value:T}',
    'export type Narrow<T>={key:string};',
  ].join('\n');
  const api = compare(
    old,
    old
      .replace('B=A', 'B=number')
      .replace('T=string', 'T')
      .replace('Removed<A,B>=[A,B]', 'Removed<A>=[A]')
      .replace('Plain={key:string}', 'Plain<V=string>={key:V}')
      .replace('T extends string> {value:T}', 'U extends string|number> {value:U}')
      .replace('Narrow<T>', 'Narrow<T extends string>')
  );
  expect(api).toMatchObject({
    checkedTypes: 3,
    checkedExports: 6,
    gaps: 0,
    issues: [
      { exportName: 'Options', kind: 'type-arity', argumentCount: 0 },
      { exportName: 'Removed', kind: 'type-arity', argumentCount: 2 },
      { exportName: 'Pair', kind: 'type-input', memberPath: ['other'] },
      { exportName: 'Pair', kind: 'type-output', memberPath: ['other'] },
      { exportName: 'Narrow', kind: 'type-constraint', parameter: 1 },
    ],
  });
});

it('keeps unrelated private classes, oversized probes, unresolved types and opaque values out of successful counts', () => {
  const many = Array.from({ length: 13 }, (_, i) => 'T' + i).join(',');
  const old = [
    'class Stamp {private id!:number}',
    'export type Tag={v:Stamp};',
    'export const token = new Stamp();',
    'export type Missing = {value:NotAvailable};',
    'export type Branch<T> = T extends string ? any : number;',
    'export type Pair<T>={key:T,field:any};',
    `export type Huge<${many}>={field:T1}`,
    'export const plain = 1;',
  ].join('\n');
  const report = compare(old, old);
  expect(report).toMatchObject({ checkedTypes: 0, checkedValues: 1, gaps: 6, issues: [] });
  expect(report.examples.every((i) => i.reason === 'unknown-types')).toBe(true);
});

it('finds optional property reads lost despite successful structural assignments', () => {
  const api = compare(
    'export interface Row {id:number;note?:string}; export type Input={id:number;"sensitive"?:string};export declare const config:{mode?:string};',
    'export interface Row {id:number};export type Input={id:number};export declare const config:{[k:string]:string};'
  );
  expect(api).toMatchObject({
    checkedTypes: 2,
    checkedValues: 1,
    gaps: 0,
    issues: [{ exportName: 'Row', kind: 'lost-member', memberPath: ['note'] }],
  });
  expect(JSON.stringify(api)).not.toContain('sensitive');
});

it('prioritizes missing names and retains totals when both directions of many exports fail', () => {
  const old = Array.from({ length: 31 }, (_, i) => `export type T${i}=number;`).join('\n');
  const result = compare(old + '\nexport const last=1;', old.replaceAll('number', 'string'));
  expect(result).toMatchObject({ checkedExports: 32, checkedTypes: 31, omitted: 13, gaps: 0 });
  expect(result.issues).toHaveLength(50);
  expect(result.issues[0]).toMatchObject({ kind: 'removed-export', exportName: 'last' });
});

it('keeps aliases distinct and isolates probe identities when packages share a name for a generic', () => {
  const version = (file: string, body: string) => {
    const files = new Map([
      ['package.json', '{"name":"pkg","exports":{".":"./index.ts","./alt":"./alt.ts"}}'],
      ['index.ts', `export type {Box as Item} from "./${file}"`],
      ['alt.ts', `export type {Box as Entry} from "./${file}"`],
      [file + '.ts', body],
    ]);
    return program(ts, files, new Set(files.keys()));
  };
  const api = comparePublicApi(
    ts,
    version('old', 'export type Box<T>={value:T}'),
    version('new', 'export type Box<U>={value?:U}')
  );
  expect(api).toMatchObject({
    checkedTypes: 2,
    gaps: 0,
    issues: [
      { entry: 'pkg', exportName: 'Item', kind: 'type-output', memberPath: ['value'] },
      { entry: 'pkg/alt', exportName: 'Entry', kind: 'type-output', memberPath: ['value'] },
    ],
  });
});

it('keeps sibling failures together for each direction including nested arrays and promises', () => {
  const old =
    'export type Row = { data:Promise<{count:number; total:number}[]>; audit:{id:number} };';
  const report = compare(old, old.replaceAll('number', 'string'));
  expect(report.issues).toHaveLength(2);
  for (const issue of report.issues)
    expect(issue).toMatchObject({
      memberPath: ['data', '[]', 'count'],
      additionalMemberPaths: [
        ['data', '[]', 'total'],
        ['audit', 'id'],
      ],
    });
});
it('locates missing optional reads through a return type, alias and explicitly typed value', () => {
  const old = [
    'type Meta = {id:string; unit?:string; label?:string; "private-key"?:number};',
    'type Result = {records: readonly Meta[]; cursor?:string};',
    'export type Page = Result;',
    'export declare const sample: Result;',
    'export declare function list(): Promise<Result>;',
  ].join('\n');
  const report = compare(old, old.replace(/unit\?.+?};/, '};').replace('cursor?:string', ''));
  expect(report.gaps).toBe(0);
  expect(report.issues.map((i) => i.exportName).sort()).toEqual(['Page', 'list', 'sample']);
  for (const issue of report.issues)
    expect(issue).toMatchObject({
      kind: 'lost-member',
      memberPath: ['records', '[]', 'unit'],
      additionalMemberPaths: [['records', '[]', 'label'], ['cursor']],
    });
  expect(JSON.stringify(report)).not.toContain('private-key');
});
it('respects matching index signatures, duplicate child types and recursion without skipping siblings', () => {
  const old =
    'interface Node{ link?:Node; id:number; tag?:string; other?:string } export type Page = {left:Node;right:Node};';
  const next = old.replace('tag?:string; other?:string', '[k:`ta${string}`]:string');
  expect(compare(old, next).issues).toMatchObject([
    { kind: 'type-input', memberPath: ['left'], additionalMemberPaths: [['right']] },
    {
      kind: 'lost-member',
      memberPath: ['left', 'other'],
      additionalMemberPaths: [['right', 'other']],
    },
  ]);
  expect(compare(old, old).issues).toEqual([]);
});
it('bounds evidence per assignment and marks only confirmed extra examples', () => {
  for (const count of [5, 6, 90]) {
    const fields = Array.from({ length: count }, (_, i) => 'f' + i + '?:string').join(';');
    const api = compare(
      'export interface T {id:string;' + fields + '}',
      'export interface T {id:string}'
    );
    expect(api.issues).toHaveLength(1);
    expect(api.issues[0]).toMatchObject({
      memberPath: ['f0'],
      additionalMemberPaths: [['f1'], ['f2'], ['f3'], ['f4']],
    });
    expect(api.issues[0].memberPathsTruncated).toBe(count > 5 ? true : undefined);
    expect(api.omitted).toBe(0);
  }
});
it('does not invent lost property evidence for indexable and opaque objects', () => {
  const old =
    'type Row = {key:string; note?:string}; export function load():Row { return {key:"k"} }';
  expect(compare(old, old.replace('note?:string', '[k:string]:string')).issues).toEqual([]);
  expect(compare(old, old.replace('note?:string', 'note?:any')).gaps).toBe(1);
  const inferred = 'export const x={flag:1, hidden:"x"}';
  expect(JSON.stringify(compare(inferred, 'export const x={flag:1}'))).not.toContain('hidden');
});

it('keeps the last direct optional field visible after a wide unchanged subtree', () => {
  const cells = Array.from({ length: 100 }, (_, i) => 'v' + i + ':string').join(';');
  const rows = Array.from({ length: 100 }, (_, i) => 'r' + i + ':Cell').join(';');
  const old = 'type Cell={' + cells + '};export type Report={' + rows + ';note?:string}';
  expect(compare(old, old.replace(';note?:string', '')).issues).toMatchObject([
    { kind: 'lost-member', exportName: 'Report', memberPath: ['note'] },
  ]);
});

it('counts array segments toward the eight-part evidence limit', () => {
  const page =
    'export declare const page: {list:{list:{list:{id:number; unit?:string; nested:{id:number;hint?:string}}[]}[]}[]};';
  const report = compare(page, page.replace('; unit?:string', '').replace(';hint?:string', ''));
  expect(report.issues).toHaveLength(1);
  expect(report.issues[0]).toMatchObject({
    kind: 'lost-member',
    memberPath: ['list', '[]', 'list', '[]', 'list', '[]', 'unit'],
    additionalMemberPaths: [['list', '[]', 'list', '[]', 'list', '[]', 'nested', 'hint']],
  });
  const deeper = page.replace(
    'nested:{id:number;hint?:string}',
    'nested:{id:number;hint?:string}[]'
  );
  const bounded = compare(
    deeper,
    deeper.replace('; unit?:string', '').replace(';hint?:string', '')
  );
  expect(bounded.issues[0].memberPath).toEqual(['list', '[]', 'list', '[]', 'list', '[]', 'unit']);
  expect(bounded.issues[0].additionalMemberPaths).toBeUndefined();
});

it.each([
  ['"source-alpha"', '"source-beta"'],
  ['1', '2'],
  ['false', 'true'],
])('checks readers narrowed by tag %s after a variant reorder', (one, two) => {
  const old = [
    'type Update = {kind:' +
      one +
      '; n: number} | {kind:' +
      two +
      '; details: {note?:string; name:string}};',
    'export type Report = { rows: readonly Update[] };',
    'export declare const saved: Report;',
    'export declare function read(): Promise<Report>;',
  ].join('\n');
  const next = old.replace(
    old.split('\n')[0],
    'type Update = {kind:' + two + '; details: {name:string}} | {kind:' + one + '; n: number};'
  );
  const result = compare(old, next);
  expect(result.gaps).toBe(0);
  expect(result.issues.map((item) => item.exportName).sort()).toEqual(['Report', 'read', 'saved']);
  for (const item of result.issues) {
    expect(item.kind).toBe('lost-member');
    expect(item.memberPath).toEqual(['rows', '[]', 'details', 'note']);
  }
  expect(JSON.stringify(result.issues)).not.toContain('source-beta');
  expect(
    compare(old, next.replace('details: {name', 'details: {note?:string;name')).issues
  ).toEqual([]);
});

it('bounds branch matching without skipping incompatible assignments on wider types', () => {
  const result = (width: number) =>
    'export type Row = ' +
    Array.from({ length: width }, (_, i) =>
      i ? '{k:' + i + ';id:string}' : '{k:0;id:string;note?:string}'
    ).join(' | ');
  const bounded = result(32),
    wide = result(33);
  expect(compare(bounded, bounded.replace(';note?:string', '')).issues).toMatchObject([
    { kind: 'lost-member', memberPath: ['note'] },
  ]);
  expect(compare(wide, wide.replace(';note?:string', '')).issues).toEqual([]);
  expect(
    compare(wide, wide.replace('id:string', 'id:number'))
      .issues.map((item) => item.kind)
      .sort()
  ).toEqual(['type-input', 'type-output']);
});

it('deduplicates repeated variant paths before applying the preview budget', () => {
  const shape = (field: string) =>
    'export type Row = ' +
    Array.from(
      { length: 12 },
      (_, i) =>
        '{kind:' +
        i +
        ';data:{id:number;' +
        field +
        (i === 11 && field ? ' other?:number;' : '') +
        '}}'
    ).join(' | ');
  const report = compare(shape('note?:string;'), shape(''));
  expect(report.issues).toMatchObject([
    {
      kind: 'lost-member',
      memberPath: ['data', 'note'],
      additionalMemberPaths: [['data', 'other']],
    },
  ]);
  expect(report.issues[0].memberPathsTruncated).toBeUndefined();
  expect(report.issues[0].memberDeclarations).toEqual([
    {
      path: ['data', 'other'],
      before: { filePath: 'api.ts', line: 1, column: shape('note?:string;').indexOf('other?') + 1 },
    },
  ]);
});

it('locates incompatible branches without changing the compiler assignment count', () => {
  const body =
    'export type Report={ready:true;payload:{amount:number}} | {ready:false;error:string}';
  const report = compare(body, body.replace('amount:number', 'amount:string'));
  expect(report.issues).toHaveLength(2);
  expect(report.issues.map((item) => item.kind).sort()).toEqual(['type-input', 'type-output']);
  for (const item of report.issues) expect(item.memberPath).toEqual(['payload', 'amount']);
});

it('stops on cyclic union references and leaves other properties visible', () => {
  const source =
    'export type Node={tag:"leaf";id:string}|{tag:"nested";child:Node;caption?:string}';
  expect(compare(source, source.replace(';caption?:string', '')).issues).toMatchObject([
    { kind: 'lost-member', memberPath: ['caption'] },
  ]);
});

it.each([
  'type X={tag?:"one", a:string, note?:number}|{tag?:"two", b:number};',
  'type X={tag:"same", a:string, note?:number}|{tag:"same", b:number};',
  'type X={"tag":"one", a:string, note?:number}|{"tag":"two", b:number};',
  'type X={tag:"one", a:string, note?:number,[key:string]:unknown}|{tag:"two", b:number};',
])('does not invent a missing tagged member for %s', (body) => {
  const old = body + 'export type Entry=X;';
  expect(compare(old, old.replace(', note?:number', '')).issues).toEqual([]);
});

it('distinguishes input, output, and missing fields at their own source positions', () => {
  const before = 'type Unit="ms";\nexport interface Options {\n  time: Unit;\n  note?: string;\n}';
  const after =
    '\n type Unit="s";\nexport interface Options {\n    time: Unit;\n    required: number;\n}';
  const api = compare(before, after);
  const time = {
    path: ['time'],
    before: { filePath: 'api.ts', line: 3, column: 3 },
    after: { filePath: 'moved.ts', line: 4, column: 5 },
    beforeType: { filePath: 'api.ts', line: 1, column: 6 },
    afterType: { filePath: 'moved.ts', line: 2, column: 7 },
  };
  expect(api.issues.find((i) => i.kind === 'type-input')?.memberDeclarations).toEqual([
    time,
    { path: ['required'], after: { filePath: 'moved.ts', line: 5, column: 5 } },
  ]);
  expect(api.issues.find((i) => i.kind === 'type-output')?.memberDeclarations).toEqual([time]);
  expect(api.issues.find((i) => i.kind === 'lost-member')?.memberDeclarations).toEqual([
    { path: ['note'], before: { filePath: 'api.ts', line: 4, column: 3 } },
  ]);
  expect(JSON.stringify(api)).not.toMatch(/\/(before|after|lib|control)\/|__zwTypeProbe/);
});

it('limits declaration examples and skips non-specific alias definitions', () => {
  const prefix = 'type Box<T>=T;\nexport type Values={\n';
  const body = Array.from({ length: 6 }, (_, i) => `  data${i}: Box<string[]>;`).join('\n');
  const report = compare(prefix + body + '}', prefix + body.replaceAll('string', 'number') + '}');
  expect(report.issues).toHaveLength(2);
  for (const issue of report.issues) {
    expect(issue.memberPathsTruncated).toBe(true);
    expect(issue.memberDeclarations).toEqual(
      Array.from({ length: 5 }, (_, i) => ({
        path: ['data' + i, '[]'],
        before: { filePath: 'api.ts', line: i + 3, column: 3 },
        after: { filePath: 'moved.ts', line: i + 3, column: 3 },
      }))
    );
  }
});

it('keeps the assignment failure without inventing deleted fields on unknown results', () => {
  const before = 'type Row={id:number; label?:string};';
  const api = compare(
    before + 'export declare function load():Row; export type Report={row:Row};',
    'export declare function load():unknown; export type Report={row:unknown};'
  );
  expect(api.issues).toHaveLength(2);
  expect(api.issues).toContainEqual(
    expect.objectContaining({ exportName: 'load', kind: 'return-type' })
  );
  expect(api.issues).toContainEqual(
    expect.objectContaining({ exportName: 'Report', kind: 'type-output', memberPath: ['row'] })
  );
  expect(JSON.stringify(api.issues)).not.toContain('label');
});

it('checks previously common reads of untagged object unions, including nested arrays', () => {
  const row =
    'type Row={id:number;info:{flag:boolean;note?:string}}|{id:string;info:{flag:boolean;note?:string}};';
  const api =
    'export declare function load():Promise<Row[]>;export type Report={row:Row};export declare const current:Row;';
  const before = row + api;
  const report = compare(before, before.replace(';note?:string', ''));
  expect(report.issues).toHaveLength(3);
  for (const item of report.issues) {
    expect(item.kind).toBe('lost-member');
    expect(item.memberPath).toEqual([
      ...(item.exportName === 'Report' ? ['row'] : item.exportName === 'load' ? ['[]'] : []),
      'info',
      'note',
    ]);
    expect(item.memberDeclarations).toBeUndefined();
  }
  expect(compare(before, before).issues).toEqual([]);
});

it('keeps losses on matched tags when new variants appear and ignores renamed-only tags', () => {
  const before = 'export type Row={kind:"a";note?:string}|{kind:"b";code:number}';
  const next = before.replace(';note?:string', '') + '|{kind:"new"}';
  const api = compare(before, next);
  expect(api.issues.map((x) => x.kind).sort()).toEqual(['lost-member', 'type-output']);
  expect(api.issues.find((x) => x.kind === 'lost-member')?.memberPath).toEqual(['note']);
  const replaced = compare(before, next.replace('"a"', '"renamed"'));
  expect(replaced.issues.some((x) => x.kind === 'lost-member')).toBe(false);
});

it('detects a shared read broken only by an added branch and avoids singular or inferred keys', () => {
  const before = 'export type Row={kind:"a";note?:string;one?:number}|{kind:"b";note?:string}';
  const report = compare(before, before + '|{kind:"c"}');
  expect(report.issues.find((i) => i.kind === 'lost-member')).toMatchObject({
    memberPath: ['note'],
  });
  expect(JSON.stringify(report.issues)).not.toContain('one');
  const privateKey = 'export type Row={x:number;"hidden"?:number}|{y:number;"hidden"?:number}';
  expect(compare(privateKey, privateKey.replaceAll(';"hidden"?:number', '')).issues).toEqual([]);
});

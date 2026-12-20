import ts from 'typescript';
import { it, expect } from 'vitest';
import { compareImpact } from './impact.js';

function compare(oldApi: string, newApi: string, caller: string, revised = caller) {
  const snapshot = (api: string, text: string) =>
    new Map([
      ['fields.ts', api],
      ['index.ts', "export * from './fields'"],
      ['read.ts', "import {row} from './index'\n" + text],
    ]);
  return compareImpact(
    ts,
    snapshot(oldApi, caller),
    snapshot(newApi, revised),
    new Set(
      oldApi === newApi
        ? ['read.ts']
        : caller === revised
          ? ['fields.ts']
          : ['fields.ts', 'read.ts']
    )
  );
}

const api = "export const row={sample_id:'private sample', duration:2};";
const renamed = "export const row={run_id:'private sample', duration:2};";
const access =
  "const key = 'sample_id' as const;\nrow['sample_id']; row[key];\nrow['preexisting'];";

it('finds broken reads through a barrel without counting an old bad index again', () => {
  const result = compare(api, renamed, access);
  expect(result.issues).toEqual(
    [1, 19].map((column) => ({
      filePath: 'read.ts',
      sources: ['fields.ts'],
      line: 3,
      column,
      kind: 'property',
      code: 7053,
    }))
  );
  expect(JSON.stringify(result)).not.toContain('private sample');
  expect(
    compare(api, renamed, access, '\n' + access.replaceAll('sample_id', 'run_id')).issues
  ).toEqual([]);
});

it('catches invalid tuple slots, keys, and read-only writes', () => {
  const result = compare(
    'export declare const row: { items:[number,number]; bag:Record<string,number>; count:number };',
    'export declare const row: { items:[number]; bag:Readonly<Record<string,number>>; readonly count:number };',
    "row.items[1];\nrow.bag['key']=1;\nrow.count=3;"
  );
  expect(result.issues.map((x) => [x.line, x.code, x.kind])).toEqual([
    [2, 2493, 'property'],
    [3, 2542, 'property'],
    [4, 2540, 'property'],
  ]);
});

it('keeps the old diagnostic when only whitespace shifts and reports new reads in edited consumers', () => {
  const result = compare(renamed, renamed, "row['bad'];", "\n  row['bad'];\nrow['sample_id'];");
  expect(result.issues).toMatchObject([{ line: 4, column: 1, code: 7053 }]);
  expect(result.directChecks).toBe(1);
});

it('checks a generic type-level index and accepts a constrained one', () => {
  const api = 'export declare const row: { data: Record<string, number> };';
  const revision = 'export declare const row: { data: {run:number} };';
  const source =
    'type Lookup<K extends string> = typeof row.data[K];\ntype Safe<K extends keyof typeof row.data> = typeof row.data[K];';
  expect(compare(api, revision, source).issues).toMatchObject([
    { line: 2, code: 2536, kind: 'property' },
  ]);
});

it('counts only a newly broken name as the receiver changes and suggestions appear or disappear', () => {
  const body =
    'row.sample_id;\nrow.unrelated;\nrow.sample_i;\nrow.run_i;\nconst x:typeof row={sample_i:12};';
  const result = compare(api, renamed, body);
  expect(result.issues).toMatchObject([{ line: 2, column: 5, kind: 'property' }]);
  expect(
    compare(api, renamed, body, '\n' + body.replace('row.sample_id', 'row.run_id')).issues
  ).toEqual([]);
});

it('keeps a genuine second occurrence after inserting a line and preserves the compiler code', () => {
  const initial = 'row.sample_i;';
  const result = compare(api, api, initial, '\n' + initial + '\n' + initial);
  expect(result.issues).toMatchObject([{ line: 4, column: 5, code: 2551 }]);
});

const phase = "export declare const row: {state:'active'|'idle'};";
const nextPhase = "export declare const row: {state:'ready'|'idle'};";
const branch = "if(row.state==='active'){}\nswitch(row.state){case 'active':break;}";

it('reports a removed discriminant through a barrel and suppresses the repaired caller', () => {
  const result = compare(phase, nextPhase, branch);
  expect(result.issues).toEqual([
    {
      filePath: 'read.ts',
      line: 2,
      column: 4,
      code: 2367,
      kind: 'comparison',
      sources: ['fields.ts'],
    },
    {
      filePath: 'read.ts',
      line: 3,
      column: 24,
      code: 2678,
      kind: 'comparison',
      sources: ['fields.ts'],
    },
  ]);
  expect(JSON.stringify(result)).not.toMatch(/active|ready/);
  expect(compare(phase, nextPhase, branch, branch.replaceAll('active', 'ready')).issues).toEqual(
    []
  );
});

it('subtracts pre-existing comparisons even if the type shown by the compiler changes', () => {
  const stale = branch.replaceAll('active', 'retired');
  expect(compare(phase, nextPhase, stale).issues).toEqual([]);
  const changed = compare(phase, nextPhase, stale, '\n' + stale + '\n' + branch);
  expect(changed.issues.map((e) => [e.line, e.code])).toEqual([
    [5, 2367],
    [6, 2678],
  ]);
});

it('checks caller-only edits and preserves compatible branches', () => {
  expect(
    compare(phase, phase, branch, branch.replaceAll('active', 'removed')).issues.map((e) => e.code)
  ).toEqual([2367, 2678]);
  expect(compare(phase, nextPhase, branch.replaceAll('active', 'idle')).issues).toEqual([]);
});

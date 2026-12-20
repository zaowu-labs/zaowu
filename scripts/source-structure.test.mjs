import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkStructure } from './source-structure.mjs';

const check = (sources) =>
  checkStructure(
    new Map(Object.entries(sources).map(([name, text]) => ['lib/src/' + name + '.ts', text]))
  );
test('checks the public entry point, reverse imports and relative package escapes', () => {
  const errors = check({
    index: 'export const run = () => 1;',
    a: 'import type {Tag} from "./index.js";',
    b: 'export * from "../../peer/src/impl.js";',
  });
  assert.match(errors[0], /re-export/);
  assert.match(errors[1], /own public/);
  assert.match(errors[2], /outside/);
});
test('runtime cycles include re-exports but omit type-only and deferred edges', () => {
  const graph = {
    index: 'export * from "./a.js";',
    a: 'export {run} from "./b.js";',
    b: 'import "./c.js";',
  };
  assert.match(
    check({ ...graph, c: 'import { run } from "./a.js";' })[0],
    /a\.ts.*b\.ts.*c\.ts.*a\.ts/
  );
  assert.deepEqual(
    check({
      ...graph,
      c: 'import {type API} from "./a.js"; export type {Tag} from "./a.js"; const load=()=>import("./a.js")',
    }),
    []
  );
});

test('a lazy edge can leave a package even though it cannot form a static cycle', () => {
  const errors = check({
    index: 'export * from "./a.js";',
    a: 'type T = import("./index.js").T; const load = () => import("../../peer/src/x.js");',
    'nested/b': 'const load = () => import("..");',
    c: 'import { run } from "@zaowu-labs/lib";',
  });
  assert.equal(errors.length, 4);
  assert.match(errors[0], /a\.ts imports its own public/);
  assert.match(errors[1], /outside.*peer/);
  assert.match(errors[2], /nested\/b\.ts imports its own public/);
  assert.match(errors[3], /c\.ts imports its own public/);
});
test('resolves extensionless files and directory indexes for cycle checks', () => {
  const graph = {
    index: 'export * from "./a";',
    a: 'import "./nested";',
    'nested/index': 'export * from "../b.js";',
    b: 'export {type Options, run} from "./a";',
  };
  assert.match(check(graph)[0], /a\.ts.*nested\/index\.ts.*b\.ts.*a\.ts/);
  assert.deepEqual(
    check({ ...graph, b: 'export type {Options} from "./a"; const lazy = () => import("./a");' }),
    []
  );
  assert.deepEqual(check({ ...graph, nested: 'export const run = 1;' }), []);
});
test('checks literal module paths without treating arbitrary strings as imports', () => {
  assert.deepEqual(
    check({
      a: 'const path = "../../peer/src/secret.js"; type X=import("@zaowu-labs/core").X; const factory=()=>import(path);',
    }),
    []
  );
  const errors = check({
    a: 'import read = require("../../peer/src/read"); const get = () => require("../../peer/src/extra.js");',
  });
  assert.equal(errors.length, 2);
  assert.ok(errors.every((e) => e.includes('outside')));
});

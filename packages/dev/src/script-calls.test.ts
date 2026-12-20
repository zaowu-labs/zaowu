import { expect, it } from 'vitest';
import type { DevReviewFinding } from './contracts.js';
import { addDiffHeuristicFindings } from './diff-rules.js';
import { parseLocalPatch } from './local-patch.js';

function inspect(diff: string[], file = 'calls.ts') {
  const { hunks } = parseLocalPatch(
    ['diff --git a/' + file + ' b/' + file, '@@ -0,0 +1,' + diff.length + ' @@', ...diff].join('\n')
  );
  const findings: DevReviewFinding[] = [];
  addDiffHeuristicFindings(findings, hunks);
  return findings
    .filter((f) => ['network', 'execution', 'filesystem'].includes(f.category))
    .map((f) => [f.line, f.category])
    .sort((a, b) => Number(a[0]) - Number(b[0]));
}
const added = (...lines: string[]) => inspect(lines.map((line) => '+' + line));

it.each([
  'export declare function fetch(url: string): Promise<string>;',
  'export function *spawn() { yield 1; }',
  'class Sink { async writeFile(text: string) { return text; } }',
  'interface Adapter { fetch<T>(key: string): Promise<T> }',
  'class Adapter { *spawn() { yield true } }',
  'const callback=wrap(fetch)(url);',
  'const nested=wrap(api.fetch)(url);',
  'const matcher = /a/.exec("abc");',
  'const source = "fetch?.(name)"; // rm?.(path)',
  "const client = { fetch() { return 'ready' } };",
  "import type { writeFile as save } from 'node:fs'; save(value)",
  "import { readFile as save } from 'node:fs'; save(value)",
  "import { writeFile as save } from './cache'; save(value)",
  "import { writeFile as save } from 'node:fs'; cache.save(value)",
  "const { writeFile: save } = require('node:fs').adapter; save(value)",
])('skips non-calls and unrelated bindings in %s', (line) => expect(added(line)).toEqual([]));

it('does not hide a call behind a declaration or a literal', () => {
  expect(
    added(
      'export function writeFile(path) { fs.writeFile?.(path, content) }',
      'const text = "spawn()"; runner?.spawn?.(bin);',
      'const item = valid ? fetch?.(url) : cached;'
    )
  ).toEqual([
    [1, 'filesystem'],
    [2, 'execution'],
    [3, 'network'],
  ]);
});

it('follows visible imports through comments, newlines and optional generic calls', () => {
  expect(
    added(
      'import {',
      '  readFile,',
      '  writeFile /* rename */ as save,',
      "} from 'node:fs/promises';",
      "const { spawn: launch } = require('child_process');",
      'await save?.',
      '(path, content);',
      'launch',
      '(bin,args);',
      'const data = client.fetch<Map<string, T>>(key);'
    )
  ).toEqual([
    [6, 'filesystem'],
    [8, 'execution'],
    [10, 'network'],
  ]);
});
it('tracks a binding through adjacent ranges but resets it at separate windows', () => {
  expect(
    inspect([
      " import { appendFile as record } from 'node:fs';",
      '+const active = true;',
      ' if(active){',
      '+  record(out,text);',
      ' }',
      '@@ -32,0 +35 @@',
      '+record(metric);',
    ])
  ).toEqual([[4, 'filesystem']]);
});
it('respects visible parameter shadowing and restores a renamed import outside the body', () => {
  expect(
    added(
      "import { writeFile as save } from 'fs';",
      'function local(save: (x:string)=>void) {',
      "  save('label');",
      '}',
      'save(out, text)'
    )
  ).toEqual([[5, 'filesystem']]);
});
it('preserves suppression of unchanged calls and the non-script path', () => {
  expect(inspect(['-fetch(old);', '+fetch(old); // annotation'])).toEqual([]);
  expect(inspect(['+fetch(input)'], 'jobs.sh')).toEqual([[1, 'network']]);
  expect(added('/*', 'fetch(input)', '*/', 'const text = `answer ${fetch(url)}`;')).toEqual([
    [4, 'network'],
  ]);
});

it('keeps adjacent interface signatures distinct from multiline calls', () => {
  expect(
    added(
      'interface Adapter {',
      'fetch(): Promise<T>',
      'spawn(id: string): void',
      'writeFile(): void',
      '}'
    )
  ).toEqual([]);
  expect(added('class A {', 'spawn()', '{ return 1 }', '}')).toEqual([]);
  expect(added('const v = valid ?', 'fetch(url) : old')).toEqual([[2, 'network']]);
});

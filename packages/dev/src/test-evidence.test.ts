import { expect, it } from 'vitest';
import { createDevChangeFindings } from './findings.js';
import { parseLocalPatch } from './local-patch.js';
import { summarizePatch } from './changes.js';

const source = 'packages/math/src/model.ts';
const test = 'packages/math/src/model.test.ts';
function evidence(path: string, lines: string[], implementation = source) {
  const patch = (file: string, edits: string[]) => [
    'diff --git a/' + file + ' b/' + file,
    '@@ -2 +2 @@',
    ...edits,
  ];
  const { hunks } = parseLocalPatch(
    [
      ...patch(implementation, ['-export const step=1;', '+export const step=2;']),
      ...(lines.length ? patch(path, lines) : []),
    ].join('\n')
  );
  const summary = summarizePatch([implementation, path], hunks);
  return createDevChangeFindings(summary, hunks, { includeSummary: true, includeUntracked: false })
    .filter((f) => f.category === 'test')
    .map((f) => f.title);
}
it.each([
  [test, []],
  [test, ['-verify(1);']],
  [test, ['-verify(1);', '+// verify(1);']],
  [test, ['-verify(1);', '+   ']],
  [test, ['-verify(1);', '+verify(', '+ 1', '+);']],
  [test, ['-verify(1); verify(2);', '+verify(2);']],
  [test, ['-verify(1);', '+;']],
  [test, ['-verify(1);', '+ verify( 1 ); // same check']],
  [test, ['-verify(1);', '+/*', '+verify(1);', '+*/']],
  ['packages/math/tests/fixture.json', ['+{"amount":5}']],
  ['packages/math/src/test_model.py', ['-assert step == 1', '+# assert step == 1']],
] as [string, string[]][])('does not credit %s with %j as test evidence', (path, lines) => {
  expect(evidence(path, lines)).toEqual(['Tests not detected', 'Package tests not detected']);
});
it.each([
  [test, ['-verify(1);', '+verify(2);']],
  [test, ['+// explain', '+verify("//");']],
  ['packages/math/src/test_model.py', ['+assert model("#x") == 1']],
  ['packages/math/tests/model_test.go', ['+if got != 2 { t.Fatal(got) }']],
] as [string, string[]][])('credits a changed test in %s', (path, lines) => {
  expect(evidence(path, lines)).toEqual([]);
});
it('does not confuse another package or a package named test with matching tests', () => {
  expect(evidence('packages/other/tests/a.ts', ['+check(2)'])).toEqual([
    'Package tests not detected',
  ]);
  expect(evidence('packages/other/tests/a.ts', ['+check(2)'], 'packages/test/src/run.ts')).toEqual([
    'Package tests not detected',
  ]);
});

it('identifies disabled tests in code while ignoring literals, comments and other objects', () => {
  const text = [
    'diff --git a/' + test + ' b/' + test,
    '@@ -0,0 +1,12 @@',
    '+test.skip("private name", run);',
    '+xdescribe("suite",setup);',
    '+test.todo("later");',
    '+// describe.skip("old", run);',
    '+const msg = "it.skip(";',
    '+queue.test.skip("item");',
    '+queue . test.skip("item");',
    '+test',
    '+  .skip',
    '+  .each([1,2])("value", run);',
    '+it /* note */ .todo("todo");',
    '+queue?.test.todo("todo");',
  ];
  const { hunks } = parseLocalPatch(text.join('\n'));
  const findings = createDevChangeFindings(summarizePatch([test], hunks), hunks, {
    includeSummary: false,
    includeUntracked: false,
  });
  expect(findings).toMatchObject([
    {
      title: 'Disabled test marker added',
      line: 1,
      lineEvidence: { total: 5, lines: [1, 2, 3, 8, 11] },
    },
  ]);
  expect(JSON.stringify(findings)).not.toContain('private name');
});

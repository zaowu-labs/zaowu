import { expect, it } from 'vitest';
import { comparePython } from './python-impact.js';

const helper = 'tools/units.py';
const entry = 'tools/emit.py';
const original = 'def report(value, unit=None): pass\n';
const changed = 'def report(value, *, unit): pass\n';
const guard = 'if __name__ == "__main__": run()';
const script = 'from units import report\ndef run(): report(1)\n' + guard;

function review(
  body: string,
  extras: Record<string, string> = {},
  edits: Record<string, string | null> = { [helper]: changed }
) {
  const before = new Map(Object.entries({ [helper]: original, [entry]: body, ...extras }));
  const after = new Map(before);
  for (const [path, value] of Object.entries(edits)) {
    if (value === null) after.delete(path);
    else after.set(path, value);
  }
  return comparePython(before, after, new Set(Object.keys(edits)));
}

it.each([
  script,
  'import units as u\ndef run(): u.report(1)\nif ("__main__" == __name__): run()',
  "def run():\n    from units import report as send; send(1)\nif __name__=='__main__': run()",
])('checks the sibling in a standalone script with %s', (body) => {
  expect(review(body)).toMatchObject({
    checkedCalls: 2,
    skippedCalls: 0,
    issues: [{ source: helper, filePath: entry, line: 2, kind: 'missing-argument' }],
  });
});

it('keeps each sibling local to its own script directory', () => {
  const r = review(script, {
    'other/emit.py': script,
    'other/units.py': original,
    'extra/emit.py': script,
  });
  expect(r.checkedCalls).toBe(5);
  expect(r.issues).toEqual([expect.objectContaining({ source: helper, filePath: entry })]);
});

it.each([
  '# ' + guard,
  "'''" + guard + "'''",
  'def nested():\n    ' + guard,
  'if __name__ == "__main__" and active: run()',
  'if __name__ != "__main__": run()',
  '__name__ = "renamed"\n' + guard,
  '',
])('avoids inferring the script directory from %s', (suffix) => {
  const r = review(script.replace(guard, suffix));
  expect(r.issues).toEqual([]);
});

it('keeps package lookup separate, including explicit relatives', () => {
  const files = { 'tools/__init__.py': '' };
  expect(review(script, files).issues).toHaveLength(0);
  expect(review(script.replace('from units', 'from .units'), files).issues).toMatchObject([
    { source: helper },
  ]);
});

it.each(['units.py', 'src/units.py', 'tools/units/__init__.py'])(
  'reports competing %s for manual inspection',
  (file) => {
    expect(review(script, { [file]: original })).toMatchObject({
      checkedCalls: 1,
      skippedCalls: 1,
      skippedExamples: [{ reason: 'unresolved', filePath: entry, line: 2 }],
      issues: [],
    });
  }
);

it('compares deleted helpers, fixed calls and pre-existing failures with their original binding', () => {
  expect(review(script, {}, { [helper]: null }).issues).toMatchObject([
    { source: helper, kind: 'removed-export' },
  ]);
  expect(
    review(
      script,
      {},
      { [entry]: script.replace('report(1)', 'report(1, unit="ms")'), [helper]: changed }
    ).issues
  ).toEqual([]);
  const broken = script.replace('report(1)', 'report()');
  expect(review(broken, {}, { [entry]: '\n' + broken, [helper]: changed }).issues).toEqual([]);
});

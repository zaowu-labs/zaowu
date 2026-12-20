import { describe, expect, it } from 'vitest';
import { comparePython } from './python-impact.js';

type Files = Record<string, string>;
function review(original: Files, edits: Record<string, string | null>) {
  const before = new Map(Object.entries(original)),
    after = new Map(before);
  for (const [key, value] of Object.entries(edits))
    if (value === null) after.delete(key);
    else after.set(key, value);
  return comparePython(before, after, new Set(Object.keys(edits)));
}
const old = 'def f(*args, **kwargs): pass\n';
const change = 'async def f(a: int, /, b=(1,2), *, c=True): pass\n';
const api = { 'api.py': old };
const replace = { 'api.py': change };
describe('Python local caller comparisons', () => {
  it('binds arguments across aliases and nested package re-exports', () => {
    const result = review(
      {
        'src/pkg/api.py': old,
        'src/pkg/__init__.py': 'from .api import f as g\n',
        'src/pkg/report.py':
          'from . import api as m\nm.f(1,2,c=True)\nm.f(1,b=2,c=False)\nm.f(1,2,3)\n',
        'main.py': 'from pkg import (g as x,)\nimport pkg.api\nx(a=1)\npkg.api.f(1,2,b=3)\nx()\n',
      },
      { 'src/pkg/api.py': change }
    );
    expect(result).toMatchObject({
      checkedCalls: 6,
      consumers: 2,
      incompleteConsumers: 0,
      issues: [
        { kind: 'too-many-positional', line: 4, filePath: 'src/pkg/report.py' },
        { kind: 'unexpected-keyword', line: 3, filePath: 'main.py' },
        { kind: 'multiple-values', line: 4, column: 1 },
        { kind: 'missing-argument', line: 5 },
      ],
    });
  });
  it('detects edits to a caller, counts duplicates and keeps literals private', () => {
    const calls = "from api import f\nf('private-value', 2, 3)\n";
    const result = review(
      { ...replace, 'use.py': calls },
      { 'use.py': '\n' + calls + 'f(1,2,3)\n' }
    );
    expect(result.issues).toMatchObject([{ line: 4, kind: 'too-many-positional' }]);
    expect(JSON.stringify(result)).not.toContain('private-value');
  });
  it('distinguishes deleted functions from decorated or reassigned functions', () => {
    const base = { ...api, 'main.py': 'from api import f\nf(1)\n' };
    for (const file of [null, 'def other(): pass\n'])
      expect(review(base, { 'api.py': file }).issues).toMatchObject([
        { kind: 'removed-export', source: 'api.py' },
      ]);
    for (const file of [
      '@wrapper\ndef f(): pass\n',
      'f = factory()\n',
      'def __getattr__(name): pass\n',
    ])
      expect(review(base, { 'api.py': file }).issues).toEqual([]);
  });
  it('ignores shadowed, external and expanded calls', () => {
    const use =
      'from api import f\nimport other\nf(*args)\nf(1, **kw)\nother.f()\ndef wrapper(f):\n    return f()\ndef run():\n    f = factory()\n    return f()\n';
    expect(review({ ...api, 'use.py': use }, replace)).toMatchObject({
      issues: [],
      checkedCalls: 0,
      skippedCalls: 4,
    });
  });
  it('leaves errors in unchanged callers alone and checks local calls', () => {
    const original = { ...replace, 'use.py': 'from api import f\nf()\n' };
    expect(review(original, { 'api.py': change + 'f()\n' }).issues).toMatchObject([
      { filePath: 'api.py', line: 2 },
    ]);
  });
  it('reports broken syntax, size bounds and cycles without evaluating code', () => {
    expect(review(api, { 'api.py': 'def f(,:\n' })).toMatchObject({
      incompleteFiles: ['api.py'],
      incompleteConsumers: 1,
    });
    expect(review(api, { 'api.py': ' '.repeat(524289) })).toMatchObject({ incompleteConsumers: 1 });
    expect(
      review(
        { 'a.py': 'from b import f\n', 'b.py': 'from a import f\n' },
        { 'run.py': 'from a import f\nf()\n' }
      ).issues
    ).toEqual([]);
  });
  it.each([
    '(lambda f: f())(local)',
    '[f() for f in funcs]',
    'dict(f() for f in funcs)',
    '{k:f() for k,f in items}',
    'with session() as f:\n    f()',
    'try: pass\nexcept Exception as f: f()',
    '(f, g) = funcs\nf()',
    'g = f = other\nf()',
  ])('skips a local rebinding in %s', (body) => {
    const use = 'from api import f\n' + body + '\n';
    expect(review({ ...api, 'main.py': use }, replace).issues).toEqual([]);
  });
  it('tracks a removed re-export even if its underlying implementation survives', () => {
    const initial = {
      ...api,
      'public.py': 'from api import f\n',
      'main.py': 'from public import f\nf(1)\n',
    };
    expect(review(initial, { 'public.py': '# removed\n' }).issues).toMatchObject([
      { kind: 'removed-export', source: 'public.py' },
    ]);
    expect(review(initial, { 'main.py': 'from elsewhere import f\nf(1)\n' }).issues).toEqual([]);
  });
  it('preserves scopes and positions with tuple context managers and bare yields', () => {
    const use =
      'from api import f\ndef gen():\n    with session() as (value, f):\n        yield\n        f()\n    yield\n\ndef other():\n    f()\n';
    const result = review({ ...api, 'use.py': use }, replace);
    expect(result).toMatchObject({
      incompleteConsumers: 0,
      skippedCalls: 1,
      issues: [{ filePath: 'use.py', line: 9, column: 5, kind: 'missing-argument' }],
    });
  });
  it.each(['with manager() as (a,,b): pass\n', 'yield\n', 'def gen():\n    yield\n    foo(\n'])(
    'keeps syntax recovery visible for %s',
    (text) => {
      expect(review(api, { 'api.py': text }).incompleteConsumers).toBe(1);
    }
  );
  it('limits displayed diagnostics without changing totals', () => {
    const result = review(
      { ...api, 'caller.py': 'from api import f\n' + 'f()\n'.repeat(65) },
      replace
    );
    expect(result.issues).toHaveLength(50);
    expect(result.omitted).toBe(15);
  });
});

describe('Python static argument shapes', () => {
  const check = (calls: string[], definition = 'def f(value): pass\n') =>
    review(
      { ...api, 'use.py': ['from api import f', ...calls].join('\n') + '\n' },
      { 'api.py': definition }
    );
  it('checks literal spreads without reading expressions and counts a generator argument once', () => {
    const result = check([
      'f(*(1, 2))',
      'f(*[x], **{"bad": "private"})',
      'f(**{})',
      'f(*args)',
      'f(value for key, value in rows)',
      'f(*([factory(x, y)]), **{})',
      'f(*((),), **{"value": "private"})',
      'f(*[], **({"value": callback()}))',
      'f(*[1, *[2, 3]])',
      'f(**{"value":1, **{"value":2}})',
      'f(**{"value":1,"value":2})',
      'f(*[a, # still one element\n])',
    ]);
    expect(result).toMatchObject({
      checkedCalls: 11,
      skippedCalls: 1,
      incompleteConsumers: 0,
      skippedExamples: [{ filePath: 'use.py', line: 5, column: 1, reason: 'dynamicArguments' }],
      issues: [
        { line: 2, kind: 'too-many-positional' },
        { line: 3, kind: 'unexpected-keyword' },
        { line: 4, kind: 'missing-argument' },
        { line: 8, kind: 'multiple-values' },
        { line: 10, kind: 'too-many-positional' },
      ],
    });
    expect(JSON.stringify(result)).not.toMatch(/private|bad|callback|factory/);
  });
  it('distinguishes separate keyword spreads from overriding a key inside a dictionary', () => {
    const result = review(
      { 'api.py': 'def f(value): pass\n', 'use.py': 'from api import f\nf(value=2)\n' },
      {
        'use.py':
          'from api import f\nf(**{"value": 1}, **{"value": 2})\nf(**{"value": 1, "value": 2})\n',
      }
    );
    expect(result.issues).toMatchObject([{ line: 2, kind: 'multiple-values' }]);
  });
  it('limits skip evidence, avoids guessing computed shapes and respects shadowing', () => {
    const result = check([
      'def local(f): return f(*(1,2))',
      'f(**{name:x})',
      'f(*[x for x in items])',
      'f(*(x for x in items))',
      'f(*[a,*rest])',
      'f(**{**more})',
      'f(**{f"key":1})',
      'f(**{"\\x76alue":1})',
      'f(*[1]*2)',
      'f(*(args))',
      'f(*[1] if ok else [])',
      'f(**kw)',
    ]);
    expect(result).toMatchObject({
      checkedCalls: 0,
      skippedCalls: 12,
      issues: [],
      incompleteConsumers: 0,
    });
    expect(result.skippedExamples).toHaveLength(10);
    expect(result.skippedExamples?.[0]).toMatchObject({ reason: 'shadowed', line: 2, column: 22 });
  });
  it('reports an unresolved previous binding without running its replacement', () => {
    const result = review(
      { ...api, 'use.py': 'from api import f\nf(1)\n' },
      { 'api.py': 'f = factory()\n' }
    );
    expect(result).toMatchObject({
      checkedCalls: 0,
      skippedCalls: 1,
      issues: [],
      skippedExamples: [{ reason: 'unresolved' }],
    });
  });
  it('subtracts existing errors with equivalent spread arguments', () => {
    const result = review(
      { 'api.py': 'def f(value): pass\n', 'use.py': 'from api import f\nf(1,2)\n' },
      {
        'use.py': 'from api import f\n\nf(*(1,2))\nf(*[3,4])\n',
      }
    );
    expect(result.issues).toMatchObject([{ line: 4, kind: 'too-many-positional' }]);
  });
});

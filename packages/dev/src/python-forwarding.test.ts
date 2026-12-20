import { describe, expect, it } from 'vitest';
import { comparePython } from './python-impact.js';

const permissive = 'def f(*args, **kw): pass\n';
function review(definition: string, calls: string[], original = calls, prior = permissive) {
  const source = (lines: string[]) => ['from api import f', ...lines, ''].join('\n');
  const before = new Map([
    ['api.py', prior],
    ['use.py', source(original)],
  ]);
  const after = new Map([
    ['api.py', definition],
    ['use.py', source(calls)],
  ]);
  return comparePython(
    before,
    after,
    new Set(original === calls ? ['api.py'] : ['api.py', 'use.py'])
  );
}

describe('argument binding with runtime expansions', () => {
  it('separates guaranteed outcomes from ambiguous keyword bags and shadowed functions', () => {
    const result = review('def f(path, *rows, unit): pass\n', [
      'f(path, *rows)',
      'f(path, *rows, unit="ms")',
      'f(*rows, **options)',
      'f(*[first, *rest], **{"unit": "s"})',
      'def local(f): f(*rows)',
      'f(*rows, **{"private": 1, **other})',
    ]);
    expect(result).toMatchObject({
      consumers: 1,
      checkedCalls: 4,
      dynamicCallsChecked: 4,
      skippedCalls: 2,
      skippedExamples: [
        { line: 4, reason: 'dynamicArguments' },
        { line: 6, reason: 'shadowed' },
      ],
      issues: [
        { line: 2, kind: 'missing-argument', dynamicArguments: true },
        { line: 7, kind: 'unexpected-keyword', dynamicArguments: true },
      ],
    });
    expect(JSON.stringify(result)).not.toMatch(/private|rows|other|unit/);
  });

  it('counts fixed slots on both sides of unknown expressions including nested spreads', () => {
    const result = review('def f(a, /, b): pass\n', [
      'f(*(0, *[*values, 1], 2))',
      'f(**options)',
      'f(1, *values, 2, b=0)',
      'f(*values, b=0)',
      'f(*(1, *values), **options)',
    ]);
    expect(result).toMatchObject({
      dynamicCallsChecked: 3,
      skippedCalls: 2,
      issues: [
        { line: 2, kind: 'too-many-positional' },
        { line: 3, kind: 'missing-argument' },
        { line: 4, kind: 'multiple-values' },
      ],
    });
  });

  it('checks the bound imposed by a named slot even before a later required slot', () => {
    expect(
      review('def f(a, b, c, *tail): pass\n', [
        'f(*values, b=0)',
        'f(*values, b=0, c=1)',
        'f(*values, c=0)',
        'f(*values, **options)',
      ])
    ).toMatchObject({
      issues: [{ line: 2, kind: 'missing-argument' }],
      skippedCalls: 3,
      checkedCalls: 1,
    });
  });

  it('distinguishes merging a mapping from two keyword sources that may collide', () => {
    const result = review(
      'def f(*, unit, **kw): pass\n',
      [
        'f(**{**opts, "unit":0})',
        'f(**{"unit":0, **opts})',
        'f(**opts, unit=0)',
        'f(**{**a, "unit":1}, **b)',
        'f(**{}, **{"unit":0, **opts})',
        'f(**{"unit":0, **opts}, **{"unit":1})',
      ],
      []
    );
    expect(result).toMatchObject({
      dynamicCallsChecked: 4,
      checkedCalls: 4,
      skippedCalls: 2,
      issues: [{ line: 7, kind: 'multiple-values' }],
      skippedExamples: [{ line: 4 }, { line: 5 }],
    });
  });

  it('allows keyword names that match a positional-only parameter via **kw', () => {
    const calls = ['f(1, *rest, **options)', 'f(1, **options)', 'f(**options)'];
    expect(review('def f(a, /, *rest, **kw): pass\n', calls)).toMatchObject({
      checkedCalls: 3,
      skippedCalls: 0,
      issues: [{ line: 4, kind: 'missing-argument' }],
    });
    expect(review('def f(a, *rest, **kw): pass\n', calls)).toMatchObject({
      checkedCalls: 0,
      skippedCalls: 3,
      issues: [],
    });
  });

  it('retains the old error across movement, renamed expressions and keyword reordering', () => {
    const fn = 'def f(*, a, b, c): pass\n';
    const call = 'f(*other, b=0, a=1)';
    const result = review(fn, ['', call, call], ['f(*rows, a=1, b=0)'], fn);
    expect(result.issues).toEqual([
      {
        line: 4,
        column: 1,
        source: 'api.py',
        filePath: 'use.py',
        kind: 'missing-argument',
        dynamicArguments: true,
      },
    ]);
  });

  it('reports removed exports even for runtime calls and preserves issue caps', () => {
    const r = review(
      '',
      Array.from({ length: 54 }, () => 'f(*rows, **options)')
    );
    expect(r.issues).toHaveLength(50);
    expect(r.issues.every((i) => i.kind === 'removed-export' && i.dynamicArguments)).toBe(true);
    expect(r).toMatchObject({
      dynamicCallsChecked: 54,
      checkedCalls: 54,
      omitted: 4,
      skippedCalls: 0,
    });
  });

  it('normalizes keyword identifiers independently of literal string keys', () => {
    const result = review('def f(*rows, K): pass\n', ['f(*xs, K=1)', 'f(*xs, **{"K":1})']);
    expect(result).toMatchObject({
      dynamicCallsChecked: 2,
      issues: [{ line: 3, kind: 'unexpected-keyword' }],
    });
  });
});

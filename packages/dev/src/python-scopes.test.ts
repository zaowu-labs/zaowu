import { describe, expect, it } from 'vitest';
import { comparePython } from './python-impact.js';

function review(text: string) {
  const before = new Map([
    ['src/pkg/api.py', 'def report(*values): pass\n'],
    ['src/pkg/__init__.py', 'from .api import report\n'],
    ['src/pkg/main.py', text + '\n'],
  ]);
  const after = new Map(before).set('src/pkg/api.py', 'def report(*values, unit): pass\n');
  return comparePython(before, after, new Set(['src/pkg/api.py']));
}

describe('lexical Python imports', () => {
  it('checks local aliases, named re-exports and closure references', () => {
    const r = review(
      [
        'async def first(*rows):',
        '    from . import report as send',
        '    send(*rows)',
        'def second(*rows):',
        '    import pkg.api as tool',
        '    def inner():',
        '        return tool.report(*rows)',
        '    return inner',
        'def third(): from .api import report; report()',
        'def fourth(*rows):',
        '    from . import api',
        '    api.report(*rows, unit="ms")',
      ].join('\n')
    );
    expect(r).toMatchObject({
      checkedCalls: 4,
      dynamicCallsChecked: 3,
      skippedCalls: 0,
      incompleteConsumers: 0,
      issues: [{ line: 3, column: 5 }, { line: 7, column: 16 }, { line: 9 }],
    });
    expect(
      r.issues.every((i) => i.kind === 'missing-argument' && i.source === 'src/pkg/api.py')
    ).toBe(true);
  });

  it('uses enclosing scope for defaults and does not capture class locals in methods', () => {
    const r = review(
      [
        'from .api import report',
        'def first(report=report()): report()',
        'fn = lambda report=report(): report()',
        'class C:',
        '    report = other',
        '    def method(self): return report()',
        '    def explicit(self): return self.report()',
      ].join('\n')
    );
    expect(r).toMatchObject({
      checkedCalls: 3,
      skippedCalls: 2,
      issues: [{ line: 2 }, { line: 3 }, { line: 6 }],
    });
  });

  it.each([
    'report = other\nreport()',
    '[report := f for f in funcs]\nreport()',
    'def replace():\n    nonlocal report\n    report = other\nreplace()\nreport()',
    'for report in group: report()',
    'def inner(report): report()',
    'match value:\n    case [report]: report()',
    'match value:\n    case [x] as report: report()',
    'from elsewhere import report\nreport()',
    'report()\ndel report',
    'with session() as report: report()',
  ])('does not blame the imported function after rebinding in %s', (body) => {
    const r = review(
      'def run():\n    from .api import report\n    ' + body.replaceAll('\n', '\n    ')
    );
    expect(r).toMatchObject({ checkedCalls: 0, issues: [], incompleteConsumers: 0 });
  });

  it('avoids guessing at early calls or conditional imports', () => {
    const r = review(
      'def early():\n    report()\n    from .api import report\ndef conditional():\n    if enabled:\n        from .api import report\n    report()'
    );
    expect(r).toMatchObject({ checkedCalls: 0, issues: [], incompleteConsumers: 0 });
  });

  it('excludes a global import that a nested function may rebind', () => {
    const r = review(
      'from .api import report\ndef replace():\n    global report\n    report = other\nreplace()\nreport()'
    );
    // Only the call to replace() has a stable target.
    expect(r).toMatchObject({ checkedCalls: 1, issues: [], incompleteConsumers: 0 });
  });

  it('normalizes imported identifiers and parameter shadowing consistently', () => {
    const r = review('from .api import report as K\ndef top(K): K()\nK()');
    expect(r).toMatchObject({
      checkedCalls: 1,
      skippedCalls: 1,
      issues: [{ line: 3 }],
      incompleteConsumers: 0,
    });
  });

  it('ties old failures to the original definition even if the alias stays the same', () => {
    const file = (name: string) => `def run():\n    from api import ${name} as call\n    call()\n`;
    const before = new Map([
      ['api.py', 'def f(a): pass\ndef g(b): pass\n'],
      ['use.py', file('f')],
    ]);
    const after = new Map(before).set('use.py', file('g'));
    expect(comparePython(before, after, new Set(['use.py'])).issues).toEqual([
      { line: 3, column: 5, filePath: 'use.py', source: 'api.py', kind: 'missing-argument' },
    ]);
  });

  it('distinguishes independent imports of the same alias in the baseline', () => {
    const body = (a: string, b: string) =>
      'def one():\n    from a import take\n    ' +
      a +
      '\ndef two():\n    from b import take\n    ' +
      b +
      '\n';
    const before = new Map([
      ['a.py', 'def take(a): pass\n'],
      ['b.py', 'def take(b): pass\n'],
      ['use.py', body('take()', 'take(1)')],
    ]);
    const after = new Map(before).set('use.py', body('take(1)', 'take()'));
    expect(comparePython(before, after, new Set(['use.py'])).issues).toEqual([
      { line: 6, column: 5, filePath: 'use.py', source: 'b.py', kind: 'missing-argument' },
    ]);
  });
});

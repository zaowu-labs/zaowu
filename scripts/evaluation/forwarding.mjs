import { mkdirSync } from 'node:fs';
import path from 'node:path';

// A breaking export change, a partial repair and an ambiguous option bag.
export function forwarding({ cwd, git, put, check }) {
  const review = ['dev', 'review', '--worktree', '--impact', '--strict'];
  const api = (unit) => 'def report(path, *rows, unit' + unit + '): pass\n';
  const definition = 'def wrapper(path, *rows, **options):';
  const load = 'from reports import report';
  const client = (fix, local = false) =>
    [
      ...(local ? [definition, '    ' + load] : [load, definition]),
      '    report(path, *rows' + fix + ')',
      '    report(path, *rows, unit="ms")',
      '    report(path, *rows, **options)',
      '',
    ].join('\n');
  put('reports.py', api('=None'));
  put('wrapper.py', client(''));
  git('add', '--', '.');
  put('reports.py', api(''));
  const evidence = ({ impact: { python: p }, strictPassed }) => [
    strictPassed,
    p.incompleteConsumers,
    p.checkedCalls,
    p.dynamicCallsChecked,
    p.skippedCalls,
    p.skippedExamples?.map((i) => i.line),
    p.issues.map((i) => [i.filePath, i.line, i.kind, i.dynamicArguments]),
  ];
  check(
    'dev',
    'missing unit through a variadic wrapper',
    review,
    [false, 0, 2, 2, 1, [5], [['wrapper.py', 3, 'missing-argument', true]]],
    evidence,
    { exit: 1 }
  );
  put('wrapper.py', client('', true));
  check(
    'dev',
    'wrapper with a function-local import',
    review,
    [false, 0, 2, 2, 1, [5], [['wrapper.py', 3, 'missing-argument', true]]],
    evidence,
    { exit: 1 }
  );
  put('wrapper.py', client(', unit="ms"'));
  check(
    'dev',
    'repair forwarding and preserve ambiguous options',
    review,
    [true, 0, 2, 2, 1, [5], []],
    evidence
  );

  mkdirSync(path.join(cwd, 'tools'));
  const caller = (args) =>
    'from measures import report\nif __name__ == "__main__":\n    report("sample"' + args + ')\n';
  put('tools/measures.py', api('=None'));
  put('tools/check.py', caller(''));
  git('add', '--', '.');
  put('tools/measures.py', api(''));
  const locations = ({ strictPassed, impact: { python } }) => [
    strictPassed,
    python.issues.map((i) => [i.source, i.filePath, i.line, i.kind]),
  ];
  check(
    'dev',
    'direct script importing a sibling helper',
    review,
    [false, [['tools/measures.py', 'tools/check.py', 3, 'missing-argument']]],
    locations,
    { exit: 1 }
  );
  put('tools/check.py', caller(', unit="ms"'));
  check('dev', 'repaired sibling call', review, [true, []], locations);
}

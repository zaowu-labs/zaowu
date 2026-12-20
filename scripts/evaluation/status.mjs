import path from 'node:path';

export function statusMigration({ root, git, put, check }) {
  const client = [
    "import type { Phase } from './phase';",
    "export function keep(phase: Phase){return phase==='active'}",
    "export function name(phase:Phase){switch(phase){case 'active':return 'on';default:return 'off'}}",
    '',
  ].join('\n');
  put('phase.ts', "export type Phase = 'active' | 'idle';\n");
  put('logic.ts', client);
  git('add', '--', '.');
  put('phase.ts', "export type Phase = 'ready' | 'idle';\n");
  const review = ['dev', 'review', '--worktree', '--impact', '--strict'];
  const diagnostics = (r) => [
    r.strictPassed,
    r.reviewChecks.callerErrors,
    r.impact.issues.map((e) => [e.filePath, e.line, e.column, e.code, e.kind, e.sources]),
  ];
  check(
    'dev',
    'removed status in a guard and a switch',
    review,
    [
      false,
      2,
      [
        ['logic.ts', 2, 43, 2367, 'comparison', ['phase.ts']],
        ['logic.ts', 3, 54, 2678, 'comparison', ['phase.ts']],
      ],
    ],
    diagnostics,
    { exit: 1 }
  );
  put('logic.ts', client.replaceAll("'active'", "'ready'"));
  check('dev', 'repair the status branches', review, [true, 0, []], diagnostics);

  const guide = path.join(root, 'examples/docs/status.md');
  const updated = path.join(root, 'examples/docs/status-revised.md');
  const compare = ['doc', 'compare', guide, updated, '--context', '1', '--strict'];
  check(
    'doc',
    'locate the replaced instruction on both sides',
    compare,
    [
      false,
      1,
      1,
      6,
      1,
      5,
      'Replace active with ready before the next import.',
      5,
      'Use ready for new imports.',
    ],
    (r) => [
      r.strictPassed,
      r.removed,
      r.added,
      r.unchanged,
      r.hunks,
      r.changes[2].before.line,
      r.changes[2].before.text,
      r.changes[3].after.line,
      r.changes[3].after.text,
    ],
    { exit: 1 }
  );
  check(
    'doc',
    'preserve context in a complete strict stream',
    [...compare, '--jsonl'],
    [['start', 'hunk', 'context', 'removed', 'added', 'context', 'summary'], 4, 6, false],
    (rows) => [
      rows.map((r) => r.type),
      rows[1].before.start,
      rows.at(-2).after.line,
      rows.at(-1).strictPassed,
    ],
    { exit: 1 }
  );
  check(
    'doc',
    'allow the same revised text',
    ['doc', 'compare', updated, updated, '--strict'],
    [true, 7, 0],
    (r) => [r.strictPassed, r.unchanged, r.changes.length]
  );
  check(
    'doc',
    'avoid similar status names',
    ['doc', 'search', guide, 'active', '--whole-word', '--jsonl'],
    [true, [5], 1],
    (rows) => [
      rows[0].wholeWord,
      rows.filter((r) => r.type === 'match').map((r) => r.line),
      rows.at(-1).matches,
    ]
  );
  check(
    'doc',
    'confirm the status instruction',
    ['doc', 'summary', guide, '--focus', 'active', '--whole-word'],
    [true, [5]],
    (r) => [r.wholeWord, r.evidence.map((e) => e.line)]
  );

  const file = path.join(root, 'examples/data/status.csv');
  const analyze = ['data', 'analyze', file, '--metric', 'ms', '--where', 'phase=active', '--trace'];
  check('data', 'measure the original population', analyze, [7, 4, 3, 12, [4], 5], (r) => [
    r.filter.inputRecords,
    r.quality.recordCount,
    r.numericColumns[0].count,
    r.numericColumns[0].average,
    r.distributions[0].invalidRecords,
    r.trace.items[0].location.start,
  ]);
  check(
    'data',
    'compare codes as text',
    [...analyze, '--where', 'run=005', '--where', 'run=006'],
    [2, 13, [5, 6]],
    (r) => [
      r.quality.recordCount,
      r.numericColumns[0].average,
      r.filter.examples.map((e) => e.record),
    ]
  );
  check(
    'data',
    'do not broaden an empty selection',
    [...analyze, '--where', 'run=5'],
    'OPTION_VALUE_INVALID',
    (r) => r.error.code,
    { exit: 1, error: true }
  );

  const groups = [
    'data',
    'analyze',
    path.join(root, 'examples/docs/trials.html'),
    '--table',
    '1',
    '--header-rows',
    '2',
    '--metric',
    'phase / end',
    '--where',
    'series=A',
    '--trace',
  ];
  check(
    'data',
    'do not silently omit rows under a merged label',
    groups,
    'OPTION_VALUE_INVALID',
    (r) => r.error.code,
    { exit: 1, error: true }
  );
  check(
    'data',
    'project only the selected group label',
    [...groups, '--fill-merged', 'series'],
    [2, 12, [3, 4]],
    (r) => [
      r.filter.matchedRecords,
      r.numericColumns[0].average,
      r.filter.examples.map((e) => e.location.row),
    ]
  );
}

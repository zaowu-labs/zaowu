import path from 'node:path';
import { writeDocxFixture } from './formats.mjs';

export async function migration({ cwd, git, put, check }) {
  put('fields.ts', 'export interface Row { sample_id: string; elapsed_ms: number }\n');
  const consumer =
    "import type {Row} from './fields'\nexport function label(row:Row) {\n  return row['sample_id'] + ':' + row['elapsed_ms']\n}\n";
  put('read.ts', consumer);
  git('add', '--', '.');
  put('fields.ts', 'export interface Row { run_id: string; duration_ms: number }\n');
  const review = ['dev', 'review', '--worktree', '--impact', '--strict'];
  const diagnostics = (r) =>
    r.impact.issues.map((e) => [e.filePath, e.line, e.column, e.code, e.sources]);
  check(
    'dev',
    'index access after a field migration',
    review,
    [
      ['read.ts', 3, 10, 7053, ['fields.ts']],
      ['read.ts', 3, 35, 7053, ['fields.ts']],
    ],
    diagnostics,
    { exit: 1 }
  );
  put('read.ts', consumer.replace('sample_id', 'run_id').replace('elapsed_ms', 'duration_ms'));
  check('dev', 'repair both reads', review, [], diagnostics);

  const guide = 'Rename sample_id to run_id. Preserve elapsed_ms <= 500.';
  await writeDocxFixture(path.join(cwd, 'guide.docx'), guide);
  check(
    'doc',
    'locate identifier in Word',
    ['doc', 'search', 'guide.docx', 'sample_id'],
    [[2, guide]],
    (r) => r.matches.map((m) => [m.line, m.text])
  );
  check(
    'doc',
    'cite literal instruction',
    ['doc', 'summary', 'guide.docx', '--focus', 'elapsed_ms'],
    [[2, guide, 'Fixture Report']],
    (r) => r.evidence.map((e) => [e.line, e.text, e.section])
  );
  check(
    'doc',
    'exclude generated heading markers',
    ['doc', 'search', 'guide.docx', '#'],
    0,
    (r) => r.matches.length
  );

  put('old.csv', 'sample_id,elapsed_ms\nA,480\nB,460\n');
  const log = '{"duration_ms":460,"run_id":"B"}\n\n{"duration_ms":450,"run_id":"A"}\n';
  put('new.jsonl', log);
  const compare = [
    'data',
    'compare',
    'old.csv',
    'new.jsonl',
    '--key',
    'sample_id',
    '--map-column',
    'sample_id=run_id',
    '--map-column',
    'elapsed_ms=duration_ms',
    '--strict',
  ];
  check(
    'data',
    'audit the changed measurement',
    [...compare, '--jsonl'],
    [
      [
        { before: 'sample_id', after: 'run_id' },
        { before: 'elapsed_ms', after: 'duration_ms' },
      ],
      'A',
      2,
      3,
      2,
      1,
      '480',
      '450',
      1,
      false,
    ],
    ([start, row, end]) => [
      start.columns.mapped,
      row.key,
      row.before.location.start,
      row.after.location.start,
      row.cells[0].beforeColumn,
      row.cells[0].afterColumn,
      row.cells[0].before,
      row.cells[0].after,
      end.counts.unchanged,
      end.strictPassed,
    ],
    { exit: 1 }
  );
  put('new.jsonl', log.replace('450', '480'));
  check('data', 'verify a pure rename', compare, [true, true, 2], (r) => [
    r.identical,
    r.strictPassed,
    r.counts.unchanged,
  ]);
  check(
    'data',
    'reject a conflicting correspondence',
    [...compare, '--map-column', 'run=run_id', '--jsonl'],
    'OPTION_VALUE_INVALID',
    ([r]) => r.error.code,
    { exit: 1, error: true }
  );
}

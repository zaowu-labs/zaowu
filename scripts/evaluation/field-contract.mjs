// A field documented for all rows must remain readable on both branches,
// including through a function returning a collection.
export function fieldContract({ put, git, check }) {
  const file = 'timing/read.ts';
  const baseline = [
    'type Row = {id:number;note?:string} | {id:string;note?:string};',
    'export declare function load(): Promise<Row[]>;',
    'export interface Entry {row:Row}',
    'export declare const current:Row;',
  ].join('\n');
  put(file, baseline);
  git('add', '--', '.');
  const flags = ['dev', 'review', '--worktree', '--public-api', '--strict'];
  const reads = (r) => [
    r.strictPassed,
    r.reviewChecks.apiGaps,
    r.reviewChecks.apiBreaks,
    r.impact.publicApi.issues.map((item) => [item.exportName, item.kind, item.memberPath]),
  ];
  put(file, baseline.replace(';note?:string', ''));
  check(
    'dev',
    'find a shared optional field removed from just one untagged variant',
    flags,
    [
      false,
      0,
      3,
      [
        ['load', 'lost-member', ['[]', 'note']],
        ['Entry', 'lost-member', ['row', 'note']],
        ['current', 'lost-member', ['note']],
      ],
    ],
    reads,
    { exit: 1 }
  );
  put(file, baseline.replace('id:number', 'id:number;unit?:string'));
  check(
    'dev',
    'accept a repaired shared field and an extra optional field',
    flags,
    [true, 0, 0, []],
    reads
  );

  // The table is the published example, the CSV is the original export.
  // Preserve the JSON escape, the inline pipe and an escaped backtick.
  const sample = '`' + JSON.stringify({ path: 'C:\\demo', a: 'x|y' }) + '`';
  const marker = '\\`';
  put(
    'fields.md',
    [
      '| field | example | kind |',
      '| --- | --- | --- |',
      '| note | ' + sample + ' | text |',
      '| marker | ' + marker + ' | `optional` |',
    ].join('\n')
  );
  check(
    'doc',
    'read a JSON example and an escaped backtick without shifting the final column',
    ['doc', 'tables', 'fields.md', '--table', '1'],
    [
      0,
      [
        ['note', sample, 'text'],
        ['marker', marker, '`optional`'],
      ],
    ],
    (r) => [r.tables[0].paddedRows, r.tables[0].rows]
  );
  put(
    'fields.csv',
    'field,example,kind\nmarker,' +
      marker +
      ',`optional`\nnote,"' +
      sample.replaceAll('"', '""') +
      '",text\n'
  );
  check(
    'data',
    'match the documented field examples to their reordered CSV source',
    [
      'data',
      'compare',
      'fields.csv',
      'fields.md',
      '--against-table',
      '1',
      '--key',
      'field',
      '--strict',
    ],
    [true, 2, 0],
    (r) => [r.strictPassed, r.counts.unchanged, r.counts.changedCells]
  );
}

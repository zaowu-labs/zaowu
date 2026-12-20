// A real field may already use the suffix another column would receive.
export function columnNames({ put, check }) {
  const header = 'id,ms,ms,ms_2';
  const data = header + '\na,1,900,12\nb,2,800,14\n';
  put('timings.csv', data);
  check(
    'data',
    'select the literal metric after a duplicate',
    ['data', 'analyze', 'timings.csv', '--metric', 'ms_2'],
    [13, { column: 3, reason: 'duplicate', name: 'ms_3', original: 'ms', keptColumn: 2 }],
    (r) => [r.numericColumns[0].average, r.headerAdjustments[0]]
  );
  check(
    'data',
    'a late JSON Lines field keeps its exact spelling beyond the sample',
    ['data', 'analyze', '--stdin', '--format', 'jsonl', '--metric', 'ms'],
    [14, 1, 'ms_3', 2],
    (r) => [
      r.numericColumns[0].average,
      r.numericColumns[0].missingCount,
      r.headerAdjustments[0].name,
      r.headerAdjustments[0].keptColumn,
    ],
    { input: '{" ms ":999}\n{"ms":14,"ms_2":100}\n' }
  );
  put('timings.md', 'id|ms|ms|ms_2\n---|---|---|---\na|1|900|12\nb|2|800|14\n');
  check(
    'doc',
    'preserve the repeated names in the original table',
    ['doc', 'tables', 'timings.md', '--table', '1'],
    header.split(','),
    (r) => r.tables[0].headers
  );
  put('ids.csv', 'id,ms\na,1\n');
  check(
    'data',
    'reject ambiguous revision headings before a comparison stream',
    ['data', 'compare', 'ids.csv', 'timings.md', '--against-table', '1', '--key', 'id', '--jsonl'],
    [true, true, true],
    ([r]) => [
      r.error.message.includes('revision'),
      r.error.why.includes('column 3 repeats column 2'),
      r.error.fix.includes('--against-header-rows'),
    ],
    { exit: 1, error: true }
  );
  put('bad.csv', 'id,ms\r\na,1\r\nb,"DO_NOT_ECHO\r\ncontinued"x');
  check(
    'data',
    'locate a malformed quoted field across physical lines',
    ['data', 'compare', 'ids.csv', 'bad.csv', '--key', 'id', '--jsonl'],
    ['DATA_READ_FAILED', true, false],
    ([r]) => [
      r.error.code,
      /revision.*bad\.csv.*lines 3–4, field 2/.test(r.error.why),
      JSON.stringify(r).includes('DO_NOT_ECHO'),
    ],
    { exit: 1, error: true }
  );
}

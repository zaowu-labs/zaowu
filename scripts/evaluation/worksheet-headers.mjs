import { XLSX } from './formats.mjs';

// Offset the entire grid. Keep a blank row inside the merged batch to
// distinguish worksheet coordinates from parsed record numbers.
/** @param {number | string} [secondEnd] */
export function groupedSheet(secondEnd = 30) {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(
    sheet,
    [
      ['team', 'run', 'phase', null],
      [null, null, 'start', 'end'],
      ['A', '01', 2, 10],
      [],
      [null, '02', 4, secondEnd],
      ['B', '01', 3, 60],
    ],
    { origin: 'AA4' }
  );
  sheet['!ref'] = 'AA4:AD9';
  sheet['!merges'] = ['AA4:AA5', 'AB4:AB5', 'AC4:AD4', 'AA6:AA8'].map((r) =>
    XLSX.utils.decode_range(r)
  );
  XLSX.utils.book_append_sheet(workbook, sheet, 'Trials');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

function sequenceWithGap() {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['signal'], [1], [], [2], [3]]);
  sheet.A3 = { t: 'n', f: '1+1' };
  XLSX.utils.book_append_sheet(book, sheet, 'Measurements');
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
}

export function headingChecks({ put, check }) {
  put('missing-result.xlsx', sequenceWithGap());
  check(
    'data',
    'keep an uncached measurement as a gap between adjacent readings',
    ['data', 'analyze', 'missing-result.xlsx', '--metric', 'signal', '--sequence', '--trace'],
    [4, 1, 'gaps', null, { kind: 'sheet', row: 3, column: 1 }],
    (r) => [
      r.quality.recordCount,
      r.sequence.adjacentPairs,
      r.sequence.reason,
      r.sequence.lag1,
      r.trace.items[0].location,
    ]
  );
  const file = 'grouped.xlsx';
  put(file, groupedSheet());
  const headings = ['--header-rows', '2'];
  check(
    'data',
    'separate worksheet headings from observations',
    ['data', 'inspect', file, ...headings],
    [3, ['team', 'run', 'phase / start', 'phase / end'], ['', '', 'start', 'end']],
    (r) => [r.rowCount, r.columns, r.headerGrid[1]]
  );
  check(
    'data',
    'select a combined metric at physical worksheet rows',
    [
      'data',
      'analyze',
      file,
      ...headings,
      '--where',
      'team=A',
      '--fill-merged',
      'team',
      '--metric',
      'phase / end',
      '--trace',
    ],
    [20, [6, 8]],
    (r) => [r.numericColumns[0].average, r.filter.examples.map((e) => e.location.row)]
  );
  put(
    'grouped.html',
    [
      '<table><tr><th rowspan="2">team</th><th rowspan="2">run</th><th colspan="2">phase</th></tr>',
      '<tr><th>start</th><th>end</th></tr>',
      '<tr><td>B</td><td>01</td><td>3</td><td>60</td></tr>',
      '<tr><td rowspan="2">A</td><td>02</td><td>4</td><td>31</td></tr>',
      '<tr><td>01</td><td>2</td><td>10</td></tr></table>',
    ].join('\n')
  );
  check(
    'data',
    'trace one changed grouped value from a worksheet to reordered HTML',
    [
      'data',
      'compare',
      file,
      'grouped.html',
      ...headings,
      '--against-table',
      '1',
      '--against-header-rows',
      '2',
      '--key',
      'team',
      '--key',
      'run',
      '--fill-merged',
      'team',
      '--jsonl',
    ],
    [3, ['A', '02'], 8, 4, 'phase / end', 30, 4, '30', '31'],
    (rows) => {
      const event = rows[1],
        cell = event.cells[0];
      return [
        rows.length,
        event.key,
        event.before.location.row,
        event.after.location.row,
        cell.column,
        cell.beforeColumn,
        cell.afterColumn,
        cell.before,
        cell.after,
      ];
    }
  );
  check(
    'data',
    'reject a heading that absorbs the first shared group',
    ['data', 'sample', file, '--header-rows', '3'],
    'OPTION_VALUE_INVALID',
    (r) => r.error.code,
    { error: true, exit: 1 }
  );
}

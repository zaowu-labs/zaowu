import { XLSX } from './formats.mjs';

export function mergedWorkbook() {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(
    sheet,
    [
      ['team', 'run', 'score', 'samples'],
      ['A', '01', 10, 3],
      [],
      [null, '02', 30, 1],
      ['B', '01', 60, 2],
    ],
    { origin: 'AA4' }
  );
  sheet['!ref'] = 'AA4:AD8';
  sheet['!merges'] = [XLSX.utils.decode_range('AA5:AA7')];
  XLSX.utils.book_append_sheet(book, sheet, 'Trials');
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
}

export function mergedChecks({ put, check }) {
  put('sheet.xlsx', mergedWorkbook());
  put('flat.csv', 'device,run,score,samples\nB,01,60,2\nA,02,30,1\nA,01,10,3\n');
  const base = ['data', 'analyze', 'sheet.xlsx', '--metric', 'score'];
  const fill = ['--fill-merged', 'team'];
  check(
    'data',
    'warn about shared group labels without projecting them',
    [...base, '--group-by', 'team'],
    ['team', 1, 10, 1],
    (r) => [
      r.mergedCells.unfilledGroup,
      r.grouping.groups[0].count,
      r.grouping.groups[0].average,
      r.grouping.excluded,
    ]
  );
  check(
    'data',
    'filter then weight an offset merge without manufacturing an empty record',
    [...base, ...fill, '--where', 'team=A', '--weight', 'samples', '--trace'],
    [3, 2, 15, 20, 1, 27, [5, 7]],
    (r) => [
      r.filter.inputRecords,
      r.filter.matchedRecords,
      r.weighted.average,
      r.weighted.rowAverage,
      r.mergedCells.filledRecords,
      r.mergedCells.first.column,
      r.filter.examples.map((e) => e.location.row),
    ]
  );
  check(
    'data',
    'join a renamed compound key from a sparse worksheet to flat records',
    [
      'data',
      'compare',
      'flat.csv',
      'sheet.xlsx',
      '--map-column',
      'device=team',
      '--key',
      'device',
      '--key',
      'run',
      '--fill-merged',
      'device',
      '--jsonl',
      '--strict',
    ],
    ['team', 1, 3, true],
    ([start, end]) => [
      start.revision.mergedCells.filledColumn,
      start.revision.mergedCells.filledRecords,
      end.counts.unchanged,
      end.identical,
    ]
  );
  put(
    'shared.html',
    '<table><tr><th>run<th>score<th>day<tr><td>1<td rowspan="2">10<td>2026-01-01<tr><td>2<td>2026-01-02</table>'
  );
  check(
    'doc',
    'reject shared readings before independent observations are counted',
    ['data', 'analyze', 'shared.html', '--table', '1', '--metric', 'score', '--trend', 'day'],
    ['OPTION_VALUE_INVALID', true],
    (r) => [r.error.code, r.error.why.includes('row 2, column 2')],
    { exit: 1, error: true }
  );
  put(
    'crossing.html',
    '<table><tr><th rowspan="2">run<th>score<tr><th>estimated<tr><td>1<td>20</table>'
  );
  check(
    'doc',
    'keep a multirow heading out of the data',
    ['data', 'analyze', 'crossing.html', '--table', '1', '--metric', 'score'],
    ['OPTION_VALUE_INVALID', true],
    (r) => [r.error.code, r.error.fix.includes('--header-rows')],
    { exit: 1, error: true }
  );
}

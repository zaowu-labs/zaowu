import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { XLSX } from './formats.mjs';
import { isDeepStrictEqual } from 'node:util';

const one = (name, values, select, want) => [
  name,
  ['item', 'amount'],
  values.map((v, i) => ['row' + i, v]),
  [],
  select,
  want,
];
const distribution = (r) => r.distributions?.[0];
const groups = ['--metric', 'y', '--group-by', 'x'];
const trend = ['--metric', 'y', '--trend', 'x'];
const correlate = ['--metric', 'y', '--correlate', 'x'];
const pairs = (name, rows, options, select, want) => [
  name,
  ['x', 'y'],
  rows,
  options,
  select,
  want,
];
const groupMeans = (r) => r.grouping?.groups.map((g) => [g.key, g.count, g.average]);
const series = (r) => r.trend?.points.map((p) => [p.key, p.average]);
const relation = (r) => [
  r.correlation?.pairs,
  r.correlation?.coefficient === null ? null : Math.round(r.correlation?.coefficient * 1e6) / 1e6,
];

const cases = [
  one('refunds', [-10, 0, 25, 45], (r) => r.numericColumns?.[0]?.average, 15),
  one('skew', [12, 13, 12, 84, 11, 10], (r) => distribution(r)?.median, 12),
  one('lower-tail', [-95, 25, 24, 23, 22, 21, 21], (r) => distribution(r)?.outlierRecords, [1]),
  one('quartiles', [8, 1, 3, 4], (r) => [distribution(r)?.q1, distribution(r)?.q3], [2.5, 5]),
  one('constant', [9, 9, 9, 9, 9], (r) => distribution(r)?.outlierCount, 0),
  one('zero-spread', [1, 1, 99, 1, 1, 1, 1], (r) => distribution(r)?.outlierRecords, [3]),
  one(
    'partial',
    [7, '', 3, 'pending', 0],
    (r) => [
      r.numericColumns?.[0]?.missingCount,
      r.numericColumns?.[0]?.nonNumericCount,
      distribution(r)?.median,
    ],
    [1, 1, 3]
  ),
  one('quantity', ['1,500', '800', '1,200'], (r) => distribution(r)?.median, 1200),
  one('precision', ['9007199254740993', '4'], (r) => r.precisionExcludedByColumn?.amount, 1),
  one('codes', ['009', '002', '001'], (r) => r.numericColumns?.length, 0),
  pairs(
    'duplicate',
    [
      ['A', 4],
      ['B', 4],
      ['A', 4],
      ['A', 4],
    ],
    [],
    (r) => [r.quality?.duplicateCount, r.quality?.duplicateRecords],
    [2, [3, 4]]
  ),
  pairs(
    'revenue',
    [
      ['东区', 10],
      ['东区', 22],
      ['北区', -4],
    ],
    groups,
    groupMeans,
    [
      ['东区', 2, 16],
      ['北区', 1, -4],
    ]
  ),
  pairs(
    'empty-key',
    [
      ['X', 3],
      ['', 8],
      ['X', 'n/a'],
    ],
    groups,
    (r) => [r.grouping?.excluded, groupMeans(r)],
    [2, [['X', 1, 3]]]
  ),
  pairs(
    'literal-keys',
    [
      ['__proto__', 2],
      ['constructor', 3],
    ],
    groups,
    groupMeans,
    [
      ['__proto__', 1, 2],
      ['constructor', 1, 3],
    ]
  ),
  pairs(
    'location',
    [
      ['Paris, FR', 9],
      ['Paris, FR', 3],
      ['東京', 7],
    ],
    groups,
    groupMeans,
    [
      ['Paris, FR', 2, 6],
      ['東京', 1, 7],
    ]
  ),
  pairs(
    'daily',
    [
      ['2025-01-03', 10],
      ['2025-01-02', 5],
      ['2025-01-03', 4],
    ],
    trend,
    series,
    [
      ['2025-01-02', 5],
      ['2025-01-03', 7],
    ]
  ),
  pairs(
    'leap',
    [
      ['2024-02-29', 1],
      ['2025-02-29', 2],
      ['2025-03-01', 3],
    ],
    trend,
    (r) => [r.trend?.excluded, r.trend?.direction],
    [1, 'up']
  ),
  pairs(
    'no-trend',
    [
      ['2022-12-31', 7],
      ['2023-01-01', 7],
    ],
    trend,
    (r) => r.trend?.direction,
    'flat'
  ),
  pairs(
    'invalid-dates',
    [
      ['2025-04-31', 1],
      ['2025-03-01', 2],
      ['today', 9],
    ],
    trend,
    (r) => r.trend?.direction,
    'insufficient'
  ),
  pairs(
    'returns',
    [
      ['2025-03-02', -2],
      ['2025-03-01', -1],
    ],
    trend,
    (r) => r.trend?.direction,
    'down'
  ),
  pairs(
    'pairwise',
    [
      [1, 2],
      [2, 4],
      [3, 6],
      [9, ''],
      ['?', 44],
    ],
    correlate,
    relation,
    [3, 1]
  ),
  pairs(
    'inverse',
    [
      [1, 3],
      [2, 2],
      [3, 1],
      [4, 0],
    ],
    correlate,
    relation,
    [4, -1]
  ),
  pairs(
    'orthogonal',
    [
      [-1, 1],
      [0, -2],
      [1, 1],
    ],
    correlate,
    relation,
    [3, 0]
  ),
  pairs(
    'no-variance',
    [
      [1, 9],
      [2, 9],
      [3, 9],
    ],
    correlate,
    relation,
    [3, null]
  ),
  pairs(
    'small-sample',
    [
      [9, 1],
      [8, 2],
    ],
    correlate,
    relation,
    [2, null]
  ),
];

function writeTable(file, ext, headers, rows) {
  const matrix = [headers, ...rows];
  if (ext === 'xlsx') {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(matrix), 'Orders');
    XLSX.writeFile(wb, file);
  } else if (ext === 'json')
    writeFileSync(
      file,
      JSON.stringify(rows.map((row) => Object.fromEntries(headers.map((h, i) => [h, row[i]]))))
    );
  else {
    const sep = ext === 'csv' ? ',' : '\t';
    writeFileSync(
      file,
      matrix
        .map((row) => row.map((v) => (String(v).includes(sep) ? '"' + v + '"' : v)).join(sep))
        .join('\r\n')
    );
  }
}

export async function dataTasks({ root, run, check, split }) {
  for (const [i, [id, headers, rows, args, select, want]] of cases.entries()) {
    if (!split(i % 5 === 4)) continue;
    for (const ext of ['csv', 'tsv', 'json', 'xlsx']) {
      const file = path.join(root, id + '.' + ext);
      writeTable(file, ext, headers, rows);
      const result = await run('data', ['analyze', file, ...args]);
      const got = select(result);
      check(
        'data',
        id + '/' + ext,
        result.status === 'ok' && isDeepStrictEqual(got, want),
        want,
        result.error?.code ?? got
      );
    }
  }
}

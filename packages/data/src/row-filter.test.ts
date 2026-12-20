import { Readable } from 'node:stream';
import { expect, it } from 'vitest';
import {
  analyzePipedData,
  analyzeDocumentTable,
  type AnalysisOptions,
  type RowCondition,
} from './index.js';

const keep = { column: 'flag', value: 'yes' };
const analyze = (csv: string, options: AnalysisOptions = {}) =>
  analyzePipedData(Readable.from([csv]), 'csv', { where: [keep], trace: true, ...options });

it('keeps original multiline locations, even after removing the first record and a middle record', async () => {
  const report = await analyze(
    'flag,n,note\nno,99,other\nyes,4,"one\ntwo"\nno,7,skip\nyes,4,"one\ntwo"\n\nyes,?,x\nyes,,x\n',
    { metric: 'n' }
  );
  expect(report.filter).toEqual({
    conditions: [{ column: 'flag', values: ['yes'] }],
    inputRecords: 6,
    matchedRecords: 4,
    examples: [
      { record: 2, location: { kind: 'lines', start: 3, end: 4 } },
      { record: 4, location: { kind: 'lines', start: 6, end: 7 } },
      { record: 5, location: { kind: 'lines', start: 9, end: 9 } },
      { record: 6, location: { kind: 'lines', start: 10, end: 10 } },
    ],
  });
  expect(report.quality).toMatchObject({
    recordCount: 4,
    duplicateCount: 1,
    duplicateRecords: [4],
    missingByColumn: { n: 1 },
  });
  expect(report.trace?.items).toMatchObject([
    { record: 4, reason: 'duplicate', location: { start: 6, end: 7 } },
    { record: 5, reason: 'invalidNumber', location: { start: 9 } },
    { record: 6, reason: 'missing', location: { start: 10 } },
  ]);
});

it('computes groups, dates, pairs and exclusions over the same filtered population', async () => {
  const report = await analyze(
    [
      'flag,n,rig,day,second',
      'no,55,other,1999-03-01,8',
      'yes,1,a,2025-03-01,4',
      'no,120,other,1999-03-02,6',
      'yes,2,a,2025-03-04,8',
      'yes,3,,invalid,12',
      'yes,4,b,,bad',
      'yes,?,b,2025-03-05,16',
    ].join('\n'),
    { metric: 'n', trend: 'day', groupBy: 'rig', correlate: 'second' }
  );
  expect(report.grouping).toMatchObject({
    groups: [
      { key: 'a', count: 2, average: 1.5 },
      { key: 'b', count: 1, average: 4 },
    ],
    excludedRecords: [5, 7],
  });
  expect(report.trend).toMatchObject({
    excludedRecords: [5, 6, 7],
    points: [
      { key: '2025-03-01', average: 1 },
      { key: '2025-03-04', average: 2 },
    ],
    byGroup: { groups: [{ key: 'a', first: { average: 1 }, last: { average: 2 } }] },
  });
  expect(report.correlation).toMatchObject({
    pairs: 3,
    coefficient: 1,
    rankCoefficient: 1,
    excludedRecords: [6, 7],
  });
  expect(report.trace?.items.filter((r) => r.comparison)).toMatchObject([
    { record: 5, reason: 'missingKey', comparison: 'grouping' },
    { record: 5, reason: 'invalidKey', comparison: 'trend' },
    { record: 6, reason: 'missingKey', comparison: 'trend' },
    { record: 6, reason: 'invalidKey', comparison: 'correlation' },
  ]);
});

it('does not bridge gaps between selected runs or mark a contiguous subrange as broken', async () => {
  const options = { metric: 'n', sequence: true };
  const split = await analyze('flag,n\nyes,1\nno,2\nyes,3\nyes,4', options);
  expect(split.sequence).toMatchObject({ lag1: null, adjacentPairs: 1, reason: 'gaps' });
  const run = await analyze('flag,n\nno,2\nyes,1\nyes,3\nyes,4\nno,5', options);
  expect(run.sequence?.adjacentPairs).toBe(2);
  expect(run.sequence?.lag1).toBeTypeOf('number');
});

it('matches blank and absent keys across sparse JSON, with zero-based array provenance', async () => {
  const data = [
    { flag: 'yes', n: 0 },
    { n: 2 },
    { flag: null, n: 2 },
    { flag: ' ', n: 2 },
    { flag: 'no', n: 0 },
    { n: 2 },
    { n: 2 },
    { flag: '', n: 99 },
    { n: '9007199254740993' },
  ];
  const report = await analyzePipedData(Readable.from([JSON.stringify(data)]), 'json', {
    where: [{ column: 'flag', value: '' }],
    metric: 'n',
    trace: true,
  });
  expect(report.filter?.matchedRecords).toBe(7);
  expect(report.distributions[0]).toMatchObject({ outlierRecords: [8], invalidRecords: [9] });
  expect(report.trace?.items.at(-1)).toMatchObject({
    record: 9,
    reason: 'precision',
    location: { kind: 'json', index: 8 },
  });
  expect(report.filter?.examples[0]).toEqual({ record: 2, location: { kind: 'json', index: 1 } });
});

it('matches text literally, trims spaces and bounds examples without truncating statistics', async () => {
  const table =
    '__proto__,flag,n\n0,yes,500\n' +
    Array.from({ length: 22 }, (_, i) => '00, yes ,' + i).join('\n');
  const report = await analyze(table, {
    where: [
      { column: ' __proto__ ', value: '00' },
      keep,
      { column: 'flag', value: ' yes ' },
      { column: 'flag', value: 'on' },
    ],
    metric: 'n',
    trace: false,
  });
  expect(report.filter?.conditions).toEqual([
    { column: '__proto__', values: ['00'] },
    { column: 'flag', values: ['yes', 'on'] },
  ]);
  expect(report.filter?.examples).toEqual(
    Array.from({ length: 10 }, (_, i) => ({ record: i + 2 }))
  );
  expect(report.numericColumns[0]).toMatchObject({ average: 10.5, count: 22 });
  expect((await analyze(table, { where: [] })).filter).toBeUndefined();
});

it('retains original document positions after selecting across PDF pages and header levels', () => {
  const rows = [
    ['no', '10'],
    ['yes', '5'],
    ['no', '2'],
    ['yes', 'pending'],
  ];
  const report = analyzeDocumentTable(
    { filePath: 'report.pdf', headers: ['flag', 'n'], rows },
    {
      format: 'pdf',
      number: 2,
      page: 4,
      headerRows: 2,
      segments: [
        { number: 2, page: 4, firstRecord: 1, rowCount: 2 },
        { number: 3, page: 5, firstRecord: 3, rowCount: 2 },
      ],
    },
    { where: [keep], metric: 'n', trace: true }
  );
  expect(report.filter?.examples).toMatchObject([
    { record: 2, location: { table: 2, page: 4, row: 4 } },
    { record: 4, location: { table: 3, page: 5, row: 4 } },
  ]);
  expect(report.trace?.items).toMatchObject([
    { record: 4, location: { table: 3, page: 5, row: 4, column: 2 } },
  ]);
  expect(rows).toHaveLength(4);
});

it('rejects invalid selections, and still parses excluded rows before returning results', async () => {
  for (const where of [
    [null],
    {},
    [{}],
    [{ column: 'flag', value: 42 }],
    Array(1025).fill(keep),
    [{ column: 'flag', value: 'YES' }],
  ])
    await expect(
      analyze('flag,n\nyes,1', { where: where as RowCondition[] })
    ).rejects.toMatchObject({ code: 'OPTION_VALUE_INVALID' });
  await expect(
    analyzePipedData(Readable.from(['{"flag":"yes","n":1}\n{"flag":"no","n":}']), 'jsonl', {
      where: [keep],
    })
  ).rejects.toMatchObject({ code: 'DATA_READ_FAILED' });
});

it('validates before consuming input and freezes the selection during an asynchronous read', async () => {
  let read = false;
  async function* rows() {
    read = true;
    yield 'flag,n\nyes,7\nno,2';
  }
  await expect(
    analyzePipedData(rows(), 'csv', { where: [{ column: ' ', value: 'yes' }] })
  ).rejects.toMatchObject({ code: 'OPTION_VALUE_INVALID' });
  expect(read).toBe(false);
  const conditions = [{ ...keep }];
  const pending = analyzePipedData(rows(), 'csv', { where: conditions, metric: 'n' });
  conditions[0].value = 'no';
  const report = await pending;
  expect(report.numericColumns[0].average).toBe(7);
  expect(report.filter?.conditions[0].values).toEqual(['yes']);
});

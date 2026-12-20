import { Readable } from 'node:stream';
import { it, expect } from 'vitest';
import { analyzePipedData } from './index.js';

it('counts physical lines across mixed endings, empty lines and quoted cells even on one-byte chunks', async () => {
  const bytes = Buffer.from(
    '\uFEFFday,value,note\r\nok,1,1\r\n\t\r\nwrong,bad,"书\r\n书\n书"\r2024-02-29,4,a\n2024-03-01,,2'
  );
  const result = await analyzePipedData(
    Readable.from(Array.from(bytes, (b) => Buffer.from([b]))),
    'csv',
    { metric: 'value', trend: 'day', trace: true }
  );
  expect(result.trace?.items).toEqual([
    {
      record: 1,
      reason: 'invalidKey',
      column: 'day',
      comparison: 'trend',
      location: { kind: 'lines', start: 2, end: 2 },
    },
    {
      record: 2,
      reason: 'invalidNumber',
      column: 'value',
      location: { kind: 'lines', start: 4, end: 6 },
    },
    {
      record: 4,
      reason: 'missing',
      column: 'value',
      location: { kind: 'lines', start: 8, end: 8 },
    },
  ]);
  expect(result.trend?.excluded).toBe(3);
  expect(JSON.stringify(result.trace)).not.toContain('书');
});
it('traces gaps in TSV, precision exclusions, JSON duplicates and outliers', async () => {
  const tsv = await analyzePipedData(
    Readable.from(['\r\nv\n2\n\n9007199254740993\n\nbad']),
    'tsv',
    { trace: true }
  );
  expect(tsv.trace?.items).toMatchObject([
    { record: 2, reason: 'precision', location: { start: 5 } },
    { record: 3, reason: 'invalidNumber', location: { start: 7 } },
  ]);
  const json = await analyzePipedData(
    Readable.from([JSON.stringify([1, 1, 1, 1, 1, 99].map((v) => ({ v })))]),
    'json',
    { trace: true }
  );
  expect(json.trace?.items[0]).toEqual({
    record: 2,
    reason: 'duplicate',
    location: { kind: 'json', index: 1 },
  });
  expect(json.trace?.items.at(-1)).toMatchObject({
    record: 6,
    reason: 'outlier',
    location: { kind: 'json', index: 5 },
  });
});
it('keeps examples bounded and trace fields opt-in', async () => {
  const table = ['a,b,c,d,e,f,g', '1,2,3,4,5,6,7', ...Array(12).fill('x,x,x,x,x,x,x')].join('\n');
  expect((await analyzePipedData(Readable.from([table]))).trace).toBeUndefined();
  const trace = (await analyzePipedData(Readable.from([table]), 'csv', { trace: true })).trace;
  expect(trace?.items).toHaveLength(50);
  expect(trace?.omittedExamples).toBe(30);
});
it('fails on missing, undecodable, truncated, interrupted or oversize streams', async () => {
  async function* fail() {
    yield 'value\n';
    throw Error('unexpected');
  }
  for (const value of [
    undefined,
    Readable.from(['  ']),
    Readable.from([Buffer.from([0xff])]),
    Readable.from(['a\n"oops']),
    fail(),
  ]) {
    await expect(analyzePipedData(value)).rejects.toMatchObject({ code: 'DATA_READ_FAILED' });
  }
  await expect(
    analyzePipedData(Readable.from([Buffer.alloc(20 * 1024 * 1024), Buffer.alloc(1)]))
  ).rejects.toMatchObject({ code: 'DATA_INPUT_TOO_LARGE' });
});

it('keeps physical locations for sparse text and precision-only columns without distributions', async () => {
  const table = await analyzePipedData(
    Readable.from(['[{"id":9007199254740993,"name":"ok"},{"id":9007199254740995}]']),
    'json',
    { trace: true }
  );
  expect(table.distributions).toEqual([]);
  expect(table.trace?.items).toEqual([
    { record: 1, location: { kind: 'json', index: 0 }, column: 'id', reason: 'precision' },
    { record: 2, location: { kind: 'json', index: 1 }, column: 'id', reason: 'precision' },
    { record: 2, location: { kind: 'json', index: 1 }, column: 'name', reason: 'missing' },
  ]);
  const single = await analyzePipedData(Readable.from(['{"id":9007199254740993}']), 'json', {
    trace: true,
  });
  expect(single.trace?.items[0].location).toEqual({ kind: 'json', index: null });
});

it('samples precision losses and comparison errors even after ten invalid metrics', async () => {
  const rows = [
    'value,day,pair',
    ...Array.from({ length: 10 }, (_, i) => `bad${i},,`),
    '9007199254740993,,',
    '3,,bad',
    '4,invalid,',
    '1,2025-02-01,1',
  ];
  const result = await analyzePipedData(Readable.from([rows.join('\n')]), 'csv', {
    trace: true,
    metric: 'value',
    trend: 'day',
    correlate: 'pair',
  });
  expect(result.distributions[0].invalidRecords).toHaveLength(10);
  expect(result.trace?.items.slice(10)).toMatchObject([
    { record: 11, reason: 'precision', column: 'value' },
    { record: 12, reason: 'missingKey', comparison: 'trend' },
    { record: 12, reason: 'invalidKey', comparison: 'correlation' },
    { record: 13, reason: 'invalidKey', comparison: 'trend' },
    { record: 13, reason: 'missingKey', comparison: 'correlation' },
  ]);
});

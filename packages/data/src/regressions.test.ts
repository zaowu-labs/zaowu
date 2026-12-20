import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeData, inferDataSchema, inspectData, sampleData } from './index';

describe('JSON data regressions', () => {
  it.each([false, true])(
    'keeps exact JSON keys bound to their own values and exposes the generated alternatives (array=%s)',
    async (array) => {
      const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-json-'));
      const file = path.join(root, 'data.json');
      const record = { ' amount ': 10, amount: 20, '': 'empty key', column_3: 'original' };
      try {
        await writeFile(file, JSON.stringify(array ? [record] : record));
        const sampled = await sampleData(file);
        expect(sampled.rows).toEqual([
          { amount_2: '10', amount: '20', column_3_2: 'empty key', column_3: 'original' },
        ]);
        expect(sampled.headerAdjustments).toEqual([
          { column: 1, original: 'amount', keptColumn: 2, name: 'amount_2', reason: 'duplicate' },
          { column: 3, name: 'column_3_2', reason: 'blank' },
        ]);
        expect((await analyzeData(file)).numericColumns).toMatchObject([
          { column: 'amount_2', average: 10 },
          { column: 'amount', average: 20 },
        ]);
        expect((await analyzeData(file, { metric: 'amount' })).numericColumns[0].average).toEqual(
          record.amount
        );
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    }
  );

  it('treats absent prototype-named JSON fields as missing cells', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-json-'));
    const file = path.join(root, 'data.json');
    try {
      await writeFile(file, '[{"constructor":"own","toString":"own","__proto__":"own"},{}]');
      expect((await sampleData(file)).rows[1]).toEqual(
        JSON.parse('{"constructor":"","toString":"","__proto__":""}')
      );
      const missing = (await inspectData(file)).missingByColumn;
      expect(JSON.stringify(missing)).toBe('{"constructor":1,"toString":1,"__proto__":1}');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

it('preserves exact JSON token text inside objects and arrays while validating input grammar', async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'zw-record-'));
  const file = path.join(cwd, 'record.json');
  try {
    await writeFile(
      file,
      '{" escaped key ": {"value": [ 1e400, -0, 1.2300, " {  42 } ", null, true ]}, "zero": -0, "s":"0012",  "repeat":9007199254740993}'
    );
    expect((await sampleData(file)).rows[0]).toEqual({
      'escaped key': '{"value":[1e400,-0,1.2300," {  42 } ",null,true]}',
      zero: '-0',
      s: '0012',
      repeat: '9007199254740993',
    });
    for (const malformed of [
      '{123:4}',
      '[{"a":01}]',
      '{"n":1e}',
      '{"a":"unterminated}',
      '[{"n":1},42]',
    ]) {
      await writeFile(file, malformed);
      await expect(sampleData(file)).rejects.toMatchObject({ code: 'DATA_READ_FAILED' });
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

it('uses the same grouped quantity rules for CSV schema and statistics', async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'zw-quantities-'));
  const file = path.join(cwd, 'sales.csv');
  try {
    await writeFile(
      file,
      'volume,amount,code,units,bad,id,tiny,decimal\n"1,000","USD 1,000",0001,1kg,"1,23",9007199254740993,1e-500,0.10000000000000001\n"2,000","2,000 CNY",0002,2kg,"01,200",9223372036854775807,1e400,0.10000000000000002\n'
    );
    expect((await inferDataSchema(file)).columns.map((c) => c.type)).toEqual([
      'number',
      'currency',
      'string',
      'string',
      'string',
      'string',
      'string',
      'mixed',
    ]);
    const report = await analyzeData(file);
    expect(report.precisionExcludedByColumn).toEqual({ id: 2, tiny: 2, decimal: 1 });
    expect(report.numericColumns.map((c) => c.column)).toEqual(['volume', 'decimal']);
    expect(report.numericColumns[0]).toMatchObject({
      count: 2,
      min: 1000,
      max: 2000,
      average: 1500,
    });
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

it('keeps precision decisions stable across equivalent decimal and scientific spellings', async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'zw-equivalent-numbers-'));
  const file = path.join(cwd, 'measurements.csv');
  try {
    await writeFile(
      file,
      [
        'inexact,unprintable,exact,measurement',
        '1000000000000000100,1000000000000000128,9007199254740992,1e308',
        '1.0000000000000001e18,1.000000000000000128e18,90071992547409920e-1,' +
          '1' +
          '0'.repeat(308),
        '10000000000000001e2,100000000000000012800e-2,9.007199254740992E+15,100e306',
      ].join('\n')
    );
    const analysis = await analyzeData(file);
    expect(analysis.precisionExcludedByColumn).toEqual({ inexact: 3, unprintable: 3 });
    expect(analysis.numericColumns).toMatchObject([
      { column: 'exact', count: 3, average: 9007199254740992 },
      { column: 'measurement', count: 3, average: 1e308 },
    ]);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

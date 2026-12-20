import { mkdtemp, rm, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  analyzeData,
  analyzePipedData,
  cleanData,
  compareData,
  inspectData,
  inferDataSchema,
  sampleData,
} from './index.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'zw-import-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});
async function input(name: string, data: string | Buffer) {
  const path = join(dir, name);
  await writeFile(path, data);
  return path;
}
const rows = [
  [' ms ', 'ms', 'ms_2', '', 'column_4', 'ms_3'],
  ['900', '1', '12', '4', 'east', '0'],
  ['800', '2', '14', '2', 'west', '0'],
];
const names = ['ms_4', 'ms', 'ms_2', 'column_4_2', 'column_4', 'ms_3'];
const notes = [
  { column: 1, reason: 'duplicate', name: 'ms_4', original: 'ms', keptColumn: 2 },
  { column: 4, reason: 'blank', name: 'column_4_2' },
];

it.each(['csv', 'tsv', 'xlsx'] as const)(
  'keeps filters, weights, metrics and exports on the requested %s columns',
  async (format) => {
    let bytes: Buffer;
    if (format === 'xlsx') {
      const wb = XLSX.utils.book_new();
      const sheet = XLSX.utils.aoa_to_sheet([]);
      XLSX.utils.sheet_add_aoa(sheet, rows, { origin: 'AA4' });
      sheet['!ref'] = 'AA4:AF6';
      XLSX.utils.book_append_sheet(wb, sheet, 'Readings');
      bytes = XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' });
    } else
      bytes = Buffer.from(
        '\ufeff\r\n' + rows.map((row) => row.join(format === 'csv' ? ',' : '\t')).join('\r\n'),
        'utf16le'
      );
    const file = await input('table.' + format, bytes);
    const headerAdjustments =
      format === 'xlsx'
        ? [
            { ...notes[0], column: 27, keptColumn: 28 },
            { ...notes[1], column: 30 },
          ]
        : notes;
    expect(await inspectData(file)).toMatchObject({ columns: names, headerAdjustments });
    expect((await sampleData(file, { rows: 1 })).rows[0]).toMatchObject({
      ms: '1',
      ms_2: '12',
      ms_4: '900',
      column_4: 'east',
    });
    const schema = await inferDataSchema(file);
    expect(schema.headerAdjustments).toEqual(headerAdjustments);
    expect(schema.columns.map((column) => column.column)).toEqual(names);
    const settings = { metric: 'ms_2', where: [{ column: 'column_4', value: 'east' }] };
    const report = await analyzeData(file, settings);
    expect(report).toMatchObject({
      headerAdjustments,
      numericColumns: [{ count: 1, average: 12 }],
    });
    expect(
      (await analyzeData(file, { metric: 'ms', weight: 'ms_2' })).weighted?.average
    ).toBeCloseTo(40 / 26);
    if (format !== 'xlsx') {
      expect(await analyzePipedData(Readable.from([bytes]), format, settings)).toEqual({
        ...report,
        filePath: '<stdin>',
        inputFormat: format,
      });
    }
    const outputPath = join(dir, 'clean.csv');
    const preview = await cleanData(file, { outputPath });
    expect(preview).toMatchObject({ headerAdjustments, trimmedCells: 1, wroteFile: false });
    await cleanData(file, { outputPath, yes: true, expectedContent: preview.content });
    expect((await readFile(outputPath, 'utf8')).split('\n')[0]).toBe(names.join(','));
    expect((await inspectData(outputPath)).headerAdjustments).toBeUndefined();
    expect((await analyzeData(outputPath, settings)).numericColumns).toEqual(report.numericColumns);
    await expect(
      compareData({ filePath: outputPath }, { filePath: file }, 'ms')
    ).rejects.toMatchObject({
      code: 'OPTION_VALUE_INVALID',
      message: expect.stringContaining(format === 'xlsx' ? 'column 27' : 'column 1'),
      why: expect.stringContaining(format === 'xlsx' ? 'column 28' : 'column 2'),
    });
  }
);

it.each(['json', 'jsonl'] as const)(
  'reserves %s names encountered after the sampled prefix',
  async (format) => {
    const records = ['{" id ":99,"":31,"v":2}', '{"id":42,"id_2":7,"column_2":"ok","v":6}'];
    const source = format === 'json' ? '[' + records.join(',') + ']' : records.join('\n');
    const file = await input('late.' + format, source);
    const sample = await sampleData(file, { rows: 1 });
    expect(sample.columns).toEqual(['id_3', 'column_2_2', 'v', 'id', 'id_2', 'column_2']);
    expect(sample.rows[0]).toMatchObject({ id: '', id_3: '99', column_2: '', column_2_2: '31' });
    const report = await analyzeData(file, { metric: 'v', where: [{ column: 'id', value: '42' }] });
    expect(report.numericColumns[0].average).toBe(6);
    expect(report.headerAdjustments).toEqual(sample.headerAdjustments);
  }
);

it.each(['\n', '\r', '\r\n'])(
  'keeps multiline CSV error locations beyond a sample with %j',
  async (eol) => {
    const source = ['id,n', 'A,1', '', 'B,"private', 'entry"x'].join(eol);
    const file = await input('malformed.csv', source);
    const error = {
      code: 'DATA_READ_FAILED',
      why: expect.stringMatching(/^(?!.*private).*malformed\.csv.*lines 4–5, field 2/),
    };
    await expect(sampleData(file, { rows: 1 })).rejects.toMatchObject(error);
    await expect(
      cleanData(file, { yes: true, outputPath: join(dir, 'partial.csv') })
    ).rejects.toMatchObject(error);
    expect(await readdir(dir)).toEqual(['malformed.csv']);
    await expect(
      analyzePipedData(Readable.from([source.slice(0, -2)]), 'csv')
    ).rejects.toMatchObject({
      message: expect.stringContaining('unclosed'),
      why: expect.stringMatching(/<stdin>.*lines 4–5, field 2/),
    });
  }
);

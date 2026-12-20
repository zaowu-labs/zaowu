import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  analyzeData,
  analyzePipedData,
  cleanData,
  inferDataSchema,
  inspectData,
  loadDataTable,
  sampleData,
} from './index.js';

let cwd: string;
beforeEach(async () => {
  cwd = await mkdtemp(path.join(tmpdir(), 'zw-jsonl-'));
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});
async function file(name: string, text: string | Buffer) {
  const target = path.join(cwd, name);
  await writeFile(target, text);
  return target;
}

const sample = [
  '\ufeff{"10":1e+3, "1":9007199254740993, "kit":"A","n":4,"note":{"a":[ 2.50, -0, null, " } , ] " ]}}',
  ' ',
  '{"kit":"B","n":"待测","__proto__":null}',
  '{"kit":"B","n":5,"later":true}',
].join('\r\n');

it.each(['jsonl', 'NDJSON'])(
  'uses all %s headers for a short sample and tracks original lines',
  async (ext) => {
    const p = await file('log.' + ext, sample);
    const first = await sampleData(p, { rows: 1 });
    expect(first.columns).toEqual(['10', '1', 'kit', 'n', 'note', '__proto__', 'later']);
    expect(first.rows[0]).toEqual({
      '10': '1e+3',
      '1': '9007199254740993',
      kit: 'A',
      n: '4',
      note: '{"a":[2.50,-0,null," } , ] "]}',
      ['__proto__']: '',
      later: '',
    });
    expect(await loadDataTable(p)).toMatchObject({ format: 'jsonl', emptyLineCount: 1 });
    expect(await inspectData(p)).toMatchObject({ rowCount: 3, columnCount: 7 });
    expect((await inferDataSchema(p)).columns.at(-1)).toMatchObject({
      column: 'later',
      type: 'boolean',
      nullable: true,
      examples: ['true'],
    });
    const data = await analyzeData(p, { metric: 'n', trace: true });
    expect(data.numericColumns).toMatchObject([{ average: 4.5 }]);
    expect(data.trace?.items).toContainEqual({
      record: 2,
      column: 'n',
      reason: 'invalidNumber',
      location: { kind: 'lines', start: 3, end: 3 },
    });
    await expect(cleanData(p)).rejects.toMatchObject({ code: 'DATA_FORMAT_UNSUPPORTED' });
  }
);

it('keeps text split into single UTF-8 bytes and matches file analysis', async () => {
  const p = await file('a.jsonl', sample);
  const options = { metric: 'n', trace: true, groupBy: 'kit' };
  const bytes = Buffer.from(sample);
  async function* input() {
    for (let n = 0; n < bytes.length; n++) yield bytes.subarray(n, n + 1);
  }
  expect(await analyzePipedData(input(), 'jsonl', options)).toEqual({
    ...(await analyzeData(p, options)),
    filePath: '<stdin>',
    inputFormat: 'jsonl',
  });
});

it.each(['[]', 'null', '1', '{broken}', '{"x":1}{}', '{"x":1,"\\u0078":2}', '\uFEFF{"x":1}'])(
  'checks line 4 past a requested prefix for %s',
  async (invalid) => {
    const p = await file('bad.jsonl', '\n{"x":1}\n\n' + invalid);
    await expect(sampleData(p, { rows: 1 })).rejects.toMatchObject({
      code: 'DATA_READ_FAILED',
      why: expect.stringContaining('line 4'),
    });
  }
);

it.each(['\n \t\n', Buffer.from([0xff, 0x7b, 0x7d]), '\ufeff\ufeff{"n":1}'])(
  'rejects an empty or incorrectly encoded input',
  async (text) => {
    await expect(inspectData(await file('bad.jsonl', text))).rejects.toMatchObject({
      code: 'DATA_READ_FAILED',
    });
  }
);

it('enforces width across records and length after the preview', async () => {
  const p = await file(
    'wide.jsonl',
    Array.from({ length: 1025 }, (_, i) => '{"k' + i + '":0}').join('\n')
  );
  await expect(sampleData(p, { rows: 1 })).rejects.toMatchObject({ code: 'DATA_INPUT_TOO_LARGE' });
  await expect(
    sampleData(await file('long.jsonl', '{}\n'.repeat(250001)), { rows: 1 })
  ).rejects.toMatchObject({ code: 'DATA_INPUT_TOO_LARGE' });
});

it('prevents repeated JSON members from silently changing statistics', async () => {
  const p = await file('ambiguous.json', '[{"x":3},{"x":1,"\\u0078":2}]');
  for (const read of [inspectData, analyzeData, inferDataSchema, sampleData]) {
    await expect(read(p)).rejects.toMatchObject({
      code: 'DATA_READ_FAILED',
      why: expect.stringContaining('Record 2'),
    });
  }
});

it('preserves a valid long quoted token without a recursive regex', async () => {
  const note = 'a'.repeat(9_000_000) + '"\\';
  const p = await file('wide.json', JSON.stringify([{ note }]));
  expect((await sampleData(p)).rows[0].note === note).toBe(true);
});

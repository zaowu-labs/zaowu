import { Readable } from 'node:stream';
import { expect, it } from 'vitest';
import { analyzePipedData } from './index.js';
import { readTablePipe } from './pipe.js';

it('preserves a supplementary character used as an exact selection key in all pipe formats', async () => {
  for (const [format, text] of [
    ['csv', 'group,n\r\n🧪,3\nother,4'],
    ['tsv', 'group\tn\n🧪\t3\nother\t4'],
    ['json', '[{"group":"🧪","n":3},{"group":"other","n":4}]'],
    ['jsonl', '{"group":"🧪","n":3}\n{"group":"other","n":4}'],
  ] as const) {
    const read = (chunks: (string | Buffer)[]) =>
      analyzePipedData(Readable.from(chunks), format, {
        where: [{ column: 'group', value: '🧪' }],
        metric: 'n',
        trace: true,
      });
    const actual = await read(text.split(''));
    expect(actual.quality.recordCount).toBe(1);
    expect(actual.numericColumns[0].average).toBe(3);
    expect(actual).toEqual(await read([Buffer.from(text)]));
  }
});

it('rejects invalid chunks and closes the iterator without accepting a partial table', async () => {
  for (const bad of [['\ud800'], ['\ud800', 'wrong'], ['\udc00'], [new Uint16Array([65])]]) {
    const input = Readable.from(['key,value\nok,3\n', ...bad]);
    await expect(readTablePipe(input, 'csv')).rejects.toMatchObject({ code: 'DATA_READ_FAILED' });
    expect(input.destroyed).toBe(true);
  }
  const input = Readable.from(['界'.repeat(7 * 1024 * 1024)]);
  await expect(readTablePipe(input, 'csv')).rejects.toMatchObject({ code: 'DATA_INPUT_TOO_LARGE' });
});

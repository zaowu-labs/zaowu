import { expect, it } from 'vitest';
import { createInputEncoder } from './input-encoder.js';

function encode(limit: number, chunks: unknown[]) {
  const encoder = createInputEncoder(
    limit,
    () => new Error('invalid'),
    () => new Error('limit')
  );
  const bytes = chunks.map((c) => encoder.read(c));
  encoder.finish();
  return Buffer.concat(bytes);
}

it('preserves every string and UTF-8 split, including empty reads, up to the byte limit', () => {
  const text = '研发🧪📄e\u0301\u{10ffff}\ufffd';
  const bytes = Buffer.from(text);
  for (const input of [text, bytes]) {
    for (let i = 0; i <= input.length; i++) {
      const chunks = [input.slice(0, i), '', new Uint8Array(), input.slice(i)];
      expect(encode(bytes.length, chunks)).toEqual(bytes);
      expect(() => encode(bytes.length - 1, chunks)).toThrow('limit');
    }
  }
  expect(encode(bytes.length, text.split(''))).toEqual(bytes);
  expect(encode(7, ['a', Buffer.from('é'), '🧪'])).toEqual(Buffer.from('aé🧪'));
  expect(encode(0, [''])).toHaveLength(0);
});

it('rejects unmatched code units at the first decisive boundary and refuses non-byte objects', () => {
  for (const chunks of [
    ['\uD800'],
    ['\uDC00'],
    ['\uDC00\uD800'],
    ['\uD800', 'a'],
    ['\uD800', Buffer.from('b')],
    [Uint16Array.of(65)],
    [{ byteLength: 1 }],
    [null],
  ]) {
    expect(() => encode(20, chunks)).toThrow('invalid');
  }
  expect(() => encode(-1, [])).toThrow(RangeError);
  expect(() => encode(3, ['\ud83e', '\uddea'])).toThrow('limit');
  expect(() => encode(1, ['ab'])).toThrow('limit');
});

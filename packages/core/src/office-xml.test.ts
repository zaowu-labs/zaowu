import { Readable } from 'node:stream';
import { expect, it } from 'vitest';
import { readOfficePart } from './office-xml.js';

const invalid = { code: 'DOCUMENT_READ_FAILED', message: 'Invalid XML text' } as const;
const bytes = (raw: Buffer) => Readable.from(Array.from(raw, (value) => Uint8Array.of(value)));
const limit = (remaining: number) => ({ remaining, tooLarge: () => new Error('too large') });
const read = (
  data: Buffer,
  mode: 'text' | 'transcode' | 'binary' = 'text',
  budget = limit(data.length)
) => readOfficePart(bytes(data), { invalid, mode, budget });

it.each(['utf-8', 'utf-16le', 'utf-16be'])(
  'validates %s one byte at a time, even inside an emoji',
  async (encoding) => {
    const body = '<item>标识🌟�</item>';
    const xml = '<?xml version="1.0" encoding="' + encoding + '"?>' + body;
    const data = Buffer.from('\ufeff' + xml, encoding === 'utf-8' ? 'utf8' : 'utf16le');
    if (encoding === 'utf-16be') data.swap16();
    expect(await read(data)).toBe(xml);
    expect(await read(data, 'transcode')).toBe(encoding === 'utf-8' ? undefined : body);
  }
);
it('accepts byte-order-marked XML without a declaration and preserves other processing instructions', async () => {
  const xml = '<?xml-stylesheet type="text/xsl" href="view.xsl"?><body/>';
  expect(await read(Buffer.from('\ufeff' + xml, 'utf16le'), 'transcode')).toBe(xml);
  expect(
    await read(Buffer.from('\ufeff<?xml version="1.0"?><body/>', 'utf16le'), 'transcode')
  ).toBe('<body/>');
  expect(await read(Buffer.from('a'))).toBe('a');
  expect(await read(Buffer.alloc(0))).toBe('');
});
it.each([
  Buffer.from([0xff]),
  Buffer.from([0xc2, 0x20]),
  Buffer.from([0x41, 0xe5, 0xad]),
  Buffer.from([0xff, 0xfe, 0x01]),
  Buffer.from([0xfe, 0xff, 0xd8, 0]),
  Buffer.from('<a>\0</a>'),
  Buffer.from('<a>\u0001</a>'),
  Buffer.from('<a>\u000b</a>'),
  Buffer.from('<a>\u000c</a>'),
  Buffer.from('<a>\uffff</a>'),
  Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><a/>'),
  Buffer.from('<?xml version="1.0" encoding="UTF-16"?><a/>'),
  Buffer.from('\ufeff<?xml version="1.0" encoding="UTF-16BE"?><a/>', 'utf16le'),
  Buffer.from('<?xml version="1.0" encoding="UTF-8" encoding="UTF-16"?><a/>'),
  Buffer.from('<?xml version="1.0" encoding="UTF-8"'),
])('refuses invalid XML encoding %#', async (data) => {
  await expect(read(data)).rejects.toMatchObject(invalid);
});
it('charges binary attachments against the same budget without treating them as text', async () => {
  const budget = limit(5);
  await expect(read(Buffer.from([0xff, 0, 0xfe]), 'binary', budget)).resolves.toBeUndefined();
  await expect(read(Buffer.from('ok'), 'text', budget)).resolves.toBe('ok');
  await expect(read(Buffer.from('!'), 'text', budget)).rejects.toThrow('too large');
});
it('keeps the stream error when decompression fails', async () => {
  const stream = new Readable({
    read() {
      this.destroy(new Error('broken archive'));
    },
  });
  await expect(readOfficePart(stream, { invalid, mode: 'text', budget: limit(3) })).rejects.toThrow(
    'broken archive'
  );
});

it('rejects an interrupted byte stream even without an error event', async () => {
  const stream = new Readable({
    read() {
      this.push(Buffer.from('<word>'));
      this.destroy();
    },
  });
  await expect(
    readOfficePart(stream, { invalid, mode: 'text', budget: limit(10) })
  ).rejects.toMatchObject(invalid);
});
it('refuses already decoded chunks that could conceal corrupt text', async () => {
  const stream = Readable.from(['<word>�</word>']);
  await expect(
    readOfficePart(stream, { invalid, mode: 'text', budget: limit(100) })
  ).rejects.toMatchObject(invalid);
});

it('preserves legal XML whitespace and a declaration split after a long prefix', async () => {
  const body = '<a>\t\r\n🌟�</a>';
  const prefix = '<?xml version="1.0"' + ' '.repeat(5000);
  const text = prefix + 'encoding="utf8"?>' + body;
  expect(await read(Buffer.from(text))).toBe(text);
  await expect(read(Buffer.from(prefix + 'encoding="utf16"?>' + body))).rejects.toMatchObject(
    invalid
  );
});

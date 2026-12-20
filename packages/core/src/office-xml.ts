import { TextDecoder } from 'node:util';
import { ZaoWuError, type ZaoWuErrorOptions } from './errors.js';

interface PartOptions {
  budget: { remaining: number; tooLarge(): Error };
  invalid: ZaoWuErrorOptions;
  mode: 'text' | 'transcode' | 'binary';
}

// An XML processing instruction such as xml-stylesheet is not a declaration.
// Keep just the prolog until the closing delimiter, even across chunk splits.
function declaration() {
  const chunks: string[] = [];
  let prefix = '',
    question = false,
    done = false;
  return {
    push(text: string) {
      if (done || !text) return;
      if (prefix.length < 6) prefix += text.slice(0, 6 - prefix.length);
      if (prefix.length === 6 && !/^<\?xml\s/.test(prefix)) {
        chunks.length = 0;
        done = true;
        return;
      }
      const separator = text.indexOf('?>');
      const end = question && text.startsWith('>') ? 1 : separator < 0 ? undefined : separator + 2;
      chunks.push(text.slice(0, end));
      question = text.endsWith('?');
      done = end !== undefined;
    },
    validate(encoding: string, invalid: ZaoWuErrorOptions) {
      if (!/^<\?xml\s/.test(prefix)) return 0;
      const header = chunks.join('');
      if (!header.endsWith('?>')) throw new ZaoWuError(invalid);
      const encodings = /\sencoding\b/gi;
      if (encodings.test(header)) {
        if (encodings.test(header)) throw new ZaoWuError(invalid);
        const declared = /\sencoding\s*=\s*(["'])([^"']+)\1/i
          .exec(header)?.[2]
          .toLowerCase()
          .replace(/^utf(?=\d)/, 'utf-');
        if (declared !== encoding && !(declared === 'utf-16' && encoding !== 'utf-8'))
          throw new ZaoWuError(invalid);
      }
      return header.length;
    },
  };
}

function xmlReader({ invalid, mode }: PartOptions) {
  const header = declaration();
  const parts: string[] = [];
  let decoder: TextDecoder | undefined;
  let pending: Uint8Array | undefined;
  function accept(text: string) {
    // The Office parsers can otherwise pass raw XML 1.0 control characters
    // through to identifiers. Keep tabs, line breaks and supplementary text.
    if (/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(text))
      throw new ZaoWuError(invalid);
    header.push(text);
    if (mode === 'text' || decoder?.encoding !== 'utf-8') parts.push(text);
  }
  return {
    push(chunk: Uint8Array) {
      if (!decoder) {
        if (pending) chunk = Buffer.concat([pending, chunk]);
        if (chunk.length < 2) {
          pending = chunk;
          return;
        }
        const encoding =
          chunk[0] === 0xff && chunk[1] === 0xfe
            ? 'utf-16le'
            : chunk[0] === 0xfe && chunk[1] === 0xff
              ? 'utf-16be'
              : 'utf-8';
        decoder = new TextDecoder(encoding, { fatal: true });
        pending = undefined;
      }
      accept(decoder.decode(chunk, { stream: true }));
    },
    finish() {
      decoder ??= new TextDecoder('utf-8', { fatal: true });
      accept(decoder.decode(pending));
      const skip = header.validate(decoder.encoding, invalid);
      if (mode === 'transcode' && decoder.encoding === 'utf-8') return;
      const xml = parts.join('');
      return mode === 'transcode' ? xml.slice(skip) : xml;
    },
  };
}

/**
 * Consume one decompressed byte stream, decrementing the caller's shared budget.
 * Text mode returns decoded XML. Transcode mode returns a replacement body only
 * for UTF-16. Binary parts use the budget without decoding or collecting data.
 */
export function readOfficePart(
  stream: NodeJS.ReadableStream,
  options: PartOptions
): Promise<string | undefined> {
  const { budget, invalid, mode } = options;
  const reader = mode === 'binary' ? undefined : xmlReader(options);
  return new Promise((resolve, reject) => {
    let settled = false;
    const abort = (error: unknown) => {
      if (settled) return;
      settled = true;
      stream.pause();
      reject(error);
    };
    stream.once('error', abort);
    stream.once('close', () => {
      if (!settled) abort(new ZaoWuError(invalid));
    });
    stream.once('end', () => {
      if (settled) return;
      try {
        const text = reader?.finish();
        settled = true;
        resolve(text);
      } catch {
        abort(new ZaoWuError(invalid));
      }
    });
    stream.on('data', (chunk: Uint8Array) => {
      if (settled) return;
      if (!(chunk instanceof Uint8Array)) return abort(new ZaoWuError(invalid));
      if (!chunk.length) return;
      budget.remaining -= chunk.length;
      if (budget.remaining < 0) return abort(budget.tooLarge());
      try {
        reader?.push(chunk);
      } catch {
        abort(new ZaoWuError(invalid));
      }
    });
    stream.resume();
  });
}

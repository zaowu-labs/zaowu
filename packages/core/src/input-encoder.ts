import { types } from 'node:util';

/**
 * Convert one stream's chunks to bytes. Buffer.from replaces unmatched
 * UTF-16 surrogates, so keep a trailing high surrogate until the next read.
 * The domain still owns decoding, BOM, NUL and cancellation policy.
 */
export function createInputEncoder(maxBytes: number, invalid: () => Error, tooLarge: () => Error) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new RangeError('Invalid byte limit.');
  let remaining = maxBytes;
  let pending = '';
  function read(chunk: unknown): Uint8Array {
    if (typeof chunk !== 'string') {
      if (!types.isUint8Array(chunk) || (pending && chunk.byteLength)) throw invalid();
      if (chunk.byteLength > remaining) throw tooLarge();
      remaining -= chunk.byteLength;
      return chunk;
    }

    // Even ASCII takes one byte per code unit. Check before concatenating
    // a potentially large chunk and before allocating its encoded bytes.
    if (chunk.length > remaining) throw tooLarge();
    const input = pending + chunk;
    const last = input.charCodeAt(input.length - 1);
    pending = last >= 0xd800 && last <= 0xdbff ? input.slice(-1) : '';
    const text = pending ? input.slice(0, -1) : input;
    // Unicode mode consumes a valid pair as a single code point.
    if (/[\uD800-\uDFFF]/u.test(text)) throw invalid();
    const size = Buffer.byteLength(text);
    if (size > remaining) throw tooLarge();
    remaining -= size;
    return Buffer.from(text);
  }
  function finish() {
    if (pending) throw invalid();
  }
  return { read, finish };
}

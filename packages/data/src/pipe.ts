import { createInputEncoder, ZaoWuError } from '@zaowu-labs/core';
import { decodeDataBytes, dataTooLarge, MAX_DATA_BYTES } from './input-limits.js';

export type PipeFormat = Exclude<import('./contracts.js').DataTable['format'], 'xlsx'>;
export type PipeInput = AsyncIterable<Uint8Array | string, unknown, unknown>;
export interface PipedTable {
  format: PipeFormat;
  content: string;
}

const failed = (why: string) =>
  new ZaoWuError({
    code: 'DATA_READ_FAILED',
    message: 'Could not read a piped table.',
    why,
    fix: 'Pipe a nonempty CSV into zw data analyze --stdin, or select --format tsv, json or jsonl.',
  });

export async function readTablePipe(
  stream: PipeInput | undefined,
  format: PipeFormat
): Promise<PipedTable> {
  if (!stream) throw failed('No piped input is available.');
  if (!['csv', 'tsv', 'json', 'jsonl'].includes(format)) throw failed('Unsupported pipe format.');
  // Amortize tiny chunks. Decode once so multibyte characters and BOMs can
  // straddle any boundary, using the same encoding rules as file inputs.
  const encoder = createInputEncoder(
    MAX_DATA_BYTES,
    () => failed('The input stream contained an invalid chunk or incomplete Unicode character.'),
    dataTooLarge
  );
  let bytes = Buffer.alloc(8192),
    size = 0;
  try {
    for await (const value of stream) {
      const chunk = encoder.read(value);
      const next = size + chunk.byteLength;
      if (next > bytes.length) {
        const grown = Buffer.alloc(Math.min(MAX_DATA_BYTES, Math.max(next, bytes.length * 2)));
        bytes.copy(grown, 0, 0, size);
        bytes = grown;
      }
      bytes.set(chunk, size);
      size = next;
    }
    encoder.finish();
  } catch (error) {
    if (error instanceof ZaoWuError) throw error;
    throw failed('The input stream ended with an error.');
  }
  const content = decodeDataBytes(bytes.subarray(0, size), format);
  if (!content.trim()) throw failed('The input is empty.');
  return { format, content };
}

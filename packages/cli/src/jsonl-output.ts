import { ZaoWuError } from '@zaowu-labs/core';
import type { ComparisonKey, ComparisonRecord } from '@zaowu-labs/data';
import type { DocumentComparisonRecord, SearchRecord } from '@zaowu-labs/doc';
import { hasFlag } from './args.js';
import type { DomainHandlerContext } from './handler-utils.js';
import { createResult } from './output.js';
import { escapeJSONControls } from './terminal.js';
import type { CliResult } from './types.js';

type Stream =
  | [command: 'doc compare', records: Iterable<DocumentComparisonRecord>]
  | [command: 'doc search', records: Iterable<SearchRecord>]
  | [command: 'data compare', records: Iterable<ComparisonRecord<ComparisonKey>>];
const line = (record: object) =>
  escapeJSONControls(JSON.stringify(record))
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029') + '\n';

export async function jsonLines(
  { onJsonl, parsed }: Pick<DomainHandlerContext, 'onJsonl' | 'parsed'>,
  ...[command, records]: Stream
): Promise<CliResult> {
  const strict = hasFlag(parsed, '--strict');
  let capture = '',
    bytes = 0,
    chunk = '';
  async function flush() {
    if (!chunk) return;
    if (onJsonl) {
      try {
        await onJsonl(chunk);
      } catch {
        throw new ZaoWuError({
          code: 'OUTPUT_WRITE_FAILED',
          message: 'JSON Lines output was interrupted.',
          why: 'The destination stopped accepting records.',
          fix: 'Discard partial output, check the reader and available space, then rerun the command.',
        });
      }
    } else {
      bytes += Buffer.byteLength(chunk);
      if (bytes > 16 * 1024 * 1024)
        throw new ZaoWuError({
          code: 'OUTPUT_WRITE_FAILED',
          message: 'JSON Lines capture exceeded 16 MiB.',
          why: 'No streaming callback was supplied to executeCli.',
          fix: 'Provide onJsonl to consume complete lines incrementally or run the CLI directly.',
        });
      capture += chunk;
    }
    chunk = '';
  }
  for (const record of records) {
    if (record.type === 'summary') {
      // Never offer a success marker until the body has been accepted.
      await flush();
      const check = strict && 'identical' in record ? { strictPassed: record.identical } : {};
      chunk = line({ ...record, status: 'ok', ...check });
      await flush();
      return createResult(check.strictPassed === false ? 1 : 0, capture.slice(0, -1));
    }
    chunk += line(record.type === 'start' ? { schemaVersion: 1, command, ...record } : record);
    if (record.type === 'start' || chunk.length >= 32768) await flush();
  }
  throw new Error('Incomplete JSON Lines stream.');
}

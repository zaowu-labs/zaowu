import type { DomainHandlerContext } from './handler-utils.js';
import { createResult } from './output.js';
import { escapeJSONControls, escapeTerminalText } from './terminal.js';

// Hand the executable one escaped chunk at a time. Embedded callers
// receive a single string to be escaped once by the CLI result renderer.
export async function writeReportParts(
  { json, writeReport }: Pick<DomainHandlerContext, 'json' | 'writeReport'>,
  parts: Iterable<string>,
  exitCode = 0
) {
  let chunk = '';
  const escape = json ? escapeJSONControls : escapeTerminalText;
  for (const part of parts) {
    chunk += part;
    if (writeReport && chunk.length >= 32768) {
      await writeReport(escape(chunk));
      chunk = '';
    }
  }
  if (!writeReport) return createResult(exitCode, chunk);
  await writeReport(escape(chunk) + '\n');
  return createResult(exitCode);
}

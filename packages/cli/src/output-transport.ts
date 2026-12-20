import type { Writable } from 'node:stream';
import { ZaoWuError } from '@zaowu-labs/core';
import { escapeTerminalText } from './terminal.js';
import type { CliResult } from './types.js';

// Node emits an error event after a failed write callback. Acknowledge only
// the same failure here so unrelated exceptions still reach the caller.
const handled = new WeakSet<Error>();
export const isReportedWrite = (error: Error) => handled.has(error);

function destination(stream: Writable) {
  let failure: NodeJS.ErrnoException | undefined;
  let pending = Promise.resolve();
  const write = (text: string) => {
    if (!failure)
      pending = new Promise<void>((resolve) => {
        const done = (error?: Error | null) => {
          if (error) {
            handled.add(error);
            failure ??= error;
          }
          resolve();
        };
        try {
          stream.write(text, done);
        } catch (error) {
          done(error instanceof Error ? error : new Error('Output failed.'));
        }
      });
    return pending;
  };
  return {
    write,
    wait: () => pending,
    failed: () => !!failure,
    closed: () => failure?.code === 'EPIPE',
  };
}

function writeError() {
  return new ZaoWuError({
    code: 'OUTPUT_WRITE_FAILED',
    message: 'Could not finish writing the command output.',
    why: 'The destination stopped accepting output.',
    fix: 'Discard partial output, check the destination and free space, and check any confirmed file before retrying.',
  });
}

export function outputTransport(stdout: Writable & { isTTY?: boolean }, stderr: Writable) {
  const out = destination(stdout);
  const err = destination(stderr);
  let interrupted = false;
  return {
    // AI callbacks are synchronous. Observe delivery at completion without
    // cancelling a confirmed save when an early reader has gone away.
    onChunk(text: string) {
      void out.write(text);
    },
    async writeReport(text: string) {
      await out.write(text);
      if (out.failed()) {
        interrupted = true;
        throw writeError();
      }
    },
    async finish(result: CliResult, json: boolean) {
      if (result.stdout) {
        const body = result.rawStdout
          ? stdout.isTTY
            ? escapeTerminalText(result.stdout)
            : result.stdout
          : result.stdout + '\n';
        await out.write(body);
      } else await out.wait();

      if (interrupted && out.closed()) return json ? 1 : 0;
      if (result.stderr) await err.write(result.stderr + '\n');
      if (out.failed() && !out.closed()) {
        if (!result.stderr) {
          const error = writeError();
          await err.write((json ? error.formatJSON() : error.formatHuman()) + '\n');
        }
        return 1;
      }
      if ((json && out.closed()) || (err.failed() && !err.closed())) return 1;
      return result.exitCode;
    },
  };
}

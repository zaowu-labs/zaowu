import { Writable } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import { expect, it } from 'vitest';
import { isReportedWrite, outputTransport } from './output-transport.js';
import { createResult } from './output.js';

function sink(error?: NodeJS.ErrnoException) {
  let value = '';
  const stream = new Writable({
    write(chunk, _encoding, done) {
      if (!error) value += chunk.toString();
      void setImmediate().then(() => done(error));
    },
  });
  stream.on('error', (reason) => {
    expect(isReportedWrite(reason)).toBe(true);
  });
  return { stream, read: () => value };
}
function ioError(code: 'EPIPE' | 'ENOSPC'): NodeJS.ErrnoException {
  return Object.assign(new Error('private diagnostic'), { code });
}

it('waits for delivery of synchronous chunks and appends one newline to a report', async () => {
  const out = sink(),
    err = sink();
  const io = outputTransport(out.stream, err.stream);
  io.onChunk('first');
  io.onChunk(' second');
  expect(await io.finish(createResult(0), false)).toBe(0);
  expect(out.read()).toBe('first second');
  await io.writeReport(' part');
  expect(await io.finish(createResult(1, ' end'), true)).toBe(1);
  expect(out.read()).toBe('first second part end\n');
  expect(err.read()).toBe('');
});

it('escapes raw terminal text and keeps redirected bytes exact', async () => {
  for (const isTTY of [true, false]) {
    const out = sink();
    const io = outputTransport(Object.assign(out.stream, { isTTY }), sink().stream);
    expect(await io.finish({ ...createResult(0, '\x1b[2J\n'), rawStdout: true }, false)).toBe(0);
    expect(out.read()).toBe(isTTY ? '\\x1b[2J\n' : '\x1b[2J\n');
  }
});

it.each([true, false])(
  'reports a full destination without exposing the underlying message (json=%s)',
  async (json) => {
    const failure = ioError('ENOSPC');
    const err = sink(),
      io = outputTransport(sink(failure).stream, err.stream);
    expect(await io.finish(createResult(0, 'report'), json)).toBe(1);
    expect(isReportedWrite(failure)).toBe(true);
    expect(isReportedWrite(new Error())).toBe(false);
    expect(err.read()).not.toContain('private diagnostic');
    if (json) expect(JSON.parse(err.read()).error.code).toBe('OUTPUT_WRITE_FAILED');
    else expect(err.read()).toContain('free space');
  }
);

it.each([true, false])(
  'keeps early reader closure quiet, including interrupted batches (json=%s)',
  async (json) => {
    for (const batched of [true, false]) {
      const err = sink(),
        io = outputTransport(sink(ioError('EPIPE')).stream, err.stream);
      if (batched)
        await expect(io.writeReport('body')).rejects.toMatchObject({ code: 'OUTPUT_WRITE_FAILED' });
      const result = batched ? createResult(1, '', 'interrupted') : createResult(0, 'report');
      expect(await io.finish(result, json)).toBe(json ? 1 : 0);
      expect(err.read()).toBe('');
    }
  }
);

it('retains a command failure after the user closes a streamed answer', async () => {
  const err = sink(),
    io = outputTransport(sink(ioError('EPIPE')).stream, err.stream);
  io.onChunk('partial answer');
  expect(await io.finish(createResult(1, '', 'save failed'), false)).toBe(1);
  expect(err.read()).toBe('save failed\n');
});

it('preserves the primary error when stdout and stderr both fail', async () => {
  const broken = sink(new Error('broken')).stream;
  const io = outputTransport(broken, sink(new Error('full')).stream);
  io.onChunk('partial');
  expect(await io.finish(createResult(1, '', 'command failed'), false)).toBe(1);
});

it('handles synchronous throws and refuses later batches', async () => {
  const out = sink().stream;
  let calls = 0;
  out.write = () => {
    calls++;
    throw new Error('sync');
  };
  const err = sink(),
    io = outputTransport(out, err.stream);
  await expect(io.writeReport('body')).rejects.toMatchObject({ code: 'OUTPUT_WRITE_FAILED' });
  await expect(io.writeReport('summary')).rejects.toMatchObject({ code: 'OUTPUT_WRITE_FAILED' });
  expect(calls).toBe(1);
  expect(await io.finish(createResult(1, '', 'output failed'), false)).toBe(1);
  expect(err.read()).toBe('output failed\n');
});

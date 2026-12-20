import { ReadableStream } from 'node:stream/web';
import { readAIStream } from './stream';
import { describe, expect, it, vi } from 'vitest';
import { askAI } from './index';

describe('complete JSON model answers', () => {
  it.each(['openai', 'anthropic'])(
    'preserves the outer whitespace of %s text blocks',
    async (provider) => {
      const text = '  indented example\n\n';
      const payload =
        provider === 'openai'
          ? { output: [{ content: [{ type: 'output_text', text }] }] }
          : { content: [{ type: 'text', text }] };
      const answer = await askAI({
        provider,
        prompt: 'Example',
        allowNetwork: true,
        env: { OPENAI_API_KEY: 'test', ANTHROPIC_API_KEY: 'test' },
        fetcher: async () => Response.json(payload),
      });
      expect(answer.output).toBe(text);
    }
  );
  it.each([
    ['openai', { status: 'incomplete', output_text: 'partial' }],
    ['openai', { status: 'failed', output_text: 'partial' }],
    ['openai', { status: 'in_progress', output_text: 'partial' }],
    ['openai', { choices: [{ message: { content: 'partial' }, finish_reason: 'length' }] }],
    ['anthropic', { content: [{ type: 'text', text: 'partial' }], stop_reason: 'max_tokens' }],
    ['anthropic', { content: [{ type: 'text', text: 'partial' }], stop_reason: 'tool_use' }],
    ['anthropic', { content: [{ type: 'text', text: 'partial' }], stop_reason: ['end_turn'] }],
    ['ollama', { response: 'partial', done: false }],
    ['ollama', { response: 'partial', done: true, done_reason: 'length' }],
    ['ollama', { response: 'partial', error: 'private provider error' }],
  ])('rejects explicit incomplete %s JSON without retrying', async (provider, payload) => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => payload,
    }));
    await expect(
      askAI({
        prompt: 'Answer',
        provider: String(provider),
        allowNetwork: true,
        env: { OPENAI_API_KEY: 'fixture', ANTHROPIC_API_KEY: 'fixture' },
        fetcher,
      })
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_RESPONSE_INVALID' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it.each(['openai', 'anthropic', 'ollama'])(
    'accepts complete %s replies and compatible proxies without completion metadata',
    async (provider) => {
      const payload =
        provider === 'openai'
          ? { output_text: 'complete' }
          : provider === 'anthropic'
            ? { content: [{ type: 'text', text: 'complete' }] }
            : { response: 'complete' };
      const response = await askAI({
        prompt: 'Answer',
        provider,
        allowNetwork: true,
        env: { OPENAI_API_KEY: 'fixture', ANTHROPIC_API_KEY: 'fixture' },
        fetcher: async () => ({
          ok: true,
          status: 200,
          statusText: 'OK',
          json: async () => payload,
        }),
      });
      expect(response.output).toBe('complete');
    }
  );
  it('reports Ollama JSON usage', async () => {
    const response = await askAI({
      prompt: 'Answer',
      provider: 'ollama',
      allowNetwork: true,
      fetcher: async () => ({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({
          response: 'complete',
          done: true,
          prompt_eval_count: 3,
          eval_count: 2,
        }),
      }),
    });
    expect(response.usage).toEqual({ inputTokens: 3, outputTokens: 2, totalTokens: 5 });
  });
  it.each([
    { input_tokens: 1.5, output_tokens: -1, total_tokens: Number.MAX_SAFE_INTEGER + 1 },
    { input_tokens: Number.MAX_SAFE_INTEGER, output_tokens: 1 },
  ])('omits invalid token counts and unsafe derived totals', async (usage) => {
    const response = await askAI({
      prompt: 'Answer',
      provider: 'openai',
      allowNetwork: true,
      env: { OPENAI_API_KEY: 'fixture' },
      fetcher: async () => ({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({ output_text: 'complete', usage }),
      }),
    });
    expect(response.usage?.totalTokens).toBeUndefined();
    if (usage.input_tokens === 1.5) expect(response.usage).toBeNull();
  });
  it.each<['openai' | 'anthropic' | 'ollama', string]>([
    [
      'openai',
      'data: {"type":"response.output_text.delta","delta":"partial"}\n\ndata: {"type":"response.completed","response":{"status":"completed","error":{"message":"private"}}}\n\n',
    ],
    [
      'anthropic',
      'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"partial"}}\n\ndata: {"type":"message_stop"}\n\n',
    ],
    ['ollama', '{"response":"partial","done":true,"done_reason":"unknown"}\n'],
  ])('rejects contradictory or unfinished %s terminal streams', async (provider, text) => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(text));
        controller.close();
      },
    });
    await expect(
      readAIStream(
        { ok: true, status: 200, statusText: 'OK', body, json: async () => null },
        provider,
        () => {}
      )
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_RESPONSE_INVALID' });
  });
});

describe('stream line limits', () => {
  const limit = 1024 * 1024;
  const recordWithLength = (length: number) => {
    const record = { response: 'complete', done: true, padding: '' };
    return JSON.stringify({
      ...record,
      padding: 'x'.repeat(length - JSON.stringify(record).length),
    });
  };
  const responseWithChunks = (chunks: string[]) => ({
    ok: true,
    status: 200,
    statusText: 'OK',
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    }),
    json: async () => null,
  });

  it('rejects an oversized Ollama line before emitting any text even with its newline in the same chunk', async () => {
    const onChunk = vi.fn();
    await expect(
      readAIStream(responseWithChunks([`${recordWithLength(limit + 1)}\n`]), 'ollama', onChunk)
    ).rejects.toMatchObject({
      code: 'AI_PROVIDER_RESPONSE_INVALID',
      why: expect.stringContaining('one MiB'),
    });
    expect(onChunk).not.toHaveBeenCalled();
  });

  it('allows a line at the limit when its CRLF delimiter is split across chunks', async () => {
    const response = responseWithChunks([`${recordWithLength(limit)}\r`, '\n']);
    await expect(readAIStream(response, 'ollama', vi.fn())).resolves.toMatchObject({
      output: 'complete',
    });
  });

  it('finishes a CR-delimited SSE response immediately on the last blank line', async () => {
    const body = new ReadableStream<Uint8Array>(
      {
        start(controller) {
          controller.enqueue(
            Buffer.from(
              'data: {"type":"response.output_text.delta","delta":"ok"}\r\r' +
                'data: {"type":"response.completed","response":{"status":"completed"}}\r\r'
            )
          );
        },
        pull(controller) {
          controller.error(new Error('Request read past a complete terminal event'));
        },
      },
      { highWaterMark: 0 }
    );
    await expect(
      readAIStream(
        { ok: true, status: 200, statusText: 'OK', body, json: async () => null },
        'openai',
        vi.fn()
      )
    ).resolves.toMatchObject({ output: 'ok' });
  });

  it('keeps multiline SSE events together when CRLF is split between chunks', async () => {
    const response = responseWithChunks([
      'event: response.output_text.delta\r',
      '\ndata: {"type":"response.output_text.delta",\r',
      '\ndata: "delta":"ok"}\r',
      '\n\r',
      '\n',
      'data: {"type":"response.completed","response":{"status":"completed"}}\n\n',
    ]);
    const onChunk = vi.fn();
    await expect(readAIStream(response, 'openai', onChunk)).resolves.toMatchObject({
      output: 'ok',
    });
    expect(onChunk.mock.calls).toEqual([['ok']]);
  });
});

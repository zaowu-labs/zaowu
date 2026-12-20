import { readAIFixture } from '../test/read-fixture.js';
import { describe, expect, it } from 'vitest';
import { askAI, classifyAIProviderHttpFailure, parseRetryAfterHeaderMs } from './index';

describe('AI provider registry', () => {
  it('maps OpenAI HTTP errors to actionable errors', async () => {
    await expect(
      askAI({
        provider: 'openai',
        prompt: 'Explain ZaoWu',
        allowNetwork: true,
        env: {
          OPENAI_API_KEY: 'test-key',
        },
        fetcher: async () => ({
          ok: false,
          status: 401,
          statusText: 'Unauthorized',
          async json() {
            return {};
          },
        }),
      })
    ).rejects.toThrow('AI provider request failed.');
  });

  it('keeps provider HTTP errors free of secret values', async () => {
    const error = await askAI({
      provider: 'openai',
      prompt: 'Explain ZaoWu',
      allowNetwork: true,
      env: {
        OPENAI_API_KEY: 'secret-test-key',
      },
      fetcher: async () => ({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        async json() {
          return {
            error: {
              message: 'bad key secret-test-key',
            },
          };
        },
      }),
    }).catch((caught: unknown) => caught);

    const rendered = [
      error instanceof Error ? error.message : '',
      typeof error === 'object' && error && 'why' in error ? String(error.why) : '',
      typeof error === 'object' && error && 'fix' in error ? String(error.fix) : '',
    ].join('\n');

    expect(rendered).toContain('AI provider request failed');
    expect(rendered).not.toContain('secret-test-key');
    expect(rendered).not.toContain('bad key');
  });

  it('includes provider retry-after hints in request failure fixes', async () => {
    const error = await askAI({
      provider: 'openai',
      prompt: 'Explain ZaoWu',
      allowNetwork: true,
      env: {
        OPENAI_API_KEY: 'test-key',
      },
      fetcher: async () => ({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        headers: {
          get(name: string) {
            return name.toLowerCase() === 'retry-after' ? '2' : null;
          },
        },
        async json() {
          return {};
        },
      }),
    }).catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      message: 'AI provider request failed.',
      fix: 'Retry later or reduce request frequency/input size. Wait at least 2000ms before retrying.',
    });
  });

  it('keeps the provider HTTP failure classification matrix stable', () => {
    const matrix = [
      { status: 401, statusText: 'Unauthorized' },
      { status: 408, statusText: 'Request Timeout', retryAfterMs: 3000 },
      { status: 429, statusText: 'Too Many Requests', retryAfterMs: 120000 },
      { status: 500, statusText: 'Server Error' },
      { status: 400, statusText: 'Bad Request' },
    ].map(({ status, statusText, retryAfterMs }) =>
      classifyAIProviderHttpFailure('OpenAI', status, statusText, retryAfterMs)
    );

    expect(matrix).toEqual([
      {
        kind: 'auth',
        retryable: false,
        safeSummary: 'OpenAI returned HTTP 401 Unauthorized.',
        why: 'OpenAI returned HTTP 401 Unauthorized. Credentials or model access are not accepted.',
        fix: 'Check the provider API key, model access, and environment variables before retrying.',
      },
      {
        kind: 'timeout',
        retryable: true,
        safeSummary: 'OpenAI returned HTTP 408 Request Timeout.',
        retryAfterMs: 3000,
        why: 'OpenAI returned HTTP 408 Request Timeout. The provider timed out before completing the request.',
        fix: 'Retry later, reduce input size, or increase the timeout if the request is expected to take longer. Wait at least 3000ms before retrying.',
      },
      {
        kind: 'rate-limit',
        retryable: true,
        safeSummary: 'OpenAI returned HTTP 429 Too Many Requests.',
        retryAfterMs: 120000,
        why: 'OpenAI returned HTTP 429 Too Many Requests. The request was rate-limited.',
        fix: 'Retry later or reduce request frequency/input size. Wait at least 120000ms before retrying.',
      },
      {
        kind: 'server',
        retryable: true,
        safeSummary: 'OpenAI returned HTTP 500 Server Error.',
        why: 'OpenAI returned HTTP 500 Server Error. The provider did not complete the request.',
        fix: 'Check provider status and retry later.',
      },
      {
        kind: 'bad-request',
        retryable: false,
        safeSummary: 'OpenAI returned HTTP 400 Bad Request.',
        why: 'OpenAI returned HTTP 400 Bad Request. The request was rejected.',
        fix: 'Check the model, input size, and provider request settings before retrying.',
      },
    ]);
  });

  it('parses Retry-After values and keeps provider summaries safe', () => {
    expect(parseRetryAfterHeaderMs('2.5')).toBe(2500);
    expect(parseRetryAfterHeaderMs('invalid')).toBeUndefined();
    expect(
      classifyAIProviderHttpFailure('OpenAI', 500, `Server Error\n${'x'.repeat(120)}`).safeSummary
    ).toBe(`OpenAI returned HTTP 500 Server Error ${'x'.repeat(67)}...`);
  });

  it('maps OpenAI transport failures to actionable errors', async () => {
    await expect(
      askAI({
        provider: 'openai',
        prompt: 'Explain ZaoWu',
        allowNetwork: true,
        env: {
          OPENAI_API_KEY: 'test-key',
        },
        fetcher: async () => {
          throw new Error('network unavailable');
        },
      })
    ).rejects.toThrow('AI provider request failed.');
  });

  it('rejects OpenAI responses without text output', async () => {
    await expect(
      askAI({
        provider: 'openai',
        prompt: 'Explain ZaoWu',
        allowNetwork: true,
        env: {
          OPENAI_API_KEY: 'test-key',
        },
        fetcher: async () => ({
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            return await readAIFixture('openai-no-text-output');
          },
        }),
      })
    ).rejects.toThrow('AI provider response is invalid.');
  });

  it('rejects non-object OpenAI responses', async () => {
    await expect(
      askAI({
        provider: 'openai',
        prompt: 'Explain ZaoWu',
        allowNetwork: true,
        env: {
          OPENAI_API_KEY: 'test-key',
        },
        fetcher: async () => ({
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            return 'not an object';
          },
        }),
      })
    ).rejects.toThrow('AI provider response is invalid.');
  });

  it('maps invalid OpenAI JSON bodies to stable provider response errors', async () => {
    const error = await askAI({
      provider: 'openai',
      prompt: 'Explain ZaoWu',
      allowNetwork: true,
      env: {
        OPENAI_API_KEY: 'test-key',
      },
      fetcher: async () => ({
        ok: true,
        status: 200,
        statusText: 'OK',
        async json() {
          throw new SyntaxError('Unexpected token');
        },
      }),
    }).catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      code: 'AI_PROVIDER_RESPONSE_INVALID',
      message: 'AI provider response is invalid.',
      why: 'OpenAI returned a successful HTTP response, but the response body was not valid JSON.',
    });
  });

  it('retries on rate limits (429) or server errors (500) and eventually succeeds or fails', async () => {
    let callsCount = 0;
    const result = await askAI({
      provider: 'openai',
      prompt: 'Explain ZaoWu',
      allowNetwork: true,
      env: {
        OPENAI_API_KEY: 'test-key',
      },
      fetcher: async (_url, _init) => {
        callsCount++;
        if (callsCount < 3) {
          return {
            ok: false,
            status: 429,
            statusText: 'Too Many Requests',
            headers: {
              get(name: string) {
                if (name === 'retry-after') return '0.01'; // wait 10ms
                return null;
              },
            },
            async json() {
              return {};
            },
          };
        }
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            return {
              choices: [{ message: { content: 'Success after retry' } }],
            };
          },
        };
      },
    });

    expect(callsCount).toBe(3);
    expect(result.output).toBe('Success after retry');
  });
});

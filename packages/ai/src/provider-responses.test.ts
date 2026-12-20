import { readAIFixture } from '../test/read-fixture.js';
import { describe, expect, it } from 'vitest';
import { askAI, previewAIRequest } from './index';

describe('AI provider registry', () => {
  it('asks Ollama through the generate API', async () => {
    const calls: Array<{
      url: string;
      init: {
        method: string;
        headers: Record<string, string>;
        body: string;
      };
    }> = [];

    await expect(
      askAI({
        provider: 'ollama',
        prompt: 'Explain ZaoWu',
        model: 'test-model',
        allowNetwork: true,
        fetcher: async (url, init) => {
          calls.push({ url, init });

          return {
            ok: true,
            status: 200,
            statusText: 'OK',
            async json() {
              return await readAIFixture('ollama-generate');
            },
          };
        },
      })
    ).resolves.toMatchObject({
      schemaVersion: 1,
      provider: {
        id: 'ollama',
        network: true,
        configured: true,
      },
      model: 'test-model',
      endpoint: 'http://localhost:11434/api/generate',
      output: 'Ollama response text',
      usage: null,
    });

    expect(calls).toEqual([
      {
        url: 'http://localhost:11434/api/generate',
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          signal: expect.any(AbortSignal),
          redirect: 'error',
          body: JSON.stringify({
            model: 'test-model',
            prompt: 'Explain ZaoWu',
            stream: false,
          }),
        },
      },
    ]);
  });

  it('asks OpenAI through the Responses API with an environment key', async () => {
    const calls: Array<{
      url: string;
      init: {
        method: string;
        headers: Record<string, string>;
        body: string;
      };
    }> = [];

    await expect(
      askAI({
        provider: 'openai',
        prompt: 'Explain ZaoWu',
        model: 'test-model',
        allowNetwork: true,
        env: {
          OPENAI_API_KEY: 'test-key',
        },
        fetcher: async (url, init) => {
          calls.push({ url, init });

          return {
            ok: true,
            status: 200,
            statusText: 'OK',
            async json() {
              return {
                output_text: 'ZaoWu is a toolkit.',
                usage: {
                  input_tokens: 7,
                  output_tokens: 5,
                  total_tokens: 12,
                },
              };
            },
          };
        },
      })
    ).resolves.toMatchObject({
      schemaVersion: 1,
      provider: {
        id: 'openai',
        network: true,
        configured: true,
      },
      model: 'test-model',
      endpoint: 'https://api.openai.com/v1/responses',
      output: 'ZaoWu is a toolkit.',
      usage: {
        inputTokens: 7,
        outputTokens: 5,
        totalTokens: 12,
      },
    });

    expect(calls).toEqual([
      {
        url: 'https://api.openai.com/v1/responses',
        init: {
          method: 'POST',
          headers: {
            Authorization: 'Bearer test-key',
            'Content-Type': 'application/json',
          },
          signal: expect.any(AbortSignal),
          redirect: 'error',
          body: JSON.stringify({
            model: 'test-model',
            input: 'Explain ZaoWu',
          }),
        },
      },
    ]);
  });

  it('uses the same trimmed model resolution for preview and confirmed OpenAI requests', async () => {
    let requestBody: unknown;

    const preview = await previewAIRequest({
      provider: 'openai',
      prompt: 'Explain ZaoWu',
      model: '  custom-model  ',
      env: {
        OPENAI_API_KEY: 'test-key',
        OPENAI_MODEL: '  env-model  ',
      },
    });

    const response = await askAI({
      provider: 'openai',
      prompt: 'Explain ZaoWu',
      model: '  custom-model  ',
      allowNetwork: true,
      env: {
        OPENAI_API_KEY: 'test-key',
        OPENAI_MODEL: '  env-model  ',
      },
      fetcher: async (_url, init) => {
        requestBody = JSON.parse(init.body);

        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            return await readAIFixture('openai-output-text');
          },
        };
      },
    });

    expect(preview.model).toBe('custom-model');
    expect(response.model).toBe('custom-model');
    expect(requestBody).toMatchObject({
      model: 'custom-model',
    });
  });

  it('uses trimmed OPENAI_MODEL when no request model is provided', async () => {
    let requestBody: unknown;

    const preview = await previewAIRequest({
      provider: 'openai',
      prompt: 'Explain ZaoWu',
      env: {
        OPENAI_API_KEY: 'test-key',
        OPENAI_MODEL: '  env-model  ',
      },
    });

    const response = await askAI({
      provider: 'openai',
      prompt: 'Explain ZaoWu',
      allowNetwork: true,
      env: {
        OPENAI_API_KEY: 'test-key',
        OPENAI_MODEL: '  env-model  ',
      },
      fetcher: async (_url, init) => {
        requestBody = JSON.parse(init.body);

        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            return await readAIFixture('openai-output-text');
          },
        };
      },
    });

    expect(preview.model).toBe('env-model');
    expect(response.model).toBe('env-model');
    expect(requestBody).toMatchObject({
      model: 'env-model',
    });
  });

  it('extracts nested OpenAI text output', async () => {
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
            return await readAIFixture('openai-nested-output');
          },
        }),
      })
    ).resolves.toMatchObject({
      output: 'Nested output works.',
    });
  });

  it('asks Anthropic through the Messages API', async () => {
    const calls: Array<{
      url: string;
      init: {
        method: string;
        headers: Record<string, string>;
        body: string;
      };
    }> = [];

    await expect(
      askAI({
        provider: 'anthropic',
        prompt: 'Explain ZaoWu',
        model: 'claude-test',
        allowNetwork: true,
        env: {
          ANTHROPIC_API_KEY: 'anthropic-test-key',
        },
        fetcher: async (url, init) => {
          calls.push({ url, init });

          return {
            ok: true,
            status: 200,
            statusText: 'OK',
            async json() {
              return await readAIFixture('anthropic-message');
            },
          };
        },
      })
    ).resolves.toMatchObject({
      schemaVersion: 1,
      provider: {
        id: 'anthropic',
        network: true,
        configured: true,
      },
      model: 'claude-test',
      endpoint: 'https://api.anthropic.com/v1/messages',
      output: 'Anthropic response text',
      usage: {
        inputTokens: 12,
        outputTokens: 4,
        totalTokens: 16,
      },
    });

    expect(calls).toEqual([
      {
        url: 'https://api.anthropic.com/v1/messages',
        init: {
          method: 'POST',
          headers: {
            'x-api-key': 'anthropic-test-key',
            'anthropic-version': '2023-06-01',
            'Content-Type': 'application/json',
          },
          signal: expect.any(AbortSignal),
          redirect: 'error',
          body: JSON.stringify({
            model: 'claude-test',
            messages: [{ role: 'user', content: 'Explain ZaoWu' }],
            max_tokens: 4096,
            stream: false,
          }),
        },
      },
    ]);
  });

  it('keeps Ollama on the non-streaming foundation path', async () => {
    const chunks: string[] = [];
    const onChunk = (chunk: string) => {
      chunks.push(chunk);
    };

    const result = await askAI({
      provider: 'ollama',
      prompt: 'Explain ZaoWu',
      allowNetwork: true,
      onChunk,
      fetcher: async (_url, _init) => {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            return {
              response: 'Ollama streamed text',
            };
          },
        };
      },
    });

    expect(result.output).toBe('Ollama streamed text');
    expect(chunks).toEqual([]);
  });

  it('keeps OpenAI on the non-streaming foundation path', async () => {
    const chunks: string[] = [];
    const onChunk = (chunk: string) => {
      chunks.push(chunk);
    };

    const result = await askAI({
      provider: 'openai',
      prompt: 'Explain ZaoWu',
      allowNetwork: true,
      onChunk,
      env: {
        OPENAI_API_KEY: 'test-key',
      },
      fetcher: async (_url, _init) => {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            return {
              choices: [
                {
                  message: {
                    content: 'OpenAI streamed text',
                  },
                },
              ],
            };
          },
        };
      },
    });

    expect(result.output).toBe('OpenAI streamed text');
    expect(chunks).toEqual([]);
  });

  it('rejects empty OpenAI choice text as invalid provider output', async () => {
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
            return {
              choices: [
                {
                  message: {
                    content: '   ',
                  },
                },
              ],
            };
          },
        }),
      })
    ).rejects.toMatchObject({
      code: 'AI_PROVIDER_RESPONSE_INVALID',
    });
  });

  it('joins multiple Anthropic text blocks with newlines', async () => {
    await expect(
      askAI({
        provider: 'anthropic',
        prompt: 'Explain ZaoWu',
        allowNetwork: true,
        env: {
          ANTHROPIC_API_KEY: 'test-key',
        },
        fetcher: async () => ({
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            return {
              content: [
                { type: 'text', text: 'First block.' },
                { type: 'thinking', thinking: 'not returned' },
                { type: 'text', text: 'Second block.' },
              ],
            };
          },
        }),
      })
    ).resolves.toMatchObject({
      output: 'First block.\nSecond block.',
    });
  });

  it('rejects Anthropic responses without text output', async () => {
    await expect(
      askAI({
        provider: 'anthropic',
        prompt: 'Explain ZaoWu',
        allowNetwork: true,
        env: {
          ANTHROPIC_API_KEY: 'test-key',
        },
        fetcher: async () => ({
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            return {
              ...((await readAIFixture('anthropic-no-text-output')) as object),
              stop_reason: 'end_turn',
            };
          },
        }),
      })
    ).rejects.toMatchObject({
      code: 'AI_PROVIDER_RESPONSE_INVALID',
      why: 'The response from Anthropic did not contain generated text.',
    });
  });
});

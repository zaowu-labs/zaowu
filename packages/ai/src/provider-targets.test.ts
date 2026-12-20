import { describe, expect, it } from 'vitest';
import { askAI, previewAIRequest, resolveAIProviderNetworkTarget } from './index';

describe('AI provider registry', () => {
  it('supports custom OPENAI_BASE_URL endpoint', async () => {
    let requestedUrl = '';
    await askAI({
      provider: 'openai',
      prompt: 'Explain ZaoWu',
      allowNetwork: true,
      env: {
        OPENAI_API_KEY: 'test-key',
        OPENAI_BASE_URL: 'https://my-custom-proxy.internal',
      },
      fetcher: async (url, _init) => {
        requestedUrl = url;
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            return {
              choices: [{ message: { content: 'Custom OpenAI Response' } }],
            };
          },
        };
      },
    });
    expect(requestedUrl).toBe('https://my-custom-proxy.internal/v1/responses');
  });

  it.each([
    ['openai', 'OPENAI_BASE_URL', '/team/v1/', '/team/v1/responses'],
    ['anthropic', 'ANTHROPIC_BASE_URL', '/v1', '/v1/messages'],
    ['ollama', 'OLLAMA_HOST', '/local/api/', '/local/api/generate'],
    ['openai', 'OPENAI_BASE_URL', '/team-v1/', '/team-v1/v1/responses'],
  ])(
    'preserves the API prefix on %s base URLs ending in %s %s',
    async (provider, key, base, endpoint) => {
      const origin = 'https://example.test';
      const request = {
        provider,
        prompt: 'Answer',
        allowNetwork: true,
        env: { [key]: origin + base, OPENAI_API_KEY: 'test', ANTHROPIC_API_KEY: 'test' },
      };
      expect((await previewAIRequest(request)).endpoint).toBe(origin + endpoint);
      const result = await askAI({
        ...request,
        fetcher: async (url) => {
          expect(url).toBe(origin + endpoint);
          return Response.json({
            response: 'ok',
            output_text: 'ok',
            content: [{ type: 'text', text: 'ok' }],
          });
        },
      });
      expect(result.endpoint).toBe(origin + endpoint);
    }
  );

  it('rejects provider base URLs with query strings or fragments', () => {
    for (const [provider, env] of [
      ['openai', { OPENAI_BASE_URL: 'https://my-custom-proxy.internal?tenant=demo' }],
      ['ollama', { OLLAMA_HOST: 'http://localhost:11434?tenant=demo' }],
      ['anthropic', { ANTHROPIC_BASE_URL: 'https://my-anthropic-proxy.internal#messages' }],
      ['openai', { OPENAI_BASE_URL: 'https://my-custom-proxy.internal/v1?' }],
      ['anthropic', { ANTHROPIC_BASE_URL: 'https://my-anthropic-proxy.internal#' }],
    ] as const) {
      let thrown: unknown;

      try {
        resolveAIProviderNetworkTarget(provider, env);
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toMatchObject({
        code: 'AI_PROVIDER_REQUEST_FAILED',
        why: expect.stringContaining(
          'must use http or https and must not contain credentials, a query string, or a fragment'
        ),
      });
    }
  });

  it('supports custom ANTHROPIC_BASE_URL endpoint', async () => {
    let requestedUrl = '';
    await askAI({
      provider: 'anthropic',
      prompt: 'Explain ZaoWu',
      allowNetwork: true,
      env: {
        ANTHROPIC_API_KEY: 'test-key',
        ANTHROPIC_BASE_URL: 'https://my-anthropic-proxy.internal/',
      },
      fetcher: async (url, _init) => {
        requestedUrl = url;
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          async json() {
            return {
              content: [{ type: 'text', text: 'Custom Anthropic Response' }],
            };
          },
        };
      },
    });
    expect(requestedUrl).toBe('https://my-anthropic-proxy.internal/v1/messages');
  });
});

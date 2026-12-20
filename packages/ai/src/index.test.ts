import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AI_DOMAIN,
  askAI,
  getAIProvider,
  listAIProviders,
  previewAIRequest,
  resolveAIProviderNetworkTarget,
  resolveAIModel,
  validateAIProviderConfig,
} from './index';

describe('AI provider registry', () => {
  it('marks every HTTP-backed provider as networked', () => {
    expect(listAIProviders({})).toEqual([
      {
        id: 'echo',
        name: 'Local Echo',
        network: false,
        configured: true,
        requiredEnv: [],
      },
      {
        id: 'openai',
        name: 'OpenAI',
        network: true,
        configured: false,
        requiredEnv: ['OPENAI_API_KEY'],
        defaultModel: 'gpt-4.1-mini',
      },
      {
        id: 'ollama',
        name: 'Ollama (Local)',
        network: true,
        configured: true,
        requiredEnv: [],
        defaultModel: 'llama3',
      },
      {
        id: 'anthropic',
        name: 'Anthropic',
        network: true,
        configured: false,
        requiredEnv: ['ANTHROPIC_API_KEY'],
        defaultModel: 'claude-sonnet-4-6',
      },
    ]);
  });

  it('defines the AI domain boundary', () => {
    expect(AI_DOMAIN.name).toBe('ai');
    expect(AI_DOMAIN.commands.map((command) => command.name)).toEqual(['ask', 'providers']);
  });

  it('answers through the local echo provider without network access', async () => {
    await expect(askAI({ prompt: 'Explain ZaoWu' })).resolves.toMatchObject({
      schemaVersion: 1,
      provider: {
        id: 'echo',
      },
      model: 'echo-local',
      endpoint: null,
      input: {
        source: 'prompt',
        promptCharacters: 13,
      },
      output: expect.stringContaining('Explain ZaoWu'),
      usage: null,
    });
  });

  it('can include a readable file as AI input', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-ai-'));
    const filePath = path.join(root, 'note.md');

    await writeFile(filePath, '# ZaoWu\n\nLocal file input.\n', 'utf8');

    try {
      await expect(askAI({ prompt: 'Summarize', filePath })).resolves.toMatchObject({
        input: {
          source: 'prompt+file',
          filePath,
        },
        output: expect.stringContaining('Local file input.'),
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('reports provider configuration status', () => {
    expect(validateAIProviderConfig('openai', {})).toEqual({
      status: 'warning',
      provider: {
        id: 'openai',
        name: 'OpenAI',
        network: true,
        configured: false,
        requiredEnv: ['OPENAI_API_KEY'],
        defaultModel: 'gpt-4.1-mini',
      },
      warnings: ['Missing environment variable(s): OPENAI_API_KEY.'],
    });

    expect(validateAIProviderConfig('openai', { OPENAI_API_KEY: 'set' })).toMatchObject({
      status: 'ok',
      provider: {
        configured: true,
      },
      warnings: [],
    });
  });

  it('resolves AI models consistently for preview and provider requests', () => {
    const openai = listAIProviders({ OPENAI_API_KEY: 'test-key' }).find(
      (provider) => provider.id === 'openai'
    );
    const echo = listAIProviders({}).find((provider) => provider.id === 'echo');

    expect(openai).toBeDefined();
    expect(echo).toBeDefined();
    expect(resolveAIModel(openai!, { model: '  request-model  ' })).toBe('request-model');
    expect(resolveAIModel(openai!, { env: { OPENAI_MODEL: '  env-model  ' } })).toBe('env-model');
    expect(resolveAIModel(openai!, { env: {} })).toBe('gpt-4.1-mini');
    expect(resolveAIModel(echo!, { env: {} })).toBe('echo-local');
  });

  it('previews network AI input without sending a request', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-ai-'));
    const filePath = path.join(root, 'note.md');

    await writeFile(filePath, 'Local file input.\n', 'utf8');

    try {
      await expect(
        previewAIRequest({
          provider: 'openai',
          prompt: 'Summarize',
          filePath,
          env: {
            OPENAI_API_KEY: 'test-key',
          },
        })
      ).resolves.toMatchObject({
        schemaVersion: 1,
        status: 'preview',
        provider: {
          id: 'openai',
          configured: true,
        },
        model: 'gpt-4.1-mini',
        endpoint: 'https://api.openai.com/v1/responses',
        input: {
          source: 'prompt+file',
          promptCharacters: 9,
          filePath,
          fileCharacters: 18,
          maxInputCharacters: 200000,
        },
        validation: {
          status: 'ok',
        },
        usage: null,
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects oversized input during AI preview', async () => {
    await expect(
      previewAIRequest({
        provider: 'openai',
        prompt: 'Explain ZaoWu',
        maxInputCharacters: 5,
        env: {
          OPENAI_API_KEY: 'test-key',
        },
      })
    ).rejects.toThrow('AI input is too large.');
  });

  it('rejects empty file-only AI input before provider execution', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-ai-'));
    const filePath = path.join(root, 'empty.md');

    await writeFile(filePath, '', 'utf8');

    try {
      await expect(askAI({ prompt: '', filePath })).rejects.toThrow('AI prompt is required.');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects OpenAI requests without an environment key', async () => {
    await expect(
      askAI({
        provider: 'openai',
        prompt: 'Explain ZaoWu',
        allowNetwork: true,
        env: {},
      })
    ).rejects.toThrow('AI provider configuration is missing.');
  });

  it('requires explicit confirmation for network AI providers', async () => {
    await expect(
      askAI({
        provider: 'openai',
        prompt: 'Explain ZaoWu',
        env: {
          OPENAI_API_KEY: 'test-key',
        },
      })
    ).rejects.toThrow('Network AI request requires confirmation.');
  });

  it('requires explicit confirmation before contacting Ollama', async () => {
    await expect(
      askAI({
        provider: 'ollama',
        prompt: 'Explain ZaoWu',
        fetcher: async () => {
          throw new Error('fetcher should not be called');
        },
      })
    ).rejects.toThrow('Network AI request requires confirmation.');
  });

  it('rejects overly large OpenAI inputs before sending a request', async () => {
    await expect(
      askAI({
        provider: 'openai',
        prompt: 'Explain ZaoWu',
        allowNetwork: true,
        maxInputCharacters: 5,
        env: {
          OPENAI_API_KEY: 'test-key',
        },
        fetcher: async () => {
          throw new Error('fetcher should not be called');
        },
      })
    ).rejects.toThrow('AI input is too large.');
  });

  it('rejects unknown providers', () => {
    expect(() => getAIProvider('missing')).toThrow('AI provider not found: missing.');
  });

  it('returns undefined for unknown provider ids, including prototype-chain keys', () => {
    for (const providerId of [
      'unknown',
      'toString',
      'constructor',
      '__proto__',
      'hasOwnProperty',
    ]) {
      expect(resolveAIProviderNetworkTarget(providerId, {})).toBeUndefined();
    }
  });
});

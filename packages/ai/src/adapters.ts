import { ZaoWuError } from '@zaowu-labs/core';
import type { AIProviderDescriptor } from './contracts.js';
const OPENAI_PROVIDER_DESCRIPTOR: Omit<AIProviderDescriptor, 'configured'> = {
  id: 'openai',
  name: 'OpenAI',
  network: true,
  requiredEnv: ['OPENAI_API_KEY'],
  defaultModel: 'gpt-4.1-mini',
};

const extractOpenAIOutputText = (payload: unknown): string => {
  if (!payload || typeof payload !== 'object') {
    throw new ZaoWuError({
      code: 'AI_PROVIDER_RESPONSE_INVALID',
      message: 'AI provider response is invalid.',
      why: 'The provider returned a non-object JSON response.',
      fix: 'Check the provider response or update the OpenAI adapter parser.',
    });
  }

  const response = payload as {
    choices?: Array<{
      message?: {
        content?: string;
      };
    }>;
    output_text?: unknown;
    output?: Array<{
      content?: Array<{
        type?: string;
        text?: unknown;
      }>;
    }>;
  };

  const choiceText = Array.isArray(response.choices)
    ? response.choices[0]?.message?.content
    : undefined;
  if (typeof choiceText === 'string' && choiceText.trim()) {
    return choiceText;
  }

  if (typeof response.output_text === 'string' && response.output_text.trim()) {
    return response.output_text;
  }

  const text = (Array.isArray(response.output) ? response.output : [])
    .flatMap((item) => (item && Array.isArray(item.content) ? item.content : []))
    .map((content) =>
      content && content.type === 'output_text' && typeof content.text === 'string'
        ? content.text
        : ''
    )
    .filter(Boolean)
    .join('\n');

  if (text.trim()) {
    return text;
  }

  throw new ZaoWuError({
    code: 'AI_PROVIDER_RESPONSE_INVALID',
    message: 'AI provider response is invalid.',
    why: 'The provider response did not contain text output.',
    fix: 'Check the provider response or update the OpenAI adapter parser.',
  });
};

const extractAnthropicOutputText = (payload: unknown): string => {
  if (!payload || typeof payload !== 'object') {
    throw new ZaoWuError({
      code: 'AI_PROVIDER_RESPONSE_INVALID',
      message: 'AI provider response is invalid.',
      why: 'Anthropic returned a non-object JSON response.',
      fix: 'Check the Anthropic response or update the provider adapter parser.',
    });
  }

  const response = payload as {
    content?: Array<{
      type?: unknown;
      text?: unknown;
    }>;
  };
  const output = (Array.isArray(response.content) ? response.content : [])
    .map((content) =>
      content && content.type === 'text' && typeof content.text === 'string' ? content.text : ''
    )
    .filter(Boolean)
    .join('\n');

  if (output.trim()) {
    return output;
  }

  throw new ZaoWuError({
    code: 'AI_PROVIDER_RESPONSE_INVALID',
    message: 'AI provider response is invalid.',
    why: 'The response from Anthropic did not contain generated text.',
    fix: 'Check the Anthropic model response and adapter parser.',
  });
};

export interface NetworkProviderConfig {
  protocol: 'openai' | 'ollama' | 'anthropic';
  baseUrlEnv: string;
  defaultBaseUrl: string;
  pathSuffix: string;
  modelEnv?: string;
  descriptor: Omit<AIProviderDescriptor, 'configured'>;
  /** `why` text for the network-confirmation guard. */
  networkWhy: string;
  buildHeaders: (apiKey: string | undefined) => Record<string, string>;
  buildBody: (model: string, combinedPrompt: string, stream: boolean) => unknown;
  /** Full error for a successful HTTP response whose body is not valid JSON. */
  invalidJson: { why: string; fix: string };
  /** Extract the generated text; throws AI_PROVIDER_RESPONSE_INVALID itself. */
  extractOutput: (payload: unknown) => string;
}

const OPENAI_PROVIDER: NetworkProviderConfig = {
  protocol: 'openai',
  defaultBaseUrl: 'https://api.openai.com',
  baseUrlEnv: 'OPENAI_BASE_URL',
  pathSuffix: '/v1/responses',
  modelEnv: 'OPENAI_MODEL',
  descriptor: OPENAI_PROVIDER_DESCRIPTOR,
  networkWhy: 'The OpenAI provider sends prompt input to a network service.',
  buildHeaders: (apiKey) => ({
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  }),
  buildBody: (model, combinedPrompt, stream) => ({
    model,
    input: combinedPrompt,
    ...(stream ? { stream: true } : {}),
  }),
  invalidJson: {
    why: 'OpenAI returned a successful HTTP response, but the response body was not valid JSON.',
    fix: 'Retry the request. If it repeats, check provider status or update the OpenAI adapter parser.',
  },
  extractOutput: extractOpenAIOutputText,
};

const OLLAMA_PROVIDER_DESCRIPTOR: Omit<AIProviderDescriptor, 'configured'> = {
  id: 'ollama',
  name: 'Ollama (Local)',
  network: true,
  requiredEnv: [],
  defaultModel: 'llama3',
};

const extractOllamaOutputText = (payload: unknown): string => {
  const resObj = payload as { response?: unknown };

  if (
    typeof resObj !== 'object' ||
    resObj === null ||
    typeof resObj.response !== 'string' ||
    !resObj.response.trim()
  ) {
    throw new ZaoWuError({
      code: 'AI_PROVIDER_RESPONSE_INVALID',
      message: 'AI provider response is invalid.',
      why: 'The response from Ollama did not contain the generated text.',
      fix: 'Check the Ollama version and settings.',
    });
  }

  return resObj.response;
};

const OLLAMA_PROVIDER: NetworkProviderConfig = {
  protocol: 'ollama',
  defaultBaseUrl: 'http://localhost:11434',
  baseUrlEnv: 'OLLAMA_HOST',
  pathSuffix: '/api/generate',
  descriptor: OLLAMA_PROVIDER_DESCRIPTOR,
  networkWhy: 'The Ollama provider sends prompt input to an HTTP endpoint.',
  buildHeaders: () => ({
    'Content-Type': 'application/json',
  }),
  buildBody: (model, combinedPrompt, stream) => ({
    model,
    prompt: combinedPrompt,
    stream,
  }),
  invalidJson: {
    why: 'Ollama returned a successful HTTP response, but the response body was not valid JSON.',
    fix: 'Check the Ollama version and settings.',
  },
  extractOutput: extractOllamaOutputText,
};

const ANTHROPIC_PROVIDER_DESCRIPTOR: Omit<AIProviderDescriptor, 'configured'> = {
  id: 'anthropic',
  name: 'Anthropic',
  network: true,
  requiredEnv: ['ANTHROPIC_API_KEY'],
  defaultModel: 'claude-sonnet-4-6',
};

const ANTHROPIC_PROVIDER: NetworkProviderConfig = {
  protocol: 'anthropic',
  defaultBaseUrl: 'https://api.anthropic.com',
  baseUrlEnv: 'ANTHROPIC_BASE_URL',
  pathSuffix: '/v1/messages',
  modelEnv: 'ANTHROPIC_MODEL',
  descriptor: ANTHROPIC_PROVIDER_DESCRIPTOR,
  networkWhy: 'The Anthropic provider sends prompt input to a network service.',
  buildHeaders: (apiKey) => ({
    'x-api-key': apiKey ?? '',
    'anthropic-version': '2023-06-01',
    'Content-Type': 'application/json',
  }),
  buildBody: (model, combinedPrompt, stream) => ({
    model,
    messages: [{ role: 'user', content: combinedPrompt }],
    max_tokens: 4096,
    stream,
  }),
  invalidJson: {
    why: 'Anthropic returned a successful HTTP response, but the response body was not valid JSON.',
    fix: 'Retry the request.',
  },
  extractOutput: extractAnthropicOutputText,
};

const adapters = [OPENAI_PROVIDER, OLLAMA_PROVIDER, ANTHROPIC_PROVIDER];
export const networkAdapters: ReadonlyMap<string, NetworkProviderConfig> = new Map(
  adapters.map((adapter) => [adapter.descriptor.id, adapter])
);

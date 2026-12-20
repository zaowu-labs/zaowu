import type { AIFetcher, AIUsage, AIProvider } from './contracts.js';
import { ZaoWuError } from '@zaowu-labs/core';
import type { NetworkProviderConfig } from './adapters.js';
import { createProviderDescriptor } from './descriptor.js';
import { prepareAIInput } from './input.js';
import { checkedTarget } from './target.js';
import { fetchWithRetry, assertAIRequestActive } from './transport.js';
import { DEFAULT_PROVIDER_TIMEOUT_MS, AI_RESULT_SCHEMA_VERSION } from './request-settings.js';
import { readAIStream, readAIJson, invalidAIStream } from './stream.js';
import { assertCompletedAIResponse } from './completion.js';

const getFetcher = (fetcher?: AIFetcher): AIFetcher => {
  if (fetcher) {
    return fetcher;
  }

  if (typeof globalThis.fetch !== 'function') {
    throw new ZaoWuError({
      code: 'AI_PROVIDER_REQUEST_FAILED',
      message: 'AI provider request failed.',
      why: 'The current runtime does not provide `fetch`, which is required for network AI providers.',
      fix: 'Use Node.js 20.19.0 or newer.',
    });
  }

  return globalThis.fetch as unknown as AIFetcher;
};

const asUsageNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;

const extractProviderUsage = (payload: unknown): AIUsage | null => {
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  const response = payload as Record<string, unknown>;
  const rawUsage = response.usage ?? {
    input_tokens: response.prompt_eval_count,
    output_tokens: response.eval_count,
  };
  if (!rawUsage || typeof rawUsage !== 'object') {
    return null;
  }

  const usage = rawUsage as Record<string, unknown>;
  const result: AIUsage = {
    inputTokens: asUsageNumber(usage.input_tokens ?? usage.prompt_tokens),
    outputTokens: asUsageNumber(usage.output_tokens ?? usage.completion_tokens),
    totalTokens: asUsageNumber(usage.total_tokens),
  };

  if (
    result.totalTokens === undefined &&
    result.inputTokens !== undefined &&
    result.outputTokens !== undefined
  ) {
    result.totalTokens = asUsageNumber(result.inputTokens + result.outputTokens);
  }

  return Object.values(result).some((value) => value !== undefined) ? result : null;
};

/**
 * Shared network-provider skeleton. Every HTTP-backed provider follows the
 * same sequence — confirmation guard, key check, input preparation, retried
 * fetch, JSON parse, text extraction — so the per-provider code reduces to
 * the request shape and response parsing that genuinely differ.
 */
export const createNetworkProvider = (config: NetworkProviderConfig): AIProvider => ({
  descriptor: createProviderDescriptor(config.descriptor),
  async ask(request) {
    const env = request.env ?? process.env;
    const [apiKeyEnv] = config.descriptor.requiredEnv;
    const apiKey = apiKeyEnv ? env[apiKeyEnv]?.trim() : undefined;

    if (!request.allowNetwork) {
      throw new ZaoWuError({
        code: 'AI_NETWORK_CONFIRMATION_REQUIRED',
        message: 'Network AI request requires confirmation.',
        why: config.networkWhy,
        fix: 'Use the CLI preview first, then re-run with `--yes` when the operation plan is acceptable.',
      });
    }

    if (apiKeyEnv && !apiKey) {
      throw new ZaoWuError({
        code: 'AI_PROVIDER_CONFIG_MISSING',
        message: 'AI provider configuration is missing.',
        why: `The ${config.descriptor.name} provider requires \`${apiKeyEnv}\` in the environment.`,
        fix: `Set \`${apiKeyEnv}\` in the shell environment. Do not store it in \`zw.yml\`.`,
      });
    }

    const prepared = await prepareAIInput(request);
    const descriptor = createProviderDescriptor(config.descriptor, env);
    const target = checkedTarget(descriptor, request);
    const model = target.resolvedModel;
    const url = target.networkTarget!;

    const response = await fetchWithRetry(
      getFetcher(request.fetcher),
      url,
      {
        method: 'POST',
        headers: config.buildHeaders(apiKey),
        body: JSON.stringify(
          config.buildBody(model, prepared.combinedPrompt, Boolean(request.onChunk))
        ),
        signal: request.signal,
      },
      config.descriptor.name,
      request.timeoutMs ?? DEFAULT_PROVIDER_TIMEOUT_MS
    );

    const contentType = response.headers?.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (
      request.onChunk &&
      response.body &&
      (contentType === 'text/event-stream' || contentType === 'application/x-ndjson')
    ) {
      const streamed = await readAIStream(response, config.protocol, (chunk) => {
        assertAIRequestActive(request.signal);
        request.onChunk!(chunk);
        assertAIRequestActive(request.signal);
      });
      return {
        schemaVersion: AI_RESULT_SCHEMA_VERSION,
        status: 'ok',
        provider: descriptor,
        model,
        endpoint: url,
        input: prepared.input,
        ...streamed,
      };
    }
    let payload: unknown;
    try {
      payload = await readAIJson(response);
    } catch (error) {
      if (error instanceof ZaoWuError) throw error;
      throw new ZaoWuError({
        code: 'AI_PROVIDER_RESPONSE_INVALID',
        message: 'AI provider response is invalid.',
        why: config.invalidJson.why,
        fix: config.invalidJson.fix,
      });
    }

    assertCompletedAIResponse(config.protocol, payload);
    const output = config.extractOutput(payload);
    if (output.length > 2_000_000)
      throw invalidAIStream('Generated text exceeds two million characters.');
    return {
      schemaVersion: AI_RESULT_SCHEMA_VERSION,
      status: 'ok',
      provider: descriptor,
      model,
      endpoint: url,
      input: prepared.input,
      output,
      usage: extractProviderUsage(payload),
    };
  },
});

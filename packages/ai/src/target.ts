import { ZaoWuError } from '@zaowu-labs/core';
import path from 'node:path';
import { networkAdapters } from './adapters.js';
import type { AIProviderDescriptor, AIAskRequest } from './contracts.js';

const resolveProviderEndpoint = (
  baseUrl: string,
  pathSuffix: string,
  environmentVariable: string
): string => {
  let parsed: URL;

  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new ZaoWuError({
      code: 'AI_PROVIDER_REQUEST_FAILED',
      message: 'AI provider endpoint is invalid.',
      why: `The endpoint configured through \`${environmentVariable}\` is not a valid URL.`,
      fix: `Set \`${environmentVariable}\` to an explicit http or https base URL.`,
    });
  }

  if (
    !['http:', 'https:'].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    /[?#]/.test(parsed.href)
  ) {
    throw new ZaoWuError({
      code: 'AI_PROVIDER_REQUEST_FAILED',
      message: 'AI provider endpoint is invalid.',
      why: `The endpoint configured through \`${environmentVariable}\` must use http or https and must not contain credentials, a query string, or a fragment.`,
      fix: `Set \`${environmentVariable}\` to a credential-free http or https base URL without a query string or fragment.`,
    });
  }

  const basePath = parsed.pathname.replace(/\/+$/, '');
  const apiPath = path.posix.dirname(pathSuffix);
  // Accept both the server root and an API base such as /proxy/v1.
  parsed.pathname =
    basePath + (basePath.endsWith(apiPath) ? pathSuffix.slice(apiPath.length) : pathSuffix);
  return parsed.href;
};

export const resolveAIProviderNetworkTarget = (
  providerId: string,
  env: NodeJS.ProcessEnv = process.env
): string | undefined => {
  const target = networkAdapters.get(providerId);

  if (!target) {
    return undefined;
  }

  return resolveProviderEndpoint(
    env[target.baseUrlEnv]?.trim() || target.defaultBaseUrl,
    target.pathSuffix,
    target.baseUrlEnv
  );
};

export const resolveAIModel = (
  provider: AIProviderDescriptor,
  options: { model?: string; env?: NodeJS.ProcessEnv } = {}
): string => {
  const env = options.env ?? process.env;
  const requestedModel = options.model?.trim();

  if (requestedModel) {
    return requestedModel;
  }

  const modelEnv = networkAdapters.get(provider.id)?.modelEnv;
  const envModel = modelEnv ? env[modelEnv]?.trim() : undefined;

  return envModel || (provider.defaultModel ?? 'echo-local');
};

export const resolveAIRequestTarget = (
  provider: AIProviderDescriptor,
  model?: string,
  env: NodeJS.ProcessEnv = process.env
) =>
  Object.freeze({
    providerId: provider.id,
    resolvedModel: resolveAIModel(provider, { model, env }),
    networkTarget: provider.network ? resolveAIProviderNetworkTarget(provider.id, env) : undefined,
  });

export const checkedTarget = (provider: AIProviderDescriptor, request: AIAskRequest) => {
  const target = resolveAIRequestTarget(provider, request.model, request.env);
  const expected = request.expectedTarget;
  if (
    expected &&
    (expected.providerId !== target.providerId ||
      expected.resolvedModel !== target.resolvedModel ||
      expected.networkTarget !== target.networkTarget)
  ) {
    throw new ZaoWuError({
      code: 'OPERATION_PLAN_MISMATCH',
      message: 'AI request target changed.',
      why: 'The provider, model or endpoint no longer matches the prepared request.',
      fix: 'Review your model settings and preview again before sending.',
    });
  }
  return target;
};

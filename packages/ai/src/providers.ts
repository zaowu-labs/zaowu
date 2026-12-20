import type { AIProvider, AIProviderDescriptor, AIProviderValidation } from './contracts.js';
import { createProviderDescriptor } from './descriptor.js';
import { prepareAIInput } from './input.js';
import { AI_RESULT_SCHEMA_VERSION } from './request-settings.js';
import { checkedTarget } from './target.js';
import { networkAdapters } from './adapters.js';
import { createNetworkProvider } from './network-provider.js';
import { ZaoWuError } from '@zaowu-labs/core';

const ECHO_PROVIDER: AIProvider = {
  descriptor: createProviderDescriptor({
    id: 'echo',
    name: 'Local Echo',
    network: false,
    requiredEnv: [],
  }),
  async ask(request) {
    const prepared = await prepareAIInput(request);

    return {
      schemaVersion: AI_RESULT_SCHEMA_VERSION,
      status: 'ok',
      provider: this.descriptor,
      model: checkedTarget(this.descriptor, request).resolvedModel,
      endpoint: null,
      input: prepared.input,
      output:
        'This is the local echo provider. It does not call an external AI service.\n\n' +
        `Prompt received:\n${prepared.combinedPrompt}`,
      usage: null,
    };
  },
};

const PROVIDERS = new Map<string, AIProvider>([[ECHO_PROVIDER.descriptor.id, ECHO_PROVIDER]]);
for (const [id, config] of networkAdapters) PROVIDERS.set(id, createNetworkProvider(config));

export const listAIProviders = (
  env: NodeJS.ProcessEnv = process.env
): readonly AIProviderDescriptor[] => [
  ECHO_PROVIDER.descriptor,
  ...Array.from(networkAdapters.values(), (config) =>
    createProviderDescriptor(config.descriptor, env)
  ),
];

export const getAIProvider = (id: string | null | undefined): AIProvider => {
  const providerId = id?.trim() || ECHO_PROVIDER.descriptor.id;
  const provider = PROVIDERS.get(providerId);

  if (!provider) {
    throw new ZaoWuError({
      code: 'AI_PROVIDER_NOT_FOUND',
      message: `AI provider not found: ${providerId}.`,
      why: `ZaoWu does not have a registered AI provider named \`${providerId}\`.`,
      fix: `Use one of: ${listAIProviders()
        .map((candidate) => candidate.id)
        .join(', ')}.`,
    });
  }

  return provider;
};

export const validateAIProviderConfig = (
  id: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env
): AIProviderValidation => {
  const providerId = id?.trim() || ECHO_PROVIDER.descriptor.id;
  const provider = listAIProviders(env).find((candidate) => candidate.id === providerId);

  if (!provider) {
    throw new ZaoWuError({
      code: 'AI_PROVIDER_NOT_FOUND',
      message: `AI provider not found: ${providerId}.`,
      why: `ZaoWu does not have a registered AI provider named \`${providerId}\`.`,
      fix: `Use one of: ${listAIProviders(env)
        .map((candidate) => candidate.id)
        .join(', ')}.`,
    });
  }

  const warnings = provider.configured
    ? []
    : [`Missing environment variable(s): ${provider.requiredEnv.join(', ')}.`];

  return {
    status: warnings.length > 0 ? 'warning' : 'ok',
    provider,
    warnings,
  };
};

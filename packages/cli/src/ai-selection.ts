import {
  resolveAIRequestTarget,
  type AIRequestTarget,
  validateAIProviderConfig,
  type AIProviderDescriptor,
} from '@zaowu-labs/ai';
import { loadOptionalResolvedConfig } from '@zaowu-labs/config';
import type { DomainHandlerContext } from './handler-utils.js';
import { getValue } from './args.js';
export interface ResolvedAiProvider extends AIRequestTarget {
  target: AIRequestTarget;
  requestedModel?: string;
  provider: AIProviderDescriptor;
}

/**
 * Resolves the AI provider for a command: explicit `--provider` first, then
 * `ai.provider` from the resolved project config, then the default provider.
 * Shared by every AI-driven command so `zw ai ask`, `zw dev --ai`, and
 * `zw doctor` cannot disagree about which provider a project is configured
 * to use.
 */
export const resolveAiProvider = async (
  context: DomainHandlerContext
): Promise<ResolvedAiProvider> => {
  let providerId = getValue(context.parsed, '--provider');

  if (!providerId) {
    const config = await (context.readPreferences?.() ?? loadOptionalResolvedConfig(context.cwd));
    providerId = config?.config.ai.provider ?? undefined;
  }

  const requestedModel = getValue(context.parsed, '--model');
  const provider = validateAIProviderConfig(providerId).provider;

  const target = resolveAIRequestTarget(provider, requestedModel);
  return { ...target, target, provider, requestedModel };
};

export const providerSetupHint = (provider: AIProviderDescriptor): string[] =>
  provider.configured
    ? []
    : [`Before confirming, set ${provider.requiredEnv.join(', ')} in your environment.`];

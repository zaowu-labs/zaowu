import type { AIAskRequest, AIAskPreview, AIAskResponse } from './contracts.js';
import { validateAIProviderConfig, getAIProvider } from './providers.js';
import { prepareAIInput, assertPromptInput } from './input.js';
import { checkedTarget } from './target.js';
import { AI_RESULT_SCHEMA_VERSION } from './request-settings.js';

export const previewAIRequest = async (request: AIAskRequest): Promise<AIAskPreview> => {
  const env = request.env ?? process.env;
  const validation = validateAIProviderConfig(request.provider, env);
  const prepared = await prepareAIInput(request);
  const target = checkedTarget(validation.provider, request);
  return {
    schemaVersion: AI_RESULT_SCHEMA_VERSION,
    status: 'preview',
    provider: validation.provider,
    model: target.resolvedModel,
    endpoint: target.networkTarget ?? null,
    input: prepared.input,
    validation,
    usage: null,
  };
};

export const askAI = async (request: AIAskRequest): Promise<AIAskResponse> => {
  const prompt = request.prompt.trim();

  assertPromptInput(prompt, Boolean(request.filePath) || request.stdinText !== undefined);

  return await getAIProvider(request.provider).ask({
    ...request,
    prompt,
  });
};

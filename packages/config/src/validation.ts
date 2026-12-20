import type { ZaoWuConfig } from './contracts.js';
import { parseConfigObject } from './parse.js';
import { collectUnknownConfigKeys } from './known-keys.js';
import { ZaoWuError } from '@zaowu-labs/core';

export const getValidationWarnings = (config: ZaoWuConfig): string[] => {
  const warnings: string[] = [];

  if (!config.ai.provider) {
    warnings.push('AI provider is not set; ZaoWu will use the local echo provider by default.');
  }

  if (!config.paths.workspace.trim()) {
    warnings.push('Workspace path is empty.');
  }

  if (!config.paths.cache.trim()) {
    warnings.push('Cache path is empty.');
  }

  return warnings;
};

/**
 * Guards against silent data loss. A full canonical re-serialization only emits
 * the documented schema fields, so any unrecognized key the user placed in the
 * file would be dropped. When such a rewrite is unavoidable (JSON files, or YAML
 * whose target section is missing so the surgical edit fails), refuse instead of
 * discarding the user's keys.
 */
export const assertNoUnknownConfigKeysOnRewrite = (content: string, filePath: string): void => {
  const parsed = parseConfigObject(content, filePath);
  const unknownKeys = collectUnknownConfigKeys(parsed);

  if (unknownKeys.length === 0) {
    return;
  }

  const keyLabel = unknownKeys.length === 1 ? 'key' : 'keys';

  throw new ZaoWuError({
    code: 'CONFIG_KEY_UNSUPPORTED',
    message: `Config file contains ${keyLabel} ZaoWu does not recognize.`,
    why:
      `Writing \`${filePath}\` would drop the unrecognized ${keyLabel}: ${unknownKeys.join(', ')}. ` +
      'ZaoWu only serializes documented configuration fields.',
    fix: 'Remove the unrecognized keys from the config file (or keep only documented ZaoWu keys), then run the command again.',
  });
};

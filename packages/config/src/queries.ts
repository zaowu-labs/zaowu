import { parseSupportedConfigVersion, parseConfigObject } from './parse.js';
import type { ConfigValidationResult, ConfigGetResult } from './contracts.js';
import { resolveProjectConfig, findConfigPathOrThrow, loadResolvedConfig } from './resolution.js';
import { getValidationWarnings } from './validation.js';
import { assertConfigKey, getConfigValue } from './values.js';

export const getRawConfigVersion = (content: string, filePath: string): number | null =>
  parseSupportedConfigVersion(parseConfigObject(content, filePath).version);

export const validateResolvedConfig = async (cwd?: string): Promise<ConfigValidationResult> => {
  const warnings: string[] = [];
  const resolved = await resolveProjectConfig(await findConfigPathOrThrow(cwd), warnings);
  warnings.push(...getValidationWarnings(resolved.config));

  return {
    schemaVersion: 1,
    status: warnings.length > 0 ? 'warning' : 'ok',
    filePath: resolved.filePath,
    config: resolved.config,
    warnings,
  };
};

export const getResolvedConfigValue = async (
  key: string,
  cwd?: string
): Promise<ConfigGetResult> => {
  const configKey = assertConfigKey(key);
  const resolved = await loadResolvedConfig(cwd);

  return {
    schemaVersion: 1,
    status: 'ok',
    filePath: resolved.filePath,
    key: configKey,
    value: getConfigValue(resolved.config, configKey),
  };
};

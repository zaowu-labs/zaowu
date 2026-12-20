import {
  findConfigFile,
  loadConfig,
  readGlobalLayer,
  loadGlobalConfig,
  getGlobalConfigPath,
} from './discovery.js';
import { ZaoWuError } from '@zaowu-labs/core';
import type { ResolvedConfig } from './contracts.js';
import { readConfigLayer } from './parse.js';

export const findConfigPathOrThrow = async (cwd?: string): Promise<string> => {
  const filePath = await findConfigFile({ cwd });

  if (!filePath) {
    throw new ZaoWuError({
      code: 'CONFIG_NOT_FOUND',
      message: 'ZaoWu config not found.',
      why: 'ZaoWu could not find `zw.yml` or another supported config file in this folder or its parents.',
      fix: 'Run `zw init` to preview config creation, then `zw init --yes` to create it.',
    });
  }

  return filePath;
};

export const resolveProjectConfig = async (
  filePath: string,
  warnings?: string[]
): Promise<ResolvedConfig> => {
  const loaded = await loadConfig(filePath);
  const base = await readGlobalLayer(warnings);
  const mergedConfig = readConfigLayer(loaded, { base, warnings });

  return {
    schemaVersion: 1,
    filePath,
    config: mergedConfig,
  };
};

export const loadResolvedConfig = async (cwd?: string): Promise<ResolvedConfig> =>
  resolveProjectConfig(await findConfigPathOrThrow(cwd));

/** Optional preferences for commands that also work outside a configured project. */
export const loadOptionalResolvedConfig = async (cwd?: string): Promise<ResolvedConfig | null> => {
  const filePath = await findConfigFile({ cwd });
  if (filePath) return resolveProjectConfig(filePath);
  const global = await loadGlobalConfig();
  return global ? { schemaVersion: 1, filePath: getGlobalConfigPath(), config: global } : null;
};

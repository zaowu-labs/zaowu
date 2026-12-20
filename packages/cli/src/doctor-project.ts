import type { DoctorCheck } from './doctor-contracts.js';
import {
  type ResolvedConfig,
  findConfigFile,
  loadResolvedConfig,
  loadOptionalResolvedConfig,
} from '@zaowu-labs/config';
import path from 'node:path';
import { isZaoWuError } from '@zaowu-labs/core';
import { validateAIProviderConfig } from '@zaowu-labs/ai';
import { COMMAND_CONTRACTS, ADDITIONAL_ROOT_SURFACES } from './command-contracts.js';

export const getConfigCheck = async (
  cwd: string
): Promise<{
  check: DoctorCheck;
  resolvedConfig?: ResolvedConfig;
  checkedInvalidConfig?: boolean;
}> => {
  const configFile = await findConfigFile({ cwd });

  if (!configFile) {
    return {
      check: {
        name: 'Config',
        status: 'missing',
        fix: 'Run `zw init` to preview config creation, then `zw init --yes` to create it.',
      },
      checkedInvalidConfig: false,
    };
  }

  try {
    const resolvedConfig = await loadResolvedConfig(cwd);

    return {
      check: {
        name: 'Config',
        status: 'ok',
        details: path.relative(cwd, resolvedConfig.filePath) || 'zw.yml',
      },
      resolvedConfig,
      checkedInvalidConfig: false,
    };
  } catch (error) {
    return {
      check: {
        name: 'Config',
        status: 'warning',
        details: path.relative(cwd, configFile) || 'zw.yml',
        fix: isZaoWuError(error)
          ? error.fix
          : 'Run `zw config validate` to inspect and repair the config file.',
      },
      checkedInvalidConfig: true,
    };
  }
};

export const checkAIProvider = async (
  resolvedConfig: ResolvedConfig | undefined,
  checkedInvalidConfig: boolean,
  cwd: string
): Promise<DoctorCheck> => {
  if (!resolvedConfig && checkedInvalidConfig) {
    return {
      name: 'AI provider',
      status: 'warning',
      details: 'not checked because config is invalid',
      fix: 'Run `zw config validate` before enabling provider-backed AI commands.',
    };
  }

  try {
    const effectiveConfig = resolvedConfig ?? (await loadOptionalResolvedConfig(cwd));
    const validation = validateAIProviderConfig(effectiveConfig?.config.ai.provider);
    const provider = validation.provider;
    const location = provider.network ? 'network' : 'local';
    const configStatus = provider.configured ? 'configured' : 'missing config';

    return {
      name: 'AI provider',
      status: validation.status,
      details: `${provider.id} (${location}, ${configStatus})`,
      fix: validation.warnings[0],
    };
  } catch (error) {
    return {
      name: 'AI provider',
      status: 'warning',
      details: String(resolvedConfig?.config.ai.provider ?? 'default'),
      fix: isZaoWuError(error)
        ? error.fix
        : 'Run `zw ai providers --json` to inspect supported AI providers.',
    };
  }
};

export const checkCommandMatrix = (): DoctorCheck => ({
  name: 'Command matrix',
  status: 'ok',
  details: `${COMMAND_CONTRACTS.length + ADDITIONAL_ROOT_SURFACES.length} command surface(s) tracked`,
});

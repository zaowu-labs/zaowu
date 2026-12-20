import { ZaoWuError, stripUtf8Bom } from '@zaowu-labs/core';
import path from 'node:path';
import YAML from 'yaml';
import type { LoadedConfig, ZaoWuConfig, ConfigKey } from './contracts.js';
import { assertNoSecretKeys } from './secrets.js';
import { declaredValueIssues } from './declared-values.js';
import { YAML_CONFIG_LAYOUT, configValueInvalidError } from './values.js';
import { collectUnknownConfigKeys } from './known-keys.js';
import { resolveLayer } from './layers.js';

const configParseError = (error: unknown, fallbackWhy: string, fix: string): ZaoWuError =>
  new ZaoWuError({
    code: 'CONFIG_PARSE_FAILED',
    message: 'Could not parse ZaoWu config.',
    why: error instanceof Error ? error.message : fallbackWhy,
    fix,
  });

export const parseConfigObject = (content: string, filePath: string): Record<string, unknown> => {
  const normalizedContent = stripUtf8Bom(content);
  const extension = path.extname(filePath).toLowerCase();

  if (extension === '.json' || path.basename(filePath) === '.zaowurc') {
    try {
      const parsed: unknown = JSON.parse(normalizedContent);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Config must be a JSON object.');
      }
      return parsed as Record<string, unknown>;
    } catch (error) {
      throw configParseError(
        error,
        'The JSON parser rejected the file.',
        'Fix the JSON syntax and run `zw config show` again.'
      );
    }
  }

  if (['.yml', '.yaml', ''].includes(extension)) {
    try {
      const parsed = YAML.parse(normalizedContent);
      if (parsed === null || parsed === undefined) {
        return {};
      }
      if (typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Config must be a YAML object.');
      }
      return parsed as Record<string, unknown>;
    } catch (error) {
      throw configParseError(
        error,
        'The YAML parser rejected the file.',
        'Use the supported simple subset (top-level keys + one level of 2-space indented sections) or switch to JSON (zaowu.config.json).'
      );
    }
  }

  throw new ZaoWuError({
    code: 'CONFIG_FORMAT_UNSUPPORTED',
    message: 'Config format is not supported yet.',
    why: `ZaoWu can find ${path.basename(filePath)}, but this first version reads YAML and JSON only.`,
    fix: 'Use `zw.yml`, `zw.yaml`, `zaowu.config.json`, or `.zaowurc` for now.',
  });
};

export const getObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/**
 * Returns 1 for a supported declared version, null when no version is
 * declared, and throws for anything else.
 */
export const parseSupportedConfigVersion = (value: unknown): 1 | null => {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  if (value === 1 || value === '1') {
    return 1;
  }

  throw new ZaoWuError({
    code: 'CONFIG_VERSION_UNSUPPORTED',
    message: 'Config version is not supported.',
    why: `ZaoWu supports config version 1, but this file declares \`${String(value)}\`.`,
    fix: 'Run a newer ZaoWu version that supports this config, or migrate the file manually.',
  });
};

const getVersion = (value: unknown): 1 => parseSupportedConfigVersion(value) ?? 1;

export const readConfigLayer = (
  { content, filePath }: LoadedConfig,
  {
    base,
    warnings,
    repairKey,
  }: { base?: ZaoWuConfig | null; warnings?: string[]; repairKey?: ConfigKey } = {}
): ZaoWuConfig => {
  const parsed = parseConfigObject(content, filePath);
  assertNoSecretKeys(parsed);
  const issues = declaredValueIssues(parsed, YAML_CONFIG_LAYOUT, repairKey);
  if (warnings) {
    warnings.push(
      ...issues
        .concat(
          collectUnknownConfigKeys(parsed).map((key) => 'Unknown configuration key: ' + key + '.')
        )
        .map((issue) => filePath + ': ' + issue)
    );
  } else if (issues.length) {
    throw configValueInvalidError(
      filePath + ': ' + issues.join(' '),
      'Correct the named fields in the config file, then run zw config validate.'
    );
  }

  return resolveLayer(parsed, getVersion(parsed.version), base ?? undefined);
};

export const parseConfig = (content: string, filePath = 'zw.yml'): ZaoWuConfig =>
  readConfigLayer({ content, filePath });

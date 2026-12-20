import type { ZaoWuConfig, ConfigKey } from './contracts.js';
import { DEFAULT_CONFIG } from './layers.js';
import { SECRET_KEY_PATTERN } from './secrets.js';
import { ZaoWuError } from '@zaowu-labs/core';

const cloneConfig = (config: ZaoWuConfig): ZaoWuConfig => ({
  version: config.version,
  project: { ...config.project },
  ai: { ...config.ai },
  defaults: { ...config.defaults },
  paths: { ...config.paths },
});

export const createDefaultConfig = (): ZaoWuConfig => cloneConfig(DEFAULT_CONFIG);

interface ConfigKeyDescriptor {
  /** Reads the current value for `zw config get` and YAML serialization. */
  get: (config: ZaoWuConfig) => string | null;
  /** Writes a normalized value onto an already-cloned config. */
  set: (config: ZaoWuConfig, value: string | null) => void;
}

/**
 * Single source of truth for the managed config schema. Adding a key means
 * adding one descriptor here (plus the `ConfigKey` union member and, for a new
 * section or YAML line, one `YAML_CONFIG_LAYOUT` entry) — `CONFIG_KEYS`,
 * `getConfigValue`, `withConfigValue`, `serializeConfig`, and
 * `KNOWN_CONFIG_KEYS` all derive from these tables. The `Record<ConfigKey, …>`
 * type keeps the table compile-time exhaustive.
 */
export const CONFIG_KEY_DESCRIPTORS: Record<ConfigKey, ConfigKeyDescriptor> = {
  version: {
    get: (config) => String(config.version),
    set: (config) => {
      config.version = 1;
    },
  },
  'project.name': {
    get: (config) => config.project.name,
    set: (config, value) => {
      config.project.name = value ?? DEFAULT_CONFIG.project.name;
    },
  },
  'ai.provider': {
    get: (config) => config.ai.provider,
    set: (config, value) => {
      config.ai.provider = value;
    },
  },
  'defaults.output': {
    get: (config) => config.defaults.output,
    set: (config, value) => {
      config.defaults.output = value === 'json' ? 'json' : 'human';
    },
  },
  'paths.workspace': {
    get: (config) => config.paths.workspace,
    set: (config, value) => {
      config.paths.workspace = value ?? DEFAULT_CONFIG.paths.workspace;
    },
  },
  'paths.cache': {
    get: (config) => config.paths.cache,
    set: (config, value) => {
      config.paths.cache = value ?? DEFAULT_CONFIG.paths.cache;
    },
  },
};

const CONFIG_KEYS = Object.keys(CONFIG_KEY_DESCRIPTORS) as readonly ConfigKey[];

/**
 * Section-by-section YAML layout. `serializeConfig` emits exactly these lines
 * (the byte layout is contract: `migrateResolvedConfig` compares it against
 * file content), and `KNOWN_CONFIG_KEYS` derives its section map from it.
 */
export const YAML_CONFIG_LAYOUT: readonly {
  section: string;
  entries: readonly { key: ConfigKey; yamlKey: string }[];
}[] = [
  { section: 'project', entries: [{ key: 'project.name', yamlKey: 'name' }] },
  { section: 'ai', entries: [{ key: 'ai.provider', yamlKey: 'provider' }] },
  { section: 'defaults', entries: [{ key: 'defaults.output', yamlKey: 'output' }] },
  {
    section: 'paths',
    entries: [
      { key: 'paths.workspace', yamlKey: 'workspace' },
      { key: 'paths.cache', yamlKey: 'cache' },
    ],
  },
];

export const assertConfigKey = (key: string): ConfigKey => {
  if (SECRET_KEY_PATTERN.test(key)) {
    throw new ZaoWuError({
      code: 'CONFIG_SECRET_KEY_NOT_ALLOWED',
      message: 'Config key looks like a secret.',
      why: `The key \`${key}\` looks like a secret and should not be stored in ZaoWu config.`,
      fix: 'Use environment variables or a future explicit secret provider for sensitive values.',
    });
  }

  if (!CONFIG_KEYS.includes(key as ConfigKey)) {
    throw new ZaoWuError({
      code: 'CONFIG_KEY_UNSUPPORTED',
      message: 'Config key is not supported.',
      why: `This version can manage these keys: ${CONFIG_KEYS.join(', ')}.`,
      fix: 'Use one of the supported keys, or extend `packages/config` before adding a new key.',
    });
  }

  return key as ConfigKey;
};

export const configValueInvalidError = (why: string, fix: string): ZaoWuError =>
  new ZaoWuError({
    code: 'CONFIG_VALUE_INVALID',
    message: 'Config value is invalid.',
    why,
    fix,
  });

export const normalizeConfigValue = (key: ConfigKey, value: string): string | null => {
  const trimmed = value.trim();

  if (key === 'ai.provider' && ['none', 'null'].includes(trimmed.toLowerCase())) {
    return null;
  }

  if (key === 'defaults.output' && !['human', 'json'].includes(trimmed)) {
    throw configValueInvalidError(
      '`defaults.output` must be either `human` or `json`.',
      'Run `zw config set defaults.output json --yes` or `zw config set defaults.output human --yes`.'
    );
  }

  if (key === 'version' && trimmed !== '1') {
    throw configValueInvalidError(
      '`version` must be `1` in this ZaoWu release.',
      'Run `zw config migrate` to preview the supported config version.'
    );
  }

  if (!trimmed) {
    throw configValueInvalidError(`\`${key}\` cannot be empty.`, 'Provide a non-empty value.');
  }

  if (['paths.workspace', 'paths.cache'].includes(key)) {
    return trimmed.replace(/\\/g, '/');
  }

  return trimmed;
};

export const getConfigValue = (config: ZaoWuConfig, key: ConfigKey): string | null =>
  CONFIG_KEY_DESCRIPTORS[key].get(config);

export const withConfigValue = (
  config: ZaoWuConfig,
  key: ConfigKey,
  value: string | null
): ZaoWuConfig => {
  const next = cloneConfig(config);

  CONFIG_KEY_DESCRIPTORS[key].set(next, value);

  return next;
};

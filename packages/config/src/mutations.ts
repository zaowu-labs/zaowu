import {
  MAX_CONFIG_BYTES,
  type ConfigWriteOptions,
  configTarget,
  assertExpectedConfigContent,
  replaceConfigFile,
} from './write.js';
import {
  configValueInvalidError,
  assertConfigKey,
  normalizeConfigValue,
  createDefaultConfig,
  withConfigValue,
  getConfigValue,
} from './values.js';
import type { ConfigSetResult, ConfigMigrationResult } from './contracts.js';
import { assertNoSecretValues } from './secrets.js';
import {
  getGlobalConfigPath,
  isConfigCandidate,
  loadConfig,
  readGlobalLayer,
} from './discovery.js';
import { findConfigPathOrThrow } from './resolution.js';
import { readConfigLayer, parseConfigObject, getObject } from './parse.js';
import path from 'node:path';
import { modifyYamlContent, serializeConfig } from './yaml-edit.js';
import { assertNoUnknownConfigKeysOnRewrite } from './validation.js';
import YAML from 'yaml';
import { stripUtf8Bom } from '@zaowu-labs/core';
import { getRawConfigVersion } from './queries.js';

const assertWritableConfigSize = (content: string): void => {
  if (Buffer.byteLength(content, 'utf8') > MAX_CONFIG_BYTES) {
    throw configValueInvalidError(
      'The resulting configuration would exceed the one MiB config file limit.',
      'Shorten the value or reduce the config file size and preview the change again.'
    );
  }
};

export const setResolvedConfigValue = async (
  key: string,
  value: string,
  options: ConfigWriteOptions & { global?: boolean } = {}
): Promise<ConfigSetResult> => {
  const configKey = assertConfigKey(key);
  const normalizedValue = normalizeConfigValue(configKey, value);
  assertNoSecretValues(normalizedValue ?? '');

  const filePath = options.global
    ? getGlobalConfigPath()
    : await findConfigPathOrThrow(options.cwd);

  const target = await configTarget(filePath, options);
  let loadedContent = '';
  let originalContent: string | null = null;
  let currentConfig = createDefaultConfig();

  if (!options.global || (await isConfigCandidate(filePath))) {
    const loaded = await loadConfig(filePath);
    loadedContent = loaded.content;
    originalContent = loaded.content;
  }
  options.onInput?.(originalContent);
  if (options.yes) assertExpectedConfigContent(originalContent, options.expectedInputContent);
  if (originalContent !== null)
    currentConfig = readConfigLayer(
      { content: loadedContent, filePath },
      {
        base: options.global ? null : await readGlobalLayer(undefined, options.onPreferenceRead),
        repairKey: configKey,
      }
    );

  const nextConfig = withConfigValue(currentConfig, configKey, normalizedValue);

  let content = '';
  const extension = path.extname(filePath).toLowerCase();

  if (loadedContent && ['.yml', '.yaml', ''].includes(extension)) {
    const modified = modifyYamlContent(loadedContent, configKey, normalizedValue);
    if (modified) {
      content = modified;
    }
  }

  if (!content) {
    if (loadedContent) {
      assertNoUnknownConfigKeysOnRewrite(loadedContent, filePath);
    }

    // An edit to a sparse file must not turn inherited fields into overrides.
    if (originalContent === null) {
      content = serializeConfig(nextConfig, filePath);
    } else {
      const keys = configKey.split('.');
      const fieldValue = configKey === 'version' ? 1 : normalizedValue;
      if (extension === '.json' || path.basename(filePath) === '.zaowurc') {
        const raw = parseConfigObject(loadedContent, filePath);
        const [section, field] = keys;
        if (field) raw[section] = { ...getObject(raw[section]), [field]: fieldValue };
        else raw.version = 1;
        content = JSON.stringify(raw, null, 2) + '\n';
      } else {
        const document = YAML.parseDocument(stripUtf8Bom(loadedContent));
        if (YAML.isScalar(document.contents) && document.contents.value === null)
          document.contents = null;
        const [section, field] = keys;
        if (field && YAML.isAlias(document.get(section, true))) {
          const raw = parseConfigObject(loadedContent, filePath);
          document.set(section, { ...getObject(raw[section]), [field]: fieldValue });
        } else document.setIn(keys, fieldValue);
        content = document.toString();
        if (loadedContent.includes('\r\n')) content = content.replaceAll('\n', '\r\n');
        if (loadedContent.startsWith('\uFEFF')) content = '\uFEFF' + content;
      }
    }
  }

  assertWritableConfigSize(content);
  if (options.yes) {
    assertExpectedConfigContent(content, options.expectedContent);
    await replaceConfigFile(filePath, content, originalContent, target);
  }

  return {
    schemaVersion: 1,
    status: options.yes ? 'ok' : 'preview',
    filePath,
    key: configKey,
    oldValue: getConfigValue(currentConfig, configKey),
    newValue: getConfigValue(nextConfig, configKey),
    content,
    wroteFile: Boolean(options.yes),
  };
};

export const migrateResolvedConfig = async (
  options: ConfigWriteOptions = {}
): Promise<ConfigMigrationResult> => {
  const filePath = await findConfigPathOrThrow(options.cwd);
  const target = await configTarget(filePath, options);
  const loaded = await loadConfig(filePath);
  options.onInput?.(loaded.content);
  if (options.yes) assertExpectedConfigContent(loaded.content, options.expectedInputContent);
  const fromVersion = getRawConfigVersion(loaded.content, loaded.filePath);
  const config = readConfigLayer(loaded, {
    base: await readGlobalLayer(undefined, options.onPreferenceRead),
  });
  assertNoUnknownConfigKeysOnRewrite(loaded.content, filePath);
  const content = serializeConfig(config, filePath);
  const changed = fromVersion !== 1 || stripUtf8Bom(loaded.content) !== content;

  assertWritableConfigSize(content);
  if (options.yes) assertExpectedConfigContent(content, options.expectedContent);
  if (!changed) {
    return {
      schemaVersion: 1,
      status: 'ok',
      filePath,
      fromVersion,
      toVersion: 1,
      changed: false,
      content,
      wroteFile: false,
    };
  }

  if (options.yes) {
    await replaceConfigFile(filePath, content, loaded.content, target);
  }

  return {
    schemaVersion: 1,
    status: options.yes ? 'ok' : 'preview',
    filePath,
    fromVersion,
    toVersion: 1,
    changed,
    content,
    wroteFile: Boolean(options.yes),
  };
};

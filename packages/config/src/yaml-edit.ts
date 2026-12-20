import type { ConfigKey, ZaoWuConfig } from './contracts.js';
import { stripUtf8Bom } from '@zaowu-labs/core';
import YAML from 'yaml';
import path from 'node:path';
import { YAML_CONFIG_LAYOUT, CONFIG_KEY_DESCRIPTORS, createDefaultConfig } from './values.js';

const formatYamlConfigValue = (key: ConfigKey, value: string | null): string => {
  if (key === 'version') {
    return '1';
  }

  return value === null ? 'null' : JSON.stringify(value);
};

export const modifyYamlContent = (
  content: string,
  key: ConfigKey,
  value: string | null
): string => {
  const normalized = stripUtf8Bom(content);
  const document = YAML.parseDocument(normalized);
  const node = document.getIn(key.split('.'), true);

  // Replace only the scalar's source range. Line matching can hit nested keys
  // or leave the continuation lines of a block scalar behind.
  if (document.errors.length > 0 || !YAML.isScalar(node) || !node.range) {
    return '';
  }

  const [start, end] = node.range;
  const originalValue = normalized.slice(start, end);
  const trailingNewline = /\r?\n$/.exec(originalValue)?.[0] ?? '';
  const bom = content.startsWith('\uFEFF') ? '\uFEFF' : '';
  const prefix = normalized.slice(0, start);
  const suffix = normalized.slice(end);

  return (
    bom +
    prefix +
    (prefix.endsWith(':') ? ' ' : '') +
    formatYamlConfigValue(key, value) +
    trailingNewline +
    (suffix.startsWith('#') ? ' ' : '') +
    suffix
  );
};

export const serializeConfig = (config: ZaoWuConfig, filePath: string): string => {
  const extension = path.extname(filePath).toLowerCase();

  if (extension === '.json' || path.basename(filePath) === '.zaowurc') {
    return `${JSON.stringify(config, null, 2)}\n`;
  }

  return [
    'version: 1',
    ...YAML_CONFIG_LAYOUT.flatMap(({ section, entries }) => [
      '',
      `${section}:`,
      ...entries.map(
        ({ key, yamlKey }) =>
          `  ${yamlKey}: ${formatYamlConfigValue(key, CONFIG_KEY_DESCRIPTORS[key].get(config))}`
      ),
    ]),
    '',
  ].join('\n');
};

export const getDefaultConfigContent = (filePath = 'zw.yml'): string =>
  serializeConfig(createDefaultConfig(), filePath);

import { YAML_CONFIG_LAYOUT } from './values.js';

const KNOWN_CONFIG_KEYS: Record<string, readonly string[] | null> = {
  version: null,
  ...Object.fromEntries(
    YAML_CONFIG_LAYOUT.map(({ section, entries }) => [
      section,
      entries.map((entry) => entry.yamlKey),
    ])
  ),
};

export const collectUnknownConfigKeys = (parsed: Record<string, unknown>): string[] => {
  const unknownKeys: string[] = [];

  for (const [key, value] of Object.entries(parsed)) {
    if (!Object.hasOwn(KNOWN_CONFIG_KEYS, key)) {
      unknownKeys.push(key);
      continue;
    }

    const allowedSubKeys = KNOWN_CONFIG_KEYS[key];

    if (allowedSubKeys && value && typeof value === 'object' && !Array.isArray(value)) {
      for (const subKey of Object.keys(value as Record<string, unknown>)) {
        if (!allowedSubKeys.includes(subKey)) {
          unknownKeys.push(`${key}.${subKey}`);
        }
      }
    }
  }

  return unknownKeys;
};

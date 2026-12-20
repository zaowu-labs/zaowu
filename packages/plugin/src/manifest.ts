import type { PluginValidationResult, PluginSourceManifest } from './contracts.js';
import { PLUGIN_ID_PATTERN } from './paths.js';

const SUPPORTED_PLUGIN_SCHEMA_VERSION = 1;

const reportUnknownFields = (
  value: object,
  fields: readonly string[],
  label: string,
  errors: string[]
): void => {
  for (const key of Object.keys(value)) {
    if (!fields.includes(key)) errors.push(`${label} field \`${key}\` is not supported.`);
  }
};

export const validateSourceManifest = (value: unknown): PluginValidationResult['errors'] => {
  const errors: string[] = [];
  const manifest = value as Partial<PluginSourceManifest>;

  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return ['Manifest must be a JSON object.'];
  }

  reportUnknownFields(
    manifest,
    ['schemaVersion', 'id', 'name', 'version', 'commands'],
    'Manifest',
    errors
  );

  if (typeof manifest.id !== 'string' || !PLUGIN_ID_PATTERN.test(manifest.id)) {
    errors.push('Manifest `id` must be a valid plugin id.');
  }

  if (
    manifest.schemaVersion !== undefined &&
    manifest.schemaVersion !== SUPPORTED_PLUGIN_SCHEMA_VERSION
  ) {
    errors.push(
      `Manifest \`schemaVersion\` must be ${SUPPORTED_PLUGIN_SCHEMA_VERSION} when provided.`
    );
  }

  if (manifest.name !== undefined && typeof manifest.name !== 'string') {
    errors.push('Manifest `name` must be a string when provided.');
  } else if (manifest.name === '')
    errors.push('Manifest `name` must include at least one character.');

  if (manifest.version !== undefined && typeof manifest.version !== 'string') {
    errors.push('Manifest `version` must be a string when provided.');
  } else if (manifest.version === '')
    errors.push('Manifest `version` must include at least one character.');

  if (manifest.commands !== undefined) {
    if (!Array.isArray(manifest.commands)) {
      errors.push('Manifest `commands` must be an array when provided.');
    } else {
      const commandNames = new Set<string>();

      manifest.commands.forEach((command, index) => {
        if (!command || typeof command !== 'object' || Array.isArray(command)) {
          errors.push(`Command at index ${index} must be an object.`);
          return;
        }

        reportUnknownFields(command, ['name', 'summary'], `Command at index ${index}`, errors);
        if (typeof command.name !== 'string' || !PLUGIN_ID_PATTERN.test(command.name)) {
          errors.push(`Command at index ${index} has an invalid name.`);
        } else if (commandNames.has(command.name)) {
          errors.push(`Command \`${command.name}\` is duplicated.`);
        } else {
          commandNames.add(command.name);
        }

        if (command.summary !== undefined && typeof command.summary !== 'string') {
          errors.push(`Command \`${command.name ?? index}\` summary must be a string.`);
        }
      });
    }
  }

  return errors;
};

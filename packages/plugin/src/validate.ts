import type { PluginValidationResult, PluginSourceManifest } from './contracts.js';
import { getManifestPath, isPathLike, assertPluginId } from './paths.js';
import path from 'node:path';
import { readJson } from './read.js';
import { validateSourceManifest } from './manifest.js';
import { ZaoWuError } from '@zaowu-labs/core';

export const validatePluginSource = async (
  target: string,
  options: { cwd?: string } = {}
): Promise<PluginValidationResult> => {
  const manifestPath = await getManifestPath(path.resolve(options.cwd ?? process.cwd(), target));

  if (!manifestPath) {
    if (manifestPath === undefined && !isPathLike(target)) {
      assertPluginId(target);

      return {
        schemaVersion: 1,
        status: 'warning',
        target,
        warnings: ['No local manifest was read; target was treated as a plugin id.'],
        errors: [],
      };
    }

    return {
      schemaVersion: 1,
      status: 'warning',
      target,
      warnings: [],
      errors: ['No `zaowu.plugin.json` or `plugin.json` manifest was found.'],
    };
  }

  try {
    const manifest = (await readJson(manifestPath)) as PluginSourceManifest;
    const errors = validateSourceManifest(manifest);

    return {
      schemaVersion: 1,
      status: errors.length > 0 ? 'warning' : 'ok',
      target,
      manifestPath,
      ...(errors.length === 0 ? { manifest } : {}),
      warnings: [],
      errors,
    };
  } catch (error) {
    return {
      schemaVersion: 1,
      status: 'warning',
      target,
      manifestPath,
      warnings: [],
      errors: [
        error instanceof ZaoWuError
          ? `${error.message} ${error.why ?? ''} ${error.fix ?? ''}`
          : 'Manifest JSON could not be parsed.',
      ],
    };
  }
};

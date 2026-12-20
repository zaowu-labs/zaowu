import type { PluginChangeResult, PluginManifest } from './contracts.js';
import {
  assertPluginId,
  getPluginDir,
  isPathLike,
  getPluginPath,
  assertSafePluginDir,
} from './paths.js';
import { validatePluginSource } from './validate.js';
import path from 'node:path';
import { ZaoWuError, writeTextFileExclusive } from '@zaowu-labs/core';
import { mkdir } from 'node:fs/promises';

export const installPlugin = async (
  id: string,
  options: { cwd?: string; source?: string; yes?: boolean; installedAt?: string } = {}
): Promise<PluginChangeResult> => {
  assertPluginId(id);

  const cwd = options.cwd ?? process.cwd();
  const pluginDir = getPluginDir(cwd);
  const requestedSource = options.source ?? id;
  const sourceValidation =
    options.source !== undefined || isPathLike(requestedSource)
      ? await validatePluginSource(requestedSource, { cwd })
      : null;
  const source = sourceValidation?.manifestPath
    ? path.resolve(cwd, requestedSource)
    : requestedSource;
  const pluginPath = getPluginPath(pluginDir, id);

  await assertSafePluginDir(cwd, pluginDir);

  if (sourceValidation?.errors.length) {
    throw new ZaoWuError({
      code: 'PLUGIN_SOURCE_INVALID',
      message: 'Plugin source is invalid.',
      why: sourceValidation.errors.join(' '),
      fix: 'Fix the plugin manifest, then run `zw plugin validate <path>` again.',
    });
  }

  if (sourceValidation?.manifest?.id && sourceValidation.manifest.id !== id) {
    throw new ZaoWuError({
      code: 'PLUGIN_SOURCE_ID_MISMATCH',
      message: 'Plugin source id does not match install id.',
      why: `The source manifest id is \`${sourceValidation.manifest.id}\`, but the requested install id is \`${id}\`.`,
      fix: `Run \`zw plugin install ${sourceValidation.manifest.id} --source ${source}\` or update the manifest.`,
    });
  }

  const plugin: PluginManifest = {
    id,
    source,
    installedAt: options.yes ? (options.installedAt ?? new Date().toISOString()) : null,
  };

  if (options.yes) {
    await mkdir(pluginDir, { recursive: true });
    await assertSafePluginDir(cwd, pluginDir);

    // No pre-existence check here: the exclusive `wx` write is the single
    // authoritative guard, so there is no check-to-write race window.
    await writeTextFileExclusive(pluginPath, `${JSON.stringify(plugin, null, 2)}\n`, {
      exists: {
        code: 'PLUGIN_ALREADY_INSTALLED',
        message: 'Plugin is already installed.',
        why: `ZaoWu will not silently overwrite \`${pluginPath}\`.`,
        fix: 'Remove the plugin first with `zw plugin remove <id> --yes`, then install it again.',
      },
      failed: {
        code: 'PLUGIN_WRITE_FAILED',
        message: 'Could not write plugin manifest.',
        why: `ZaoWu tried to write \`${pluginPath}\`, but the file system rejected the write.`,
        fix: 'Check the plugin directory permissions, then run the command again.',
      },
    });
  }

  return {
    schemaVersion: 1,
    status: options.yes ? 'ok' : 'preview',
    pluginDir,
    plugin,
    wroteFile: Boolean(options.yes),
  };
};

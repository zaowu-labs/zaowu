import type { PluginListResult, PluginManifest } from './contracts.js';
import { getPluginDir, assertSafePluginDir, PLUGIN_ID_PATTERN } from './paths.js';
import { readdir, lstat } from 'node:fs/promises';
import { ZaoWuError } from '@zaowu-labs/core';
import path from 'node:path';
import { readJson } from './read.js';

export const listPlugins = async (options: { cwd?: string } = {}): Promise<PluginListResult> => {
  const cwd = options.cwd ?? process.cwd();
  const pluginDir = getPluginDir(cwd);
  let entries: string[] = [];

  await assertSafePluginDir(cwd, pluginDir);

  try {
    entries = await readdir(pluginDir);
  } catch (error) {
    if ((error as { code?: string }).code !== 'ENOENT')
      throw new ZaoWuError({
        code: 'PLUGIN_READ_FAILED',
        message: 'Could not list plugin manifests.',
        why: 'The plugin directory could not be read.',
        fix: 'Check the plugin directory permissions, then try again.',
      });
    return {
      schemaVersion: 1,
      status: 'ok',
      pluginDir,
      plugins: [],
    };
  }

  const plugins: PluginManifest[] = [];

  for (const entry of entries.filter((name) => name.endsWith('.json'))) {
    try {
      // readJson strips a UTF-8 BOM, matching how validate reads manifests.
      const id = path.basename(entry, '.json');
      const info = await lstat(path.join(pluginDir, entry));
      if (!info.isFile() || info.isSymbolicLink()) throw new Error('Unsafe installed manifest');
      const manifest = (await readJson(
        path.join(pluginDir, entry)
      )) as Partial<PluginManifest> | null;
      if (
        !manifest ||
        Array.isArray(manifest) ||
        !PLUGIN_ID_PATTERN.test(id) ||
        manifest.id !== id ||
        typeof manifest.source !== 'string' ||
        !manifest.source.trim() ||
        !(manifest.installedAt === null || typeof manifest.installedAt === 'string')
      )
        throw new Error('Invalid installed manifest');
      plugins.push({ id, source: manifest.source, installedAt: manifest.installedAt });
    } catch {
      plugins.push({
        id: path.basename(entry, '.json'),
        source: 'unreadable',
        installedAt: null,
      });
    }
  }

  return {
    schemaVersion: 1,
    status: 'ok',
    pluginDir,
    plugins,
  };
};

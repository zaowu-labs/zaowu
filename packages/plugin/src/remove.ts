import type { PluginChangeResult, PluginManifest } from './contracts.js';
import { assertPluginId, getPluginDir, getPluginPath, assertSafePluginDir } from './paths.js';
import { getPluginTargetSubjects } from './fingerprint.js';
import { ZaoWuError } from '@zaowu-labs/core';
import { rm } from 'node:fs/promises';

export const removePlugin = async (
  id: string,
  options: { cwd?: string; yes?: boolean; expectedTargetSubjects?: readonly string[] } = {}
): Promise<PluginChangeResult> => {
  assertPluginId(id);

  const cwd = options.cwd ?? process.cwd();
  const pluginDir = getPluginDir(cwd);
  const pluginPath = getPluginPath(pluginDir, id);
  const plugin: PluginManifest = {
    id,
    source: id,
    installedAt: null,
  };

  await assertSafePluginDir(cwd, pluginDir);

  if (options.yes) {
    const subjects = await getPluginTargetSubjects(id, { cwd });
    if (
      options.expectedTargetSubjects &&
      (options.expectedTargetSubjects.length !== subjects.length ||
        options.expectedTargetSubjects.some((value, index) => subjects[index] !== value))
    )
      throw new ZaoWuError({
        code: 'OPERATION_PLAN_MISMATCH',
        message: 'Plugin manifest changed after plan verification.',
        why: 'The manifest selected for removal no longer matches the confirmed content. No file was removed.',
        fix: 'Inspect the current manifest, preview again, and confirm the new fingerprint.',
      });
    if (subjects.includes('target-state:missing')) {
      throw new ZaoWuError({
        code: 'PLUGIN_NOT_INSTALLED',
        message: 'Plugin is not installed.',
        why: `ZaoWu could not find \`${pluginPath}\`.`,
        fix: 'Run `zw plugin list` to see installed plugin manifests.',
      });
    }

    try {
      await rm(pluginPath);
    } catch {
      throw new ZaoWuError({
        code: 'PLUGIN_WRITE_FAILED',
        message: 'Could not remove plugin manifest.',
        why: 'The file system rejected removal of the confirmed plugin manifest.',
        fix: 'Check plugin directory permissions and whether another program is using the file, then preview again.',
      });
    }
  }

  return {
    schemaVersion: 1,
    status: options.yes ? 'ok' : 'preview',
    pluginDir,
    plugin,
    wroteFile: false,
    removedFile: Boolean(options.yes),
  };
};

import { assertPluginId, getPluginDir, getPluginPath, assertSafePluginDir } from './paths.js';
import { lstat } from 'node:fs/promises';
import { ZaoWuError } from '@zaowu-labs/core';
import { readPluginFile } from './read.js';
import { createHash } from 'node:crypto';

export const getPluginTargetSubjects = async (
  id: string,
  options: { cwd?: string } = {}
): Promise<string[]> => {
  assertPluginId(id);
  const cwd = options.cwd ?? process.cwd();
  const pluginDir = getPluginDir(cwd);
  const filePath = getPluginPath(pluginDir, id);
  await assertSafePluginDir(cwd, pluginDir);
  try {
    const info = await lstat(filePath);
    if (!info.isFile() || info.isSymbolicLink())
      throw new ZaoWuError({
        code: 'PLUGIN_PATH_UNSAFE',
        message: 'Plugin manifest path is unsafe.',
        why: 'Installed plugin manifests must be regular files, not links or directories.',
        fix: 'Inspect the plugin path and replace it with a regular local manifest.',
      });
    const buffer = await readPluginFile(filePath);
    return [
      'target-state:exists',
      `target-content-sha256:${createHash('sha256').update(buffer).digest('hex')}`,
      `target-content-length:${buffer.toString('utf8').length}`,
    ];
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return ['target-state:missing'];
    throw error;
  }
};

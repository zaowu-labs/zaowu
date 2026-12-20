import path from 'node:path';
import { ZaoWuError } from '@zaowu-labs/core';
import { lstat, realpath, stat } from 'node:fs/promises';

export const PLUGIN_ID_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;

export const getPluginDir = (cwd: string): string => path.resolve(cwd, '.zaowu', 'plugins');

const normalizeComparisonPath = (value: string): string => {
  const resolved = path.resolve(value);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
};

const throwUnsafePluginPath = (pluginDir: string): never => {
  throw new ZaoWuError({
    code: 'PLUGIN_PATH_UNSAFE',
    message: 'Plugin directory is unsafe.',
    why: `The plugin directory \`${pluginDir}\` is redirected through a symbolic link or junction.`,
    fix: 'Replace the linked `.zaowu` or `.zaowu/plugins` directory with a real directory inside the project.',
  });
};

const rethrowUnlessMissing = (error: unknown): void => {
  if (error instanceof ZaoWuError) {
    throw error;
  }

  if ((error as { code?: string }).code !== 'ENOENT') {
    throw error;
  }
};

export const assertSafePluginDir = async (cwd: string, pluginDir: string): Promise<void> => {
  const resolvedCwd = path.resolve(cwd);
  const zaowuDir = path.join(resolvedCwd, '.zaowu');

  for (const candidate of [zaowuDir, pluginDir]) {
    try {
      if ((await lstat(candidate)).isSymbolicLink()) {
        throwUnsafePluginPath(pluginDir);
      }
    } catch (error) {
      rethrowUnlessMissing(error);
    }
  }

  try {
    const [realCwd, realPluginDir] = await Promise.all([
      realpath(resolvedCwd),
      realpath(pluginDir),
    ]);
    const expectedPluginDir = path.join(realCwd, '.zaowu', 'plugins');

    if (normalizeComparisonPath(realPluginDir) !== normalizeComparisonPath(expectedPluginDir)) {
      throwUnsafePluginPath(pluginDir);
    }
  } catch (error) {
    rethrowUnlessMissing(error);
  }
};

export const assertPluginId = (id: string): void => {
  if (!PLUGIN_ID_PATTERN.test(id)) {
    throw new ZaoWuError({
      code: 'PLUGIN_ID_INVALID',
      message: 'Plugin id is invalid.',
      why: 'Plugin ids must start with a lowercase letter or number and may contain lowercase letters, numbers, dots, underscores, and dashes.',
      fix: 'Use an id like `readme-gen` or `team.tools`.',
    });
  }
};

export const getPluginPath = (pluginDir: string, id: string): string =>
  path.join(pluginDir, `${id}.json`);

export const isPathLike = (target: string): boolean =>
  target.includes('/') || target.includes('\\') || target.endsWith('.json') || target === '.';

export const getManifestPath = async (target: string): Promise<string | null | undefined> => {
  try {
    const info = await stat(target);

    if (info.isDirectory()) {
      const candidates = [path.join(target, 'zaowu.plugin.json'), path.join(target, 'plugin.json')];

      for (const candidate of candidates) {
        try {
          if ((await stat(candidate)).isFile()) {
            return candidate;
          }
        } catch (error) {
          rethrowUnlessMissing(error);
        }
      }

      return null;
    }

    return info.isFile() ? target : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw new ZaoWuError({
      code: 'PLUGIN_READ_FAILED',
      message: 'Could not inspect plugin source.',
      why: `The file system could not resolve \`${target}\` or its manifest.`,
      fix: 'Check that the source is accessible and the parent directories can be read.',
    });
  }
};

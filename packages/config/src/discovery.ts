import { lstat } from 'node:fs/promises';
import { ZaoWuError, readBoundedFile } from '@zaowu-labs/core';
import os from 'node:os';
import path from 'node:path';
import {
  type ZaoWuConfig,
  type FindConfigFileOptions,
  CONFIG_FILE_NAMES,
  type LoadedConfig,
} from './contracts.js';
import { readConfigLayer } from './parse.js';
import { MAX_CONFIG_BYTES } from './write.js';
import { isUtf8 } from 'node:buffer';

export const isConfigCandidate = async (filePath: string): Promise<boolean> => {
  try {
    const entry = await lstat(filePath);
    // Select a local link even when its destination is missing. The bounded
    // file read reports the error before callers can fall back to a parent.
    return entry.isFile() || entry.isSymbolicLink();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw new ZaoWuError({
      code: 'CONFIG_PARSE_FAILED',
      message: 'Could not inspect ZaoWu config.',
      why: `The configuration path \`${filePath}\` is inaccessible.`,
      fix: 'Check the directory permissions before reading or editing the config.',
    });
  }
};

export const getGlobalConfigPath = (): string => {
  const home = os.homedir();
  if (process.platform === 'win32') {
    return path.join(
      process.env.APPDATA || path.join(home, 'AppData', 'Roaming'),
      'zaowu',
      'config.yml'
    );
  }
  return path.join(home, '.config', 'zaowu', 'config.yml');
};

export const readGlobalLayer = async (
  warnings?: string[],
  onRead?: (path: string) => void
): Promise<ZaoWuConfig | null> => {
  const globalPath = getGlobalConfigPath();
  if (await isConfigCandidate(globalPath)) {
    const loaded = await loadConfig(globalPath);
    onRead?.(globalPath);
    return readConfigLayer(loaded, { warnings });
  }
  return null;
};

export const loadGlobalConfig = (): Promise<ZaoWuConfig | null> => readGlobalLayer();

export const findConfigFile = async (
  options: FindConfigFileOptions = {}
): Promise<string | null> => {
  const names = options.names ?? CONFIG_FILE_NAMES;
  let currentDirectory = path.resolve(options.cwd ?? process.cwd());

  while (true) {
    for (const name of names) {
      const candidate = path.join(currentDirectory, name);

      if (await isConfigCandidate(candidate)) {
        return candidate;
      }
    }

    const parentDirectory = path.dirname(currentDirectory);

    if (parentDirectory === currentDirectory) {
      return null;
    }

    currentDirectory = parentDirectory;
  }
};

export const loadConfig = async (filePath: string): Promise<LoadedConfig> => {
  const resolvedPath = path.resolve(filePath);
  const bytes = await readBoundedFile(resolvedPath, MAX_CONFIG_BYTES, {
    failed: {
      code: 'CONFIG_PARSE_FAILED',
      message: 'Could not read ZaoWu config.',
      why: `The configuration at \`${resolvedPath}\` is not a readable regular file.`,
      fix: 'Check the path and file permissions.',
    },
    tooLarge: {
      code: 'CONFIG_PARSE_FAILED',
      message: 'ZaoWu config is too large.',
      why: 'Configuration files are limited to one MiB.',
      fix: 'Reduce the config file to project preferences and move large data to separate files.',
    },
  });
  if (!isUtf8(bytes)) {
    throw new ZaoWuError({
      code: 'CONFIG_PARSE_FAILED',
      message: 'Could not read ZaoWu config as UTF-8.',
      why: `The configuration at \`${resolvedPath}\` contains invalid UTF-8 bytes.`,
      fix: 'Save the config file as UTF-8 and retry.',
    });
  }

  return {
    filePath: resolvedPath,
    content: bytes.toString('utf8'),
  };
};

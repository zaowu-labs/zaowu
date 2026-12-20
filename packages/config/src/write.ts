import { randomUUID } from 'node:crypto';
import { link, lstat, mkdir, open, realpath, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { readBoundedFile, ZaoWuError } from '@zaowu-labs/core';

export const MAX_CONFIG_BYTES = 1024 * 1024;

const changedConfig = (): ZaoWuError =>
  new ZaoWuError({
    code: 'OPERATION_PLAN_MISMATCH',
    message: 'Config changed after plan verification.',
    why: 'The configuration path or content no longer matches the state authorized by the operation plan. The existing file was preserved.',
    fix: 'Run the preview again, review the current content, and confirm its new fingerprint.',
  });

export interface ConfigTarget {
  path: string;
  physicalPath: string;
}

// A global configuration may not have a parent directory yet. Resolve the
// longest existing ancestor without creating anything during preview.
const physicalPath = async (file: string): Promise<string> => {
  let parent = path.dirname(file);
  for (;;) {
    try {
      return path.join(await realpath(parent), path.relative(parent, file));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || parent === path.dirname(parent))
        throw writeFailed(file);
      parent = path.dirname(parent);
    }
  }
};
export const configTarget = async (
  file: string,
  options: ConfigWriteOptions
): Promise<ConfigTarget> => {
  const target = Object.freeze({
    path: path.resolve(file),
    physicalPath: await physicalPath(path.resolve(file)),
  });
  const expected = options.expectedTarget;
  if (expected && (target.path !== expected.path || target.physicalPath !== expected.physicalPath))
    throw changedConfig();
  options.onTarget?.(target);
  return target;
};

export interface ConfigWriteOptions {
  cwd?: string;
  expectedTarget?: ConfigTarget;
  onTarget?: (target: ConfigTarget) => void;
  yes?: boolean;
  expectedContent?: string;
  expectedInputContent?: string | null;
  /** Record a global config that contributed inherited preferences. */
  onPreferenceRead?: (path: string) => void;
  /** Capture the exact source used to prepare a confirmation plan. */
  onInput?: (content: string | null) => void;
}

/**
 * Collect the exact inputs to one edit. Keep the original and proposed bytes
 * private to this invocation, and re-run discovery with both identities pinned.
 */
export const prepareConfigWrite = async <T extends { content: string; filePath: string }>(
  run: (options: ConfigWriteOptions) => Promise<T>
) => {
  const preferenceReads: string[] = [];
  let target: ConfigTarget | undefined;
  let original: string | null | undefined;
  const preview = await run({
    onTarget: (value) => {
      target = value;
    },
    onInput: (value) => {
      original = value;
    },
    onPreferenceRead: (file) => preferenceReads.push(file),
  });
  if (!target || original === undefined || path.resolve(preview.filePath) !== target.path)
    throw changedConfig();
  const expected = {
    expectedContent: preview.content,
    expectedInputContent: original,
    expectedTarget: target,
  };
  return {
    preview,
    preferenceReads,
    inputContent: original,
    physicalPath: target.physicalPath,
    confirm: () => run({ ...expected, yes: true }),
  };
};

export const assertExpectedConfigContent = (
  content: string | null,
  expected?: string | null
): void => {
  if (expected !== undefined && expected !== content) throw changedConfig();
};

const writeFailed = (filePath: string): ZaoWuError =>
  new ZaoWuError({
    code: 'CONFIG_WRITE_FAILED',
    message: 'Could not write ZaoWu config.',
    why: `ZaoWu could not safely replace \`${filePath}\` as a regular configuration file.`,
    fix: 'Check directory permissions and available disk space. Replace symbolic links with a regular config file, then preview again.',
  });

/** Complete-file replacement with a final content check and create-only handling. */
export const replaceConfigFile = async (
  filePath: string,
  content: string,
  original: string | null,
  target?: ConfigTarget
): Promise<void> => {
  if (target) filePath = target.physicalPath;
  const temporary = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${randomUUID()}.tmp`
  );
  let created = false;
  const assertCurrent = async () => {
    if (target && (await physicalPath(target.path)) !== filePath) throw changedConfig();
    try {
      const info = await lstat(filePath);
      if (!info.isFile() || info.isSymbolicLink()) throw writeFailed(filePath);
      if (original === null) throw changedConfig();
      const current = await readBoundedFile(filePath, MAX_CONFIG_BYTES, {
        failed: writeFailed(filePath),
        tooLarge: changedConfig(),
      });
      if (!current.equals(Buffer.from(original, 'utf8'))) throw changedConfig();
      return info;
    } catch (error) {
      if ((error as { code?: string }).code !== 'ENOENT') throw error;
      if (original !== null) throw changedConfig();
      return undefined;
    }
  };
  try {
    await mkdir(path.dirname(filePath), { recursive: true });
    const current = await assertCurrent();
    const file = await open(temporary, 'wx', current ? current.mode & 0o777 : 0o600);
    created = true;
    try {
      if (current) await file.chmod(current.mode & 0o777);
      await file.writeFile(content, 'utf8');
      await file.sync();
    } finally {
      await file.close();
    }
    await assertCurrent();
    if (original === null) {
      try {
        await link(temporary, filePath);
      } catch (error) {
        if ((error as { code?: string }).code === 'EEXIST') throw changedConfig();
        throw error;
      }
    } else await rename(temporary, filePath);
  } catch (error) {
    if (error instanceof ZaoWuError) throw error;
    throw writeFailed(filePath);
  } finally {
    if (created) await unlink(temporary).catch(() => {});
  }
};

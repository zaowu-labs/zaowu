import { ZaoWuError } from '@zaowu-labs/core';
import type { DevCommandRunner } from './contracts.js';

/**
 * Shared `git` invocation wrapper for the dev domain. Maps any runner failure
 * to the stable GIT_COMMAND_FAILED error so callers never leak raw exceptions.
 */
export const runGit = (
  commandRunner: DevCommandRunner,
  args: readonly string[],
  cwd?: string,
  io?: { input?: string; maxBuffer?: number }
): string => {
  try {
    const safeArgs = [...args];
    if (args[0] === 'diff') {
      const end = args.indexOf('--');
      safeArgs.splice(
        end < 0 ? args.length : end,
        0,
        ...['--no-ext-diff', '--no-textconv', '--no-color', '--no-relative'].filter(
          (flag) => !args.includes(flag)
        )
      );
    }
    return commandRunner('git', safeArgs, {
      cwd,
      env: {
        ...process.env,
        LC_ALL: 'C',
        GIT_OPTIONAL_LOCKS: '0',
        ...(['diff', 'ls-files', 'cat-file', 'ls-tree', 'rev-parse', 'merge-base'].includes(args[0])
          ? { GIT_NO_LAZY_FETCH: '1' }
          : {}),
      },
      timeout: 10_000,
      ...io,
    });
  } catch (error) {
    if (
      ['diff', 'ls-files', 'cat-file', 'ls-tree'].includes(args[0]) &&
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'ENOBUFS'
    ) {
      const limit = io?.maxBuffer ?? 1024 * 1024;
      throw new ZaoWuError({
        code: 'GIT_COMMAND_FAILED',
        message: 'Git output exceeds the read limit.',
        why:
          'The output of git ' +
          args[0] +
          ' exceeded ' +
          limit +
          ' bytes. The review cannot use a partial result.',
        fix: 'Review a smaller set of staged files. Exclude generated output or run without --impact for a patch-only check.',
      });
    }
    throw new ZaoWuError({
      code: 'GIT_COMMAND_FAILED',
      message: 'Git command failed.',
      why: `ZaoWu tried to run \`git ${args.join(' ')}\`, but Git returned an error.`,
      fix: 'Run this command inside a Git repository and make sure Git is available on PATH. For large changes, stage a smaller set of files.',
    });
  }
};

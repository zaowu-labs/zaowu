import type { DevCommandRunner } from './contracts.js';
import { runGit } from './git.js';
import { ZaoWuError } from '@zaowu-labs/core';
import {
  inspectNewTargetPaths,
  indexSpellings,
  foldedPath,
  existingAlias,
  type CollisionBudget,
  maxCollisionBytes,
  maxCollisionEntries,
  hashCollisionPath,
} from './collisions.js';
import path from 'node:path';

export interface ResetTarget {
  commit: string;
  ahead: number;
  collisions: Map<string, string>;
}

export const readBranch = (runner: DevCommandRunner, cwd?: string): string => {
  const ref = runGit(runner, ['symbolic-ref', '--quiet', 'HEAD'], cwd).trim();
  const prefix = 'refs/heads/';
  if (!ref.startsWith(prefix) || ref.length === prefix.length) {
    throw new ZaoWuError({
      code: 'GIT_COMMAND_FAILED',
      message: 'Could not determine current branch.',
      why: 'Git did not report a local branch reference for HEAD.',
      fix: 'Switch to a local branch and try again.',
    });
  }
  return ref.slice(prefix.length);
};

export const readResetTarget = (
  runner: DevCommandRunner,
  branch: string,
  cwd?: string
): ResetTarget | undefined => {
  const reference = `refs/remotes/origin/${branch}`;
  let commit: string;
  try {
    commit = runGit(runner, ['rev-parse', '--verify', reference], cwd).trim();
  } catch {
    // A first sync can preview before origin has been fetched locally.
    return undefined;
  }

  const count = runGit(runner, ['rev-list', '--count', `${commit}..HEAD`], cwd).trim();
  const ahead = Number(count);
  if (!/^\d+$/.test(count) || !Number.isSafeInteger(ahead)) {
    throw new ZaoWuError({
      code: 'GIT_COMMAND_FAILED',
      message: 'Could not determine local commit discard risk.',
      why: 'Git did not return a valid commit count for the origin reset target.',
      fix: 'Check the origin branch history before retrying synchronization.',
    });
  }

  // Omitting --exclude-standard includes ignored paths too. Hard reset can
  // delete either kind when it needs to write a tracked path in their place.
  const untracked = runGit(
    runner,
    ['ls-files', '--full-name', '--others', '--directory', '-z', '--', ':/'],
    cwd
  )
    .split('\0')
    .filter(Boolean);
  const collisions = new Map<string, string>();
  // Git excludes FIFOs and sockets from --others. Check the actual components
  // of newly written target paths without following links or opening devices.
  const newTargetPaths = runGit(
    runner,
    [
      'diff-index',
      '--cached',
      '--name-only',
      '--no-renames',
      '--diff-filter=DT',
      '-z',
      commit,
      '--',
      ':/',
    ],
    cwd
  )
    .split('\0')
    .filter(Boolean);
  if (untracked.length === 0 && newTargetPaths.length === 0) return { commit, ahead, collisions };
  const root = runGit(runner, ['rev-parse', '--show-toplevel'], cwd).replace(/\n$/, '');
  inspectNewTargetPaths(root, newTargetPaths);
  if (untracked.length === 0) return { commit, ahead, collisions };

  const targetFiles = runGit(
    runner,
    ['ls-tree', '--full-tree', '-r', '--name-only', '-z', commit],
    cwd
  )
    .split('\0')
    .filter(Boolean);
  const files = new Set(targetFiles);
  const directories = new Set<string>();
  for (const file of files) {
    for (let i = file.indexOf('/'); i !== -1; i = file.indexOf('/', i + 1)) {
      directories.add(file.slice(0, i));
    }
  }
  const fileSpellings = indexSpellings(files);
  const directorySpellings = indexSpellings(directories);
  const matches = (file: string, spellings: Map<string, string[]>): boolean =>
    (spellings.get(foldedPath(file)) ?? []).some(
      (candidate) => file === candidate || existingAlias(root, file, candidate)
    );
  const isDirectory = (file: string) => matches(file, directorySpellings);
  const isFile = (file: string) => matches(file, fileSpellings);
  const overlaps = (file: string): boolean => {
    if (isDirectory(file) || isFile(file)) return true;
    for (let i = file.indexOf('/'); i !== -1; i = file.indexOf('/', i + 1)) {
      if (isFile(file.slice(0, i))) return true;
    }
    return false;
  };
  const paths = new Set<string>();
  for (const entry of untracked) {
    const file = entry.replace(/\/$/, '');
    if (!overlaps(file)) continue;
    if (entry.endsWith('/') && isDirectory(file)) {
      // Git collapses untracked directories. Expand only shared directories
      // so unrelated siblings can survive a reset without discard permission.
      const children = runGit(
        runner,
        ['ls-files', '--full-name', '--others', '-z', '--', `:(top,literal)${file}`],
        cwd
      );
      for (const child of children.split('\0').filter(Boolean)) {
        const childPath = child.replace(/\/$/, '');
        if (overlaps(childPath)) paths.add(childPath);
      }
    } else {
      paths.add(file);
    }
  }

  if (paths.size > 0) {
    const chunk = Buffer.allocUnsafe(64 * 1024);
    const budget: CollisionBudget = { bytes: maxCollisionBytes, entries: maxCollisionEntries };
    for (const file of paths) {
      try {
        collisions.set(file, hashCollisionPath(Buffer.from(path.join(root, file)), chunk, budget));
      } catch (error) {
        if (error instanceof ZaoWuError) throw error;
        throw new ZaoWuError({
          code: 'GIT_COMMAND_FAILED',
          message: 'Could not verify a path that the reset would discard.',
          why: `The obstructing path ${JSON.stringify(file)} could not be read consistently as a regular file, directory, or symbolic link.`,
          fix: 'Back up or move the obstructing path, or check its permissions and retry the preview.',
        });
      }
    }
  }
  return { commit, ahead, collisions };
};

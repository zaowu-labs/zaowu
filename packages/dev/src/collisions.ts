import { ZaoWuError } from '@zaowu-labs/core';
import {
  lstatSync,
  readlinkSync,
  opendirSync,
  openSync,
  constants,
  fstatSync,
  readSync,
  closeSync,
  readdirSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

export const maxCollisionBytes = 64n * 1024n * 1024n;
export const maxCollisionEntries = 4096;
export interface CollisionBudget {
  bytes: bigint;
  entries: number;
}
const collisionLimitError = () =>
  new ZaoWuError({
    code: 'GIT_COMMAND_FAILED',
    message: 'Reset obstruction inspection limit exceeded.',
    why: 'One inspection can verify up to 64 MiB of file contents and 4096 filesystem entries across all obstructions.',
    fix: 'Back up and move the obstructing paths outside the worktree, then preview the sync again.',
  });

// Include directory entries and link destinations without following links or
// reading special files. Hash file contents in chunks and keep only digests.
export const hashCollisionPath = (file: Buffer, chunk: Buffer, budget: CollisionBudget): string => {
  if (budget.entries === 0) throw collisionLimitError();
  budget.entries--;
  const stat = lstatSync(file, { bigint: true });
  const hash = createHash('sha256').update(String(stat.mode)).update('\0');
  if (stat.isSymbolicLink()) {
    hash.update(readlinkSync(file, { encoding: 'buffer' }));
  } else if (stat.isDirectory()) {
    const names: Buffer[] = [];
    // Read incrementally and preserve raw filename bytes via latin1.
    const dir = opendirSync(file, { encoding: 'latin1' });
    try {
      for (let entry = dir.readSync(); entry; entry = dir.readSync()) {
        if (names.length >= budget.entries) throw collisionLimitError();
        names.push(Buffer.from(entry.name, 'latin1'));
      }
    } finally {
      dir.closeSync();
    }
    for (const name of names.sort(Buffer.compare)) {
      const child = Buffer.concat([file, Buffer.from(path.sep), name]);
      hash
        .update(name)
        .update('\0')
        .update(hashCollisionPath(child, chunk, budget));
    }
  } else if (stat.isFile()) {
    if (stat.size > budget.bytes) throw collisionLimitError();
    budget.bytes -= stat.size;
    const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const opened = fstatSync(fd, { bigint: true });
      if (!opened.isFile() || opened.dev !== stat.dev || opened.ino !== stat.ino) {
        throw new Error('File changed while opening it.');
      }
      let total = 0n;
      while (total < stat.size) {
        const count = readSync(
          fd,
          chunk,
          0,
          Math.min(Number(stat.size - total), chunk.length),
          null
        );
        if (count === 0) throw new Error('File changed while reading it.');
        hash.update(chunk.subarray(0, count));
        total += BigInt(count);
      }
    } finally {
      closeSync(fd);
    }
  } else {
    throw new Error('Unsupported filesystem entry.');
  }
  const after = lstatSync(file, { bigint: true });
  if (after.dev !== stat.dev || after.ino !== stat.ino || after.ctimeNs !== stat.ctimeNs) {
    throw new Error('Path changed during inspection.');
  }
  return hash.digest('hex');
};

// Folding locates candidate spellings. Confirm each alias against the existing
// worktree entry so a Git setting cannot override volume behavior.
export const foldedPath = (file: string): string =>
  file.normalize('NFD').toUpperCase().toLowerCase();
export const existingAlias = (root: string, entry: string, candidate: string): boolean => {
  const actual = path.join(root, entry);
  const alternate = path.join(root, candidate);
  try {
    const a = lstatSync(actual, { bigint: true });
    const b = lstatSync(alternate, { bigint: true, throwIfNoEntry: false });
    if (!b || a.dev !== b.dev || a.ino !== b.ino) return false;
    if (a.isDirectory() || a.nlink === 1n) return true;
    // On a case-sensitive volume, distinct hard links can have the same inode.
    const parent = lstatSync(path.dirname(actual), { bigint: true });
    const otherParent = lstatSync(path.dirname(alternate), { bigint: true });
    if (parent.dev !== otherParent.dev || parent.ino !== otherParent.ino) return false;
    if (path.basename(actual) === path.basename(alternate)) return true;
    const names = readdirSync(path.dirname(actual));
    return !(names.includes(path.basename(actual)) && names.includes(path.basename(alternate)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOTDIR') return false;
    throw new ZaoWuError({
      code: 'GIT_COMMAND_FAILED',
      message: 'Could not verify whether two worktree paths refer to the same entry.',
      why: `The filesystem did not provide an identity for ${JSON.stringify(entry)} or ${JSON.stringify(candidate)}.`,
      fix: 'Check the path permissions and run a fresh sync preview.',
    });
  }
};

export const indexSpellings = (paths: Set<string>) => {
  const spellings = new Map<string, string[]>();
  for (const file of paths) {
    const key = foldedPath(file);
    const existing = spellings.get(key);
    if (existing) existing.push(file);
    else spellings.set(key, [file]);
  }
  return spellings;
};

export const inspectNewTargetPaths = (root: string, paths: string[]): void => {
  const knownDirectories = new Set<string>();
  for (const file of paths) {
    let current = root;
    for (const name of file.split('/')) {
      current = path.join(current, name);
      if (knownDirectories.has(current)) continue;
      try {
        const entry = lstatSync(current, { throwIfNoEntry: false });
        if (!entry || entry.isFile() || entry.isSymbolicLink()) break;
        if (!entry.isDirectory()) throw new Error('Special filesystem entry.');
        knownDirectories.add(current);
      } catch {
        throw new ZaoWuError({
          code: 'GIT_COMMAND_FAILED',
          message: 'Could not verify a path that the reset would discard.',
          why: `The reset target encounters an unreadable or special filesystem entry at ${JSON.stringify(path.relative(root, current))}.`,
          fix: 'Back up or move that entry before requesting another sync preview.',
        });
      }
    }
  }
};

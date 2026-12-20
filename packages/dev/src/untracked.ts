import {
  constants,
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  realpathSync,
} from 'node:fs';
import path from 'node:path';
import { ZaoWuError } from '@zaowu-labs/core';
import type { DevCommandRunner } from './contracts.js';
import { runGit } from './git.js';
import type { impactSnapshot } from './impact-snapshot.js';
import { eligible, maxBytes, maxFiles } from './impact-objects.js';

function fail(why: string): never {
  throw new ZaoWuError({
    code: 'GIT_COMMAND_FAILED',
    message: 'Could not include untracked sources.',
    why,
    fix: `Use regular UTF-8 files within the repository and the ${maxFiles}-file, 8 MiB snapshot limits. Retry after edits stop, or omit --include-untracked to list names only.`,
  });
}
// Git for Windows can expand an 8.3 TEMP path while Node's JavaScript
// realpath preserves its short spelling. Resolve both directories with
// the same native Windows lookup before testing their relationship.
const canonicalPath = process.platform === 'win32' ? realpathSync.native : realpathSync;

function readSource(root: string, name: string, remaining: number) {
  const parts = name.split('/');
  if (
    name.includes('\ufffd') ||
    parts.some((part) => !part || part === '.' || part === '..' || /[\\:]/.test(part))
  )
    fail('Git returned an ambiguous path.');
  let target = root;
  for (const part of parts) {
    target = path.join(target, part);
    if (lstatSync(target).isSymbolicLink())
      fail('A source or parent directory is a symbolic link.');
  }
  const stat = lstatSync(target, { bigint: true });
  if (!stat.isFile() || stat.nlink !== 1n) fail('Only regular, single-link files can be read.');
  if (stat.size > BigInt(remaining)) fail('The complete current snapshot exceeds 8 MiB.');
  const check = (now: typeof stat) => {
    if (
      now.dev !== stat.dev ||
      now.ino !== stat.ino ||
      now.nlink !== stat.nlink ||
      now.size !== stat.size ||
      now.mtimeNs !== stat.mtimeNs ||
      now.ctimeNs !== stat.ctimeNs ||
      canonicalPath(target) !== target
    )
      fail('A source changed while it was being read.');
  };
  const fd = openSync(
    target,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
  );
  try {
    check(fstatSync(fd, { bigint: true }));
    const bytes = Buffer.alloc(Number(stat.size));
    for (let offset = 0; offset < bytes.length; ) {
      const n = readSync(fd, bytes, offset, bytes.length - offset, null);
      if (!n) fail('A source ended during the read.');
      offset += n;
    }
    check(fstatSync(fd, { bigint: true }));
    check(lstatSync(target, { bigint: true }));
    if (bytes.includes(0)) fail('An untracked source contains binary data.');
    try {
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      return fail('An untracked source is not valid UTF-8.');
    }
  } finally {
    closeSync(fd);
  }
}

// The caller passes only paths reported by Git's nonignored, untracked list.
// Extend the current snapshot. The index baseline must remain unchanged.
export function includeUntracked(
  runner: DevCommandRunner,
  cwd: string,
  names: string[],
  snapshot: ReturnType<typeof impactSnapshot>
) {
  const included = names.filter(eligible);
  const { after, changed } = snapshot;
  if (after.size + included.length > maxFiles)
    fail(`The complete current snapshot exceeds ${maxFiles} files.`);
  if (!included.length) return included;
  const top = runGit(runner, ['rev-parse', '--show-toplevel'], cwd).replace(/\r?\n$/, '');
  try {
    if (!path.isAbsolute(top)) fail('Git did not return the working tree root.');
    const root = canonicalPath(top);
    const relative = path.relative(root, canonicalPath(cwd));
    if (path.isAbsolute(relative) || relative.split(path.sep)[0] === '..')
      fail('The current folder is outside the reported working tree.');
    let remaining = maxBytes;
    for (const content of after.values()) remaining -= Buffer.byteLength(content);
    for (const file of included) {
      if (after.has(file)) fail('The index changed while listing new files.');
      const content = readSource(root, file, remaining);
      remaining -= Buffer.byteLength(content);
      after.set(file, content);
      changed.add(file);
    }
  } catch (error) {
    if (error instanceof ZaoWuError) throw error;
    return fail('A file or parent directory is missing, unreadable or has changed.');
  }
  const current = runGit(
    runner,
    ['ls-files', '--others', '--exclude-standard', '--full-name', '-z', '--', ':/'],
    cwd
  )
    .split('\0')
    .filter(Boolean);
  if (current.length !== names.length || current.some((name, i) => name !== names[i]))
    fail('The untracked file list changed during review.');
  return included;
}

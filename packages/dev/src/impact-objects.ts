import { ZaoWuError } from '@zaowu-labs/core';
import type { DevCommandRunner } from './contracts.js';
import { isConfig } from './impact-layout.js';
import { isManifest } from './impact-packages.js';
import { runGit } from './git.js';

export const maxBytes = 8 * 1024 * 1024;
export const maxFiles = 2048;
export const regular = (mode: string) => /^100(?:644|755)$/.test(mode);
export const eligible = (file: string) =>
  (/\.(?:[cm]?[jt]sx?|py)$/i.test(file) || isManifest(file) || isConfig(file)) &&
  !/(?:^|\/)(?:node_modules|dist|coverage|vendor|\.git|\.next|\.venv|venv|__pycache__)\//.test(
    file
  );
export const unavailable = (why: string): never => {
  throw new ZaoWuError({
    code: 'GIT_COMMAND_FAILED',
    message: 'Could not build a consistent impact snapshot.',
    why,
    fix: `Use at most ${maxFiles} regular JS/TS, Python, package.json and tsconfig.json files and 8 MiB per snapshot, or omit --impact for a patch-only review.`,
  });
};

function checkCount(count: number) {
  if (count > maxFiles) unavailable(`The impact snapshot exceeds ${maxFiles} eligible files.`);
}

export function checkSize(snapshot: Map<string, string>) {
  checkCount(snapshot.size);
  let bytes = 0;
  for (const text of snapshot.values()) bytes += Buffer.byteLength(text);
  if (bytes > maxBytes) unavailable('The impact snapshot exceeds 8 MiB of source content.');
}

export function loadIndex(runner: DevCommandRunner, cwd: string) {
  const entries = new Map<string, string>();
  const listing = runGit(runner, ['ls-files', '--stage', '--full-name', '-z', '--', ':/'], cwd, {
    maxBuffer: maxBytes,
  });
  for (const row of listing.split('\0')) {
    if (!row) continue;
    const meta = /^(\d+) ([a-f0-9]+) ([0-3])\t(.+)$/s.exec(row);
    if (!meta || meta[3] !== '0') return unavailable('Resolve unmerged files first.');
    const [, mode, oid, , file] = meta;
    if (regular(mode) && eligible(file)) entries.set(file, oid);
    checkCount(entries.size);
  }
  return readObjects(runner, cwd, entries);
}

function readObjects(runner: DevCommandRunner, cwd: string, entries: Map<string, string>) {
  const sources = new Map<string, string>();
  if (!entries.size) return { entries, sources };
  const input = [...entries.values()].join('\n') + '\n';
  // Allow framing per path (up to 64 hex digits, type, decimal length and
  // two newlines). Verify the payload independently, even for an empty diff.
  const maxBuffer = maxBytes + 96 * entries.size;
  const output = Buffer.from(runGit(runner, ['cat-file', '--batch'], cwd, { input, maxBuffer }));
  let offset = 0;
  for (const [file, id] of entries) {
    const headerEnd = output.indexOf(10, offset);
    const [oid, type, length] = output.toString('utf8', offset, headerEnd).split(' ');
    const end = headerEnd + 1 + Number(length);
    if (headerEnd < 0 || id !== oid || type !== 'blob' || output[end] !== 10)
      return unavailable('A Git object is missing or not valid UTF-8.');
    const text = output.toString('utf8', headerEnd + 1, end);
    if (text.includes('\0')) return unavailable('A tracked source is binary.');
    sources.set(file, text);
    offset = end + 1;
  }
  if (offset !== output.length) return unavailable('Git did not return complete UTF-8 objects.');
  checkSize(sources);
  return { entries, sources };
}

export function loadTree(runner: DevCommandRunner, cwd: string, commit: string) {
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit))
    return unavailable('An unverified commit was supplied.');
  const listing = runGit(runner, ['ls-tree', '--full-tree', '-r', '-z', commit, '--'], cwd, {
    maxBuffer: maxBytes,
  });
  const entries = new Map<string, string>();
  for (const row of listing.split('\0')) {
    if (!row) continue;
    const match = /^(\d+) (blob|commit) ([a-f0-9]+)\t(.+)$/s.exec(row);
    if (!match) return unavailable('Git returned unexpected tree metadata.');
    const [, mode, type, id, file] = match;
    if (type === 'blob' && regular(mode) && eligible(file)) entries.set(file, id);
    checkCount(entries.size);
  }
  return readObjects(runner, cwd, entries).sources;
}

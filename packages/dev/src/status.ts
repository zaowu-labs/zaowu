import type { DevCommandRunner, DevStatusResult, DevSyncResult } from './contracts.js';
import { runGit } from './git.js';
import { type DevSyncOptions, syncDevRepoInternal } from './sync.js';

const DEV_STATUS_SCHEMA_VERSION = 1;

export const getDevStatus = (
  commandRunner: DevCommandRunner,
  options: { cwd?: string } = {}
): DevStatusResult => {
  const output = runGit(
    commandRunner,
    ['status', '--porcelain=v1', '--branch', '--untracked-files=normal', '-z'],
    options.cwd
  );
  const nulSeparated = output.includes('\0');
  const lines = output.split(nulSeparated ? '\0' : /\r?\n/).filter(Boolean);
  const firstLine = lines[0] ?? '';
  const branch =
    /^##\s+(?:No commits yet on |Initial commit on )?(.+?)(?:\.{3}.+)?$/
      .exec(firstLine)?.[1]
      .replace(/\s+\[.+\]$/, '') ?? 'unknown';
  const ahead = Number.parseInt(/\bahead\s+(\d+)/.exec(firstLine)?.[1] ?? '0', 10) || 0;
  const behind = Number.parseInt(/\bbehind\s+(\d+)/.exec(firstLine)?.[1] ?? '0', 10) || 0;
  const staged: string[] = [];
  const unstaged: string[] = [];
  const untracked: string[] = [];

  const entries = lines.slice(firstLine.startsWith('##') ? 1 : 0);
  for (let index = 0; index < entries.length; index++) {
    const line = entries[index];
    const indexStatus = line[0] ?? ' ';
    const worktreeStatus = line[1] ?? ' ';
    let file = nulSeparated ? line.slice(3) : line.slice(3).trim();
    if (nulSeparated && /[RC]/.test(indexStatus + worktreeStatus)) index++;

    if (!nulSeparated && file.includes(' -> ')) {
      const parts = file.split(' -> ');
      file = parts[parts.length - 1].trim();
    }

    if (!nulSeparated && file.startsWith('"') && file.endsWith('"')) {
      file = file.slice(1, -1);
    }

    if (!file) {
      continue;
    }

    if (indexStatus === '?' && worktreeStatus === '?') {
      untracked.push(file);
      continue;
    }

    if (indexStatus !== ' ') {
      staged.push(file);
    }

    if (worktreeStatus !== ' ') {
      unstaged.push(file);
    }
  }

  return {
    schemaVersion: DEV_STATUS_SCHEMA_VERSION,
    status: 'ok',
    branch,
    clean: staged.length === 0 && unstaged.length === 0 && untracked.length === 0,
    ahead,
    behind,
    staged,
    unstaged,
    untracked,
  };
};

export const syncDevRepo = (
  commandRunner: DevCommandRunner,
  options: DevSyncOptions = {}
): Required<DevSyncResult> => syncDevRepoInternal(commandRunner, options, getDevStatus);

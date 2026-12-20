import type { DevCommandRunner, DevReviewResult } from './contracts.js';
import { runGit } from './git.js';
import {
  checkSize,
  eligible,
  loadIndex,
  loadTree,
  maxBytes,
  regular,
  unavailable,
} from './impact-objects.js';

// Use one Git patch for the two sides of every changed source. This keeps
// unstaged edits out of an index review and never opens a worktree symlink.
export function impactSnapshot(
  runner: DevCommandRunner,
  cwd: string,
  source: DevReviewResult['source']
) {
  const { entries, sources: index } = loadIndex(runner, cwd);
  const before = new Map(index),
    after = new Map(index);
  const changed = new Set<string>();
  const patch = runGit(
    runner,
    [
      'diff',
      ...(source === 'staged' ? ['--cached'] : []),
      '--raw',
      '--patch',
      '-z',
      '--no-renames',
      '--no-abbrev',
      '--unified=10000000',
      '--src-prefix=a/',
      '--dst-prefix=b/',
      '--',
      // Limit full-context patches to the inputs that can affect resolution.
      ...['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs', 'py'].map(
        (suffix) => ':(top,icase)*.' + suffix
      ),
      ':(top)package.json',
      ':(top)*/package.json',
      ':(top)tsconfig.json',
      ':(top)*/tsconfig.json',
      ...[
        'dist',
        'node_modules',
        'coverage',
        'vendor',
        '.next',
        '.venv',
        'venv',
        '__pycache__',
      ].map((dir) => ':(top,exclude,glob)**/' + dir + '/**'),
    ],
    cwd,
    { maxBuffer: 2 * maxBytes + 65536 }
  );
  if (!patch) return { before, after, changed };
  const separator = patch.indexOf('\0\0');
  const records = patch.slice(0, separator).split('\0');
  const sections = patch
    .slice(separator + 2)
    .split(/^diff --git /m)
    .slice(1);
  if (separator < 0 || sections.length * 2 !== records.length)
    return unavailable('Git returned incomplete patch metadata.');
  for (const [i, section] of sections.entries()) {
    const file = records[i * 2 + 1];
    if (!eligible(file)) continue;
    const [oldMode, newMode, oldId, newId, status] = records[i * 2].slice(1).split(' ');
    const staged = source === 'staged';
    if (regular(staged ? newMode : oldMode) && entries.get(file) !== (staged ? newId : oldId))
      return unavailable('The Git index changed while collecting the patch. Run the review again.');
    if (![oldMode, newMode].every((mode) => regular(mode) || mode === '000000'))
      return unavailable('A changed source is not a regular file.');
    const start = section.search(/^@@ /m);
    if (start < 0 && status === 'M' && oldMode !== newMode) continue;
    if (start < 0 && (status === 'M' || section.includes('Binary files ')))
      return unavailable('A source file has no readable text patch.');
    // One side is already available byte-for-byte from the index. Only
    // reconstruct the opposite side. A bare newline is valid context with
    // Git's diff.suppressBlankEmpty enabled.
    const other = staged ? before : after;
    if (!regular(staged ? oldMode : newMode)) other.delete(file);
    else if (start < 0) other.set(file, '');
    else {
      const sign = staged ? '-' : '+';
      const headerEnd = section.indexOf('\n', start);
      const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(
        section.slice(start, headerEnd)
      );
      if (!header || headerEnd < 0) return unavailable('Invalid Git hunk header.');
      const count = Number(header[staged ? 2 : 4] ?? 1);
      if (count > 0 && header[staged ? 1 : 3] !== '1')
        return unavailable('Missing leading source context.');
      let content = '',
        lines = 0,
        selected = false;
      for (let pos = headerEnd + 1; pos < section.length; ) {
        const end = section.indexOf('\n', pos);
        if (end < 0) return unavailable('Incomplete source context.');
        const marker = section[pos];
        if (marker === '\\') {
          if (selected) content = content.slice(0, -1);
        } else {
          if (![' ', '-', '+', '\n'].includes(marker))
            return unavailable('Unexpected gap in source context.');
          selected = marker === sign || marker === ' ' || marker === '\n';
          if (selected) {
            content += marker === '\n' ? '\n' : section.slice(pos + 1, end + 1);
            lines++;
          }
        }
        pos = end + 1;
      }
      if (lines !== count) return unavailable('Incomplete source lines in patch.');
      other.set(file, content);
    }
    changed.add(file);
  }
  checkSize(source === 'staged' ? before : after);
  return { before, after, changed };
}

export function branchSnapshot(
  runner: DevCommandRunner,
  cwd: string,
  range: { mergeBase: string; headCommit: string },
  inspectUnchanged = false
) {
  if (!inspectUnchanged && range.headCommit === range.mergeBase)
    return {
      before: new Map<string, string>(),
      after: new Map<string, string>(),
      changed: new Set<string>(),
    };
  const before = loadTree(runner, cwd, range.mergeBase);
  const after =
    range.mergeBase === range.headCommit
      ? new Map(before)
      : loadTree(runner, cwd, range.headCommit);
  const changed = new Set(
    [...before.keys(), ...after.keys()].filter((file) => before.get(file) !== after.get(file))
  );
  return { before, after, changed };
}

import { expect, it } from 'vitest';
import type { DevCommandRunner } from './contracts.js';
import { maxBytes } from './impact-objects.js';
import { branchSnapshot, impactSnapshot } from './impact-snapshot.js';
import { includeUntracked } from './untracked.js';

const id = 'a'.repeat(64);
const range = { mergeBase: id, headCommit: 'b'.repeat(64) };
function repository(count: number, text = ''): DevCommandRunner {
  const listing = (meta: string) =>
    Array.from({ length: count }, (_, i) => '100644 ' + meta + '\tmod' + i + '.ts\0').join('');
  return (_, [action], options) => {
    if (action === 'ls-tree') return listing('blob ' + id);
    if (action === 'ls-files') return listing(id + ' 0');
    if (action === 'diff') return '';
    if (action === 'cat-file') {
      const output = (id + ' blob ' + Buffer.byteLength(text) + '\n' + text + '\n').repeat(count);
      if (Buffer.byteLength(output) > options!.maxBuffer!)
        throw new Error('Insufficient space for Git batch headers.');
      return output;
    }
    throw new Error('Unexpected operation');
  };
}

it('admits 2048 names at exactly 8 MiB even with SHA-256 batch framing', () => {
  const index = impactSnapshot(repository(2048, '表a'.repeat(1024)), '.', 'working-tree');
  expect(index.before.size).toBe(2048);
  expect(index.after.get('mod2047.ts')).toHaveLength(2048);
  expect(() => includeUntracked(repository(0), '.', ['new.py'], index)).toThrow(
    expect.objectContaining({ why: expect.stringContaining('2048') })
  );
  expect(branchSnapshot(repository(2048), '.', range).after.size).toBe(2048);
});

it('rejects excess UTF-8 bytes even for an unchanged index and repeated Git objects', () => {
  const runner = repository(2, 'é'.repeat(maxBytes / 4) + 'a');
  for (const read of [
    () => impactSnapshot(runner, '.', 'staged'),
    () => branchSnapshot(runner, '.', range),
  ])
    expect(read).toThrow(expect.objectContaining({ why: expect.stringContaining('8 MiB') }));
});

it('stops before reading blobs when the index or committed tree exceeds the path budget', () => {
  const runner = repository(2049);
  for (const read of [
    () => impactSnapshot(runner, '.', 'working-tree'),
    () => branchSnapshot(runner, '.', range),
  ])
    expect(read).toThrow(expect.objectContaining({ why: expect.stringContaining('2048') }));
});

it('counts deleted paths against the baseline even when the index fits', () => {
  const runner = repository(2048);
  expect(() =>
    impactSnapshot(
      (cmd, args, opts) =>
        args[0] === 'diff'
          ? ':100644 000000 abc 000 D\0old.ts\0\0diff --git a/old.ts b/old.ts\ndeleted file mode 100644\n'
          : runner(cmd, args, opts),
      '.',
      'staged'
    )
  ).toThrow(expect.objectContaining({ why: expect.stringContaining('2048') }));
});

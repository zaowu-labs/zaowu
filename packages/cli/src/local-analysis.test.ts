import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, it, expect } from 'vitest';
import { executeCli } from './run.js';
import { runSystemCommand } from './system-command.js';

let cwd: string;
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'zw-local-'));
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});
const invoke = (...args: string[]) => executeCli(args, { cwd });

it('uses the selected Git versions from a subdirectory, without executing project code', async () => {
  const git = (...args: string[]) => runSystemCommand('git', args, { cwd }).trim();
  git('init', '--quiet');
  git('config', 'diff.relative', 'true');
  await mkdir(join(cwd, 'nested'));
  const source = join(cwd, '算法 lib.ts');
  const good = 'export function check(n:number){return n}\n';
  await writeFile(source, good);
  await writeFile(
    join(cwd, 'nested', 'user.ts'),
    'import {check} from "../算法 lib.js";\ncheck(2);\nthrow Error("never execute");'
  );
  git('add', '--', '算法 lib.ts', 'nested/user.ts');
  const original = git('write-tree');
  await writeFile(source, 'export function check(n:number, strict:boolean){return n}\n');
  git('add', '--', '算法 lib.ts');
  await writeFile(source, good);
  await writeFile(join(cwd, 'new.ts'), 'throw Error("not reviewed");');
  // Supply a tree baseline without creating a commit.
  const staged = await executeCli(['dev', 'review', '--staged', '--impact', '--json'], {
    cwd: join(cwd, 'nested'),
    commandRunner: (command, args, options) => {
      const adjusted = [...args];
      if (args[0] === 'diff' && args.includes('--cached'))
        adjusted.splice(args.indexOf('--cached') + 1, 0, original);
      return runSystemCommand(command, adjusted, options);
    },
  });
  expect(staged.exitCode, staged.stdout).toBe(0);
  expect(JSON.parse(staged.stdout).impact).toMatchObject({
    files: 2,
    consumers: 1,
    changedSources: 1,
    issues: [{ filePath: 'nested/user.ts', line: 2, code: 2554, sources: ['算法 lib.ts'] }],
  });
  const work = await invoke('dev', 'review', '--impact', '--worktree', '--json');
  expect(JSON.parse(work.stdout).impact.issues).toEqual([]);
  expect(
    JSON.parse((await invoke('dev', 'review', '--worktree', '--json')).stdout).impact
  ).toBeUndefined();
  expect((await invoke('dev', 'review', '--impact', '--ai')).exitCode).not.toBe(0);
}, 20000);

it('binds local recognition to settings and bytes without invoking Swift in preview', async () => {
  const file = join(cwd, 'scan notes.png');
  await writeFile(file, 'image data');
  const args = ['doc', 'scan', 'scan notes.png', '--pages', '1'];
  const preview = JSON.parse((await invoke(...args, '--json', '--dry-run')).stdout);
  expect(preview).toMatchObject({
    status: 'preview',
    engine: 'apple-vision',
    operationPlan: { confirmationRequired: true },
  });
  expect(preview.pages).toBeUndefined();
  const raw = await invoke(...args, '--raw');
  expect(raw.stdout).toBe('');
  expect(raw.stderr).toContain('--plan-fingerprint');
  const confirmed = [
    ...args,
    '--yes',
    '--plan-fingerprint',
    preview.operationPlan.fingerprint,
    '--json',
  ];
  expect((await invoke(...confirmed, '--layout', 'columns')).stderr).toContain(
    'OPERATION_PLAN_MISMATCH'
  );
  await writeFile(file, 'new image data');
  expect((await invoke(...confirmed)).stderr).toContain('OPERATION_PLAN_MISMATCH');
});
it('rejects unsupported inputs, page windows and ambiguous output modes before recognition', async () => {
  await writeFile(join(cwd, 'note.jpg'), 'image');
  for (const flags of [
    [],
    ['missing.pdf'],
    ['doc.txt'],
    ['note.jpg', '--pages', '2'],
    ['note.jpg', '--layout', 'vertical'],
    ['note.jpg', '--raw', '--focus', 'key'],
    ['note.jpg', '--pages', '0'],
    ['note.jpg', '--pages', '2-1'],
    ['note.jpg', '--pages', '1-13'],
  ]) {
    const r = await invoke('doc', 'scan', ...flags);
    expect(r.exitCode, flags.join(' ')).not.toBe(0);
  }
});

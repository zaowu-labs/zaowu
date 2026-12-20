import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as config from '@zaowu-labs/config';
import { COMMAND_CATALOG } from './command-catalog';
import { parseArgs } from './args';
import { resolveCommand } from './command-routing';
import { executeCli } from './run';
import { formatSample } from './sample-output';

let scratch: string;
let cwd: string;
beforeEach(async () => {
  scratch = await mkdtemp(path.join(os.tmpdir(), 'zw-discovery-'));
  cwd = path.join(scratch, 'project');
  await mkdir(cwd);
  vi.spyOn(os, 'homedir').mockReturnValue(scratch);
  vi.stubEnv('APPDATA', path.join(scratch, 'appdata'));
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await rm(scratch, { recursive: true, force: true });
});
const run = (...args: string[]) => executeCli(args, { cwd });

it.each([
  ['多层表头', undefined, 'zw doc tables'],
  ['Excel 多层表头', undefined, 'zw data inspect'],
  ['XLSX header rows', 'data', 'zw data inspect'],
  ['表格抽样', undefined, 'zw data sample'],
  ['比对', undefined, 'zw data compare'],
  ['公式', undefined, 'zw data compare'],
  ['跨行搜索', 'doc', 'zw doc search'],
  ['审查新文件', 'dev', 'zw dev review'],
  ['来源链接', 'doc', 'zw doc extract'],
  ['links', 'doc', 'zw doc extract'],
  ['spreadsheet sample', undefined, 'zw data sample'],
  ['zw dev status', undefined, 'zw dev status'],
])(
  'finds %s with a scoped, copyable example without running commands',
  async (query, scope, expected) => {
    const read = vi.spyOn(config, 'loadOptionalResolvedConfig');
    const commandRunner = vi.fn();
    const args = ['help', ...(scope ? [scope] : []), '--search', query!];
    const text = await executeCli(args, { cwd, commandRunner });
    const payload = JSON.parse(
      (await executeCli([...args, '--json'], { cwd, commandRunner })).stdout
    );
    expect(payload.matches[0].command).toBe(expected);
    expect(text.stdout).toContain(payload.matches[0].example);
    expect(text.stdout).toContain(payload.matches[0].helpCommand);
    expect(payload.matches[0].options).toContain('--human');
    expect(payload.help).toBe(text.stdout);
    expect(read).not.toHaveBeenCalled();
    expect(commandRunner).not.toHaveBeenCalled();
    expect(await readdir(cwd)).toEqual([]);
  }
);

it.each([
  ['审查新文件', '--worktree --impact --include-untracked'],
  ['new files', '--worktree --impact --include-untracked'],
  ['--include-untracked', '--worktree --impact --include-untracked'],
  ['分支', '--base main --impact'],
  ['工作区', '--worktree --impact'],
  ['callers', '--staged --impact'],
  ['dev review', '--staged'],
])('offers a runnable review example for %s in search and help', async (query, args) => {
  const payload = JSON.parse((await run('help', 'dev', '--search=' + query, '--json')).stdout);
  const match = payload.matches.find((m: { command: string }) => m.command === 'zw dev review');
  expect(match.example).toBe('zw dev review ' + args);
  expect((await run('dev', 'review', '--help')).stdout).toContain(match.example);
});

it('keeps task search, help and suggestions separate from execution', async () => {
  const miss = await run('help', 'data', '--search', 'totally-absent', '--json');
  expect(JSON.parse(miss.stdout)).toMatchObject({
    domain: 'data',
    matches: [],
    help: expect.stringContaining('shorter keyword'),
  });
  for (const [args, code] of [
    [['help', '--search', ' '], 'OPTION_VALUE_REQUIRED'],
    [['help', 'doc', 'extract', '--search', 'links'], 'ARGUMENT_UNEXPECTED'],
    [['help', 'invalid', '--search', 'links'], 'UNKNOWN_COMMAND'],
    [['ai', 'ask', '--search', 'links'], 'OPTION_UNSUPPORTED'],
  ] as const)
    expect(JSON.parse((await run(...args, '--json')).stderr).error.code).toBe(code);
  const misplaced = await run('sample', '--json');
  expect(JSON.parse(misplaced.stderr).error.fix).toContain('zw data sample --help');
});

it('publishes valid examples, options and matching help on both entry points for every command', async () => {
  for (const [key, entry] of Object.entries(COMMAND_CATALOG)) {
    const argv = key.split(':');
    expect(resolveCommand(parseArgs([...argv, ...entry.exampleArgs]))).toHaveProperty('kind');
    const help = JSON.parse((await run('help', ...argv, '--json')).stdout);
    expect(help).toEqual(JSON.parse((await run(...argv, '--help', '--json')).stdout));
    expect(help.options).toContain('--human');
    expect(help.example).toContain(['zw', ...argv].join(' '));
  }
  expect((await run('teach', '--help')).stdout).not.toContain('--dry-run');
});

it('inherits global output and applies project and invocation overrides, including errors', async () => {
  const file = config.getGlobalConfigPath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, 'defaults:\n  output: json\n');
  await writeFile(path.join(cwd, 'zw.yml'), 'project:\n  name: local\n');
  expect(JSON.parse((await run('teach', 'plan', 'Git')).stdout).topic).toBe('Git');
  expect((await run('teach', 'plan', 'Git', '--human')).stdout).toContain('ZaoWu Teach Plan');
  const invalid = await run('data', 'sample');
  expect(invalid.stdout).toBe('');
  expect(JSON.parse(invalid.stderr).error.code).toBe('TARGET_REQUIRED');
  expect((await run('data', 'sample', '--human')).stderr).toContain('Target is required');
  expect((await run('help', 'data', 'sample')).stdout).toContain('ZaoWu Data Sample');
  expect((await run('--version')).stdout).toMatch(/^\d+\./);
  await writeFile(path.join(cwd, 'zw.yml'), 'defaults:\n  output: human\n');
  expect((await run('teach', 'plan', 'Git')).stdout).toContain('ZaoWu Teach Plan');
  expect(JSON.parse((await run('teach', 'plan', 'Git', '--json')).stdout).topic).toBe('Git');
});

it('uses a single preference snapshot for AI and returns only the selected format', async () => {
  const read = vi.spyOn(config, 'loadOptionalResolvedConfig');
  const onChunk = vi.fn();
  await writeFile(path.join(cwd, 'zw.yml'), 'defaults:\n  output: json\nai:\n  provider: echo\n');
  const ai = await executeCli(['ai', 'ask', 'Hello'], { cwd, onChunk });
  expect(JSON.parse(ai.stdout).provider.id).toBe('echo');
  expect(read).toHaveBeenCalledTimes(1);
  expect(onChunk).not.toHaveBeenCalled();
  await writeFile(path.join(cwd, 'note.md'), '# Hello\n');
  expect(await run('doc', 'convert', 'note.md', '--raw')).toMatchObject({
    stdout: '# Hello\n',
    rawStdout: true,
    stderr: '',
  });
  const args = ['teach', 'quiz', 'lesson', '--format', 'canvas-csv'];
  expect((await run(...args)).rawStdout).toBe(true);
  expect(JSON.parse((await run(...args, '--json')).stdout).format).toBe('canvas-csv');
  expect((await run(...args, '--human')).stdout).toContain('ZaoWu Teach Quiz');
  const strict = await run('config', 'validate', '--strict');
  expect(JSON.parse(strict.stdout).strictPassed).toBe(true);
  const cmd = (await run('config', 'set', 'project.name', 'updated', '--human')).stdout
    .split('\n')
    .find((line) => line.includes('zw config set') && line.includes('--plan-fingerprint'))!;
  expect(cmd).toContain('--human');
  expect((await run(...cmd.trim().split(' ').slice(1))).stdout).toContain('ZaoWu Config Set');
});

it('keeps a broken preference file from blocking document work or hiding a configuration error', async () => {
  await writeFile(path.join(cwd, 'zw.yml'), 'ai: [');
  await writeFile(path.join(cwd, 'note.md'), '# Title');
  expect((await run('doc', 'outline', 'note.md')).stdout).toContain('L1 Title');
  expect(JSON.parse((await run('ai', 'ask', 'Hello', '--json')).stderr).error.code).toBe(
    'CONFIG_PARSE_FAILED'
  );
  expect(JSON.parse((await run('config', 'validate', '--json')).stderr).error.code).toBe(
    'CONFIG_PARSE_FAILED'
  );
});

it.each([
  ['--raw', '--human'],
  ['--json', '--human'],
  ['--raw', '--json'],
])('rejects conflicting presentation choices %s %s', async (one, two) => {
  const res = await run('doc', 'convert', 'missing.md', one, two);
  expect(res.exitCode).toBe(1);
  expect(res.stderr).toContain('Output modes conflict');
  expect(res.stdout).toBe('');
});

it('preserves original header order, wide fields, empty cells and multiline values in samples', async () => {
  await writeFile(
    path.join(cwd, 'sample.csv'),
    '20,2,城市\nfirst,,上海\nsecond,"two\nlines",苏州\n'
  );
  const sample = await run('data', 'sample', 'sample.csv');
  expect(sample.stdout).toMatch(/20\s+\| 2\s+\| 城市/);
  expect(sample.stdout).toContain('""');
  expect(sample.stdout).toContain('"two\\nlines"');
  const payload = JSON.parse((await run('data', 'sample', 'sample.csv', '--json')).stdout);
  expect(payload.columns).toEqual(['20', '2', '城市']);
  expect(payload.rows[1]['2']).toBe('two\nlines');
  const long = '甲'.repeat(80);
  const wide = formatSample(['name'], [{ name: long }]);
  expect(wide).toBe('Row 1\n  name: ' + long);
  expect(formatSample([], [{}])).toContain('(no fields)');
  expect(formatSample(['name'], [])).toContain('No data rows');
  expect(formatSample(['a', 'b'], [{ a: 'first', b: 'second' }], 8)).toContain('Row 1');
  await writeFile(path.join(cwd, 'sample.csv'), 'name\n' + long + '\n');
  expect((await run('data', 'schema', 'sample.csv')).stdout).toContain('… (full value in --json)');
  expect(
    JSON.parse((await run('data', 'schema', 'sample.csv', '--json')).stdout).columns[0].examples
  ).toEqual([long]);
});

it('shows headings, destinations and metadata directly, with useful empty results', async () => {
  await writeFile(
    path.join(cwd, 'note.md'),
    '---\nowner: Ada\n---\n# Report\n[Source](./report.csv)\n'
  );
  const human = (await run('doc', 'extract', 'note.md')).stdout;
  for (const text of [
    'Headings (1):\n- Report',
    'Links (1):\n- ./report.csv',
    'Frontmatter:\n- owner: Ada',
  ])
    expect(human).toContain(text);
  expect((await run('doc', 'search', 'note.md', 'absent')).stdout).toContain(
    'Try a shorter keyword'
  );
});

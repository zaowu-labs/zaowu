import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, beforeEach, afterEach } from 'vitest';
import { executeCli } from './run.js';

let cwd: string;
const put = (text: string) => writeFile(join(cwd, 'note.md'), text);
const search = (phrase: string, ...args: string[]) =>
  executeCli(['doc', 'search', 'note.md', phrase, ...args], { cwd });
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'zw-lines-'));
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});

it('finds prose spans without changing line search and merges overlapping context', async () => {
  await put(
    '# April\r\n\r\nThe new ＲＥＬＥＡＳＥ\r\nwindow opens\r\nin April.\r\nrelease window opens in April.\r\nNext.'
  );
  const phrase = 'release window opens in april';
  expect(JSON.parse((await search(phrase, '--json')).stdout).matches).toEqual([
    { line: 6, text: 'release window opens in April.' },
  ]);
  const flags = ['--join-lines', '--context', '1'];
  const r = await search(phrase, ...flags, '--json');
  expect(r.stderr).toBe('');
  const json = JSON.parse(r.stdout);
  expect(json.matches).toMatchObject([
    {
      line: 3,
      endLine: 5,
      section: 'April',
      text: 'The new ＲＥＬＥＡＳＥ\nwindow opens\nin April.',
    },
    { line: 6, text: 'release window opens in April.' },
  ]);
  expect(json.context.map((x: { line: number }) => x.line)).toEqual([2, 3, 4, 5, 6, 7]);
  const text = (await search(phrase, ...flags)).stdout;
  for (const n of [3, 4, 5, 6]) expect(text).toContain('> ' + n + ':');
  expect((await search(phrase, '--join-lines')).stdout).toContain('3–5');
});

it('matches CJK wraps beyond long introductions and retains exact source lines', async () => {
  await put('A'.repeat(5000) + '\n请核对发布\n日期与测\n试结果。');
  const r = await search('发布日期与测试', '--join-lines', '--json');
  expect(r.stderr).toBe('');
  expect(JSON.parse(r.stdout).matches).toEqual([
    { line: 2, endLine: 4, text: '请核对发布\n日期与测\n试结果。' },
  ]);
});
it('avoids structural boundaries and preserves literal matches inside code', async () => {
  await put(
    [
      'release',
      '',
      'window',
      'release  ',
      'window',
      'release\\',
      'window',
      '# release',
      'window',
      '```',
      'release',
      'window',
      'release window',
      '```',
      '- release',
      'window',
      '| release',
      'window |',
      'release',
      '---',
      'window',
      'release',
      '> window',
    ].join('\n')
  );
  const r = await search('release window', '--join-lines', '--json');
  expect(r.stderr).toBe('');
  expect(JSON.parse(r.stdout).matches).toEqual([
    { line: 13, text: 'release window', section: 'release' },
  ]);
});
it('rejects joining across structured records', async () => {
  const r = await executeCli(['doc', 'search', 'items.csv', 'part', '--join-lines', '--json'], {
    cwd,
  });
  expect(JSON.parse(r.stderr).error.code).toBe('OPTION_VALUE_INVALID');
  expect(r.stdout).toBe('');
});

const focused = async (phrase: string, file = 'note.md') => {
  const r = await executeCli(['doc', 'summary', file, '--focus', phrase, '--json'], { cwd });
  expect(r.stderr).toBe('');
  return JSON.parse(r.stdout).evidence;
};
it('finds compact CJK in a focused summary with exact lines and no duplicate paragraph', async () => {
  await put('# 时间\n周会记录\n计划发布\n日期为四月。\n\n# 别处\n发布\n\n日期');
  expect(await focused('发布日期')).toEqual([
    { line: 3, endLine: 4, text: '计划发布\n日期为四月。', section: '时间' },
  ]);
  const r = await executeCli(['doc', 'summary', 'note.md', '--focus', '发布日期'], { cwd });
  expect(r.stdout).toContain('[L3–4 · 时间]');
});
it('matches wrapped plain text but refuses unrelated adjacent structural lines', async () => {
  await writeFile(join(cwd, 'plain.txt'), 'release\nwindow open.\n\nrelease\n\nwindow');
  expect(await focused('release window', 'plain.txt')).toEqual([
    { line: 1, endLine: 2, text: 'release\nwindow open.' },
  ]);
  const cases = [
    'release  \nwindow',
    'release\n# window',
    'release\n- window',
    'release\n\nwindow',
    '~~~\nrelease\nwindow\n~~~',
    '| a | release\nwindow | b |',
    'release\nwindow | other',
  ];
  for (const source of cases) {
    await put(source);
    expect(await focused('release window'), source).toEqual([]);
  }
  await writeFile(join(cwd, 'lines.csv'), 'a,release\nwindow,b');
  expect(await focused('release window', 'lines.csv')).toEqual([]);
});
it('bounds long cross-line evidence without cutting through a surrogate pair', async () => {
  const raw = '🌏'.repeat(1200) + '计划发布\n日期为四月' + '🌏'.repeat(1800);
  await put(raw);
  const results = await focused('发布日期');
  expect(results).toHaveLength(1);
  const [e] = results;
  expect(e).toMatchObject({ line: 1, endLine: 2, partial: true });
  expect(e.text).toContain('发布\n日期');
  expect(e.text.length).toBeLessThanOrEqual(500);
  expect(raw).toContain(e.text);
  expect(e.text).not.toMatch(/[\uD800-\uDFFF]/u);
});

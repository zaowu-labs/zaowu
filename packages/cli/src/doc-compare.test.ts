import { afterEach, beforeEach, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { compareDocuments, prepareDocumentComparison } from '@zaowu-labs/doc';
import { writeDocumentComparison } from './doc-comparison-output.js';
import { executeCli } from './run.js';

let cwd: string;
const old = 'guide.md',
  next = 'new.txt';
const save = (name: string, text: string | Buffer) => writeFile(join(cwd, name), text);
const run = (...args: string[]) => executeCli(['doc', 'compare', ...args], { cwd });
const compare = (...args: string[]) => run(old, next, ...args);
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'zw-doc-compare-'));
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});

it('reports both sides, merges neighboring windows and preserves a strict rejection on stdout', async () => {
  await save(old, '# Steps\r\nKeep\r\nold\r\nA\r\nB\r\nremove\r\nEnd\r\n');
  await save(next, '# Steps\nKeep\nnew\nA\nB\nEnd\n');
  const args = ['--strict', '--context', '1'];
  const result = await compare(...args, '--json');
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toBe('');
  const report = JSON.parse(result.stdout);
  expect(report).toEqual({
    ...(await compareDocuments(join(cwd, old), join(cwd, next), { context: 1 })),
    strictPassed: false,
  });
  expect(report).toMatchObject({
    hunks: 1,
    removed: 2,
    added: 1,
    unchanged: 5,
    changes: [
      { type: 'hunk', before: { start: 2, count: 6 }, after: { start: 2, count: 5 } },
      { type: 'context', before: { line: 2 }, after: { line: 2 } },
      { type: 'removed', before: { line: 3, text: 'old' } },
      { type: 'added', after: { line: 3, text: 'new' } },
      { type: 'context', before: { line: 4, text: 'A' } },
      { type: 'context', before: { line: 5, text: 'B' } },
      { type: 'removed', before: { line: 6, text: 'remove' } },
      { type: 'context', before: { line: 7 }, after: { line: 6 } },
    ],
  });
  const lines = await compare(...args, '--jsonl');
  expect(lines.exitCode).toBe(1);
  const rows = lines.stdout.split('\n').map((row) => JSON.parse(row));
  expect(rows.slice(1, -1)).toEqual(report.changes);
  expect(rows.at(-1)).toMatchObject({ type: 'summary', strictPassed: false, identical: false });
  const human = await compare(...args);
  for (const line of ['- L3 | old', '+ L3 | new', 'L7 → L6 | End', 'Strict check: failed'])
    expect(human.stdout).toContain(line);
  expect((await compare()).exitCode).toBe(0);
  expect(await readFile(join(cwd, old), 'utf8')).toContain('\r\nold\r\n');
});

it('treats indentation, spaces and blank lines explicitly across encodings', async () => {
  await save(old, Buffer.from('\ufeff  key\t   value \r\n\r\nＷord\r\n', 'utf16le'));
  await save(next, 'key value\n\nＷord');
  const flags = ['--ignore-space-change', '--strict'];
  expect((await compare('--strict')).exitCode).toBe(1);
  const r = await compare(...flags, '--json');
  expect(r.exitCode).toBe(0);
  expect(JSON.parse(r.stdout)).toMatchObject({
    strictPassed: true,
    ignoreSpaceChange: true,
    unchanged: 3,
    changes: [],
  });
  expect((await compare(...flags)).stdout).toContain('No text differences.');
  for (const text of [
    'key value\nＷord',
    'key value\n\nWord',
    'key value\n\nＷORD',
    'key\u00a0value\n\nＷord',
  ]) {
    await save(next, text);
    expect((await compare(...flags)).exitCode).toBe(1);
  }
  await save(next, 'key value\n\nrevised');
  const context = JSON.parse((await compare(...flags, '--context', '2', '--json')).stdout)
    .changes[1];
  expect(context.before.text).toBe('  key\t   value ');
  expect(context.after.text).toBe('key value');
});

it('keeps empty files distinct from real blank lines, including when a path is reused', async () => {
  await save(old, '');
  await save(next, '\n');
  const inserted = JSON.parse((await compare('--json')).stdout);
  expect(inserted.baseline.lineCount).toBe(0);
  expect(inserted.changes).toEqual([
    { type: 'hunk', before: { start: 1, count: 0 }, after: { start: 1, count: 1 } },
    { type: 'added', after: { line: 1, text: '' } },
  ]);
  expect(JSON.parse((await run(next, old, '--json')).stdout).removed).toBe(1);
  expect((await run(old, old, '--strict', '--jsonl')).stdout.split('\n')).toHaveLength(2);
});

it('distinguishes source text from HTML tags and controls before rendering', async () => {
  await save('old.html', '<p>A &amp; B</p><p>old</p>');
  await save(next, 'A & B\nnew\u001b[31m\u202e');
  const r = await run('old.html', next, '--json');
  expect(r.stdout).not.toContain('\u202e');
  const info = JSON.parse(r.stdout);
  expect(info.unchanged).toBe(1);
  expect(info.changes.at(-1).after.text).toBe('new\u001b[31m\u202e');
  const human = await run('old.html', next);
  expect(human.stdout).not.toContain('\u001b');
  expect(human.stdout).not.toContain('\u202e');
});

it('rejects bad inputs and excessive alignment before writing a stream header', async () => {
  await save(old, 'sample');
  const failures: [string[], string][] = [
    [[], 'TARGET_REQUIRED'],
    [[old], 'TARGET_REQUIRED'],
    [[old, next], 'DOCUMENT_READ_FAILED'],
    [[old, 'file.bin'], 'DOCUMENT_FORMAT_UNSUPPORTED'],
    [[old, next, '--context', '0'], 'OPTION_VALUE_INVALID'],
    [[old, next, '--context', '6'], 'OPTION_VALUE_INVALID'],
    [[old, next, '--ignore-space-change=false'], 'OPTION_VALUE_INVALID'],
    [[old, next, '--focus', 'x'], 'OPTION_UNSUPPORTED'],
    [[old, next, '--json'], 'OPTION_VALUE_INVALID'],
  ];
  for (const [args, code] of failures) {
    const r = await run(...args, '--jsonl');
    expect(r.stdout).toBe('');
    expect(JSON.parse(r.stderr).error.code, args.join(' ')).toBe(code);
  }
  await save(next, Buffer.from([255, 254, 1]));
  expect(JSON.parse((await compare('--jsonl')).stderr).error.code).toBe('DOCUMENT_READ_FAILED');
  await save(next, '\n'.repeat(250001));
  const tooLong = await compare('--json');
  expect(JSON.parse(tooLong.stderr).error.code).toBe('DOCUMENT_INPUT_TOO_LARGE');
  const a = 'a\n'.repeat(20000),
    b = 'b\n'.repeat(20000);
  await save(old, a + b);
  await save(next, b + a);
  const chunks: string[] = [];
  const limited = await executeCli(['doc', 'compare', old, next, '--jsonl'], {
    cwd,
    onJsonl: async (chunk) => {
      chunks.push(chunk);
    },
  });
  expect(chunks).toEqual([]);
  expect(JSON.parse(limited.stderr).error.code).toBe('DOCUMENT_INPUT_TOO_LARGE');
});

it('replays one validated snapshot across slow readers and keeps record boundaries', async () => {
  await save(old, 'left\n'.repeat(2400));
  await save(next, 'right\n'.repeat(2400));
  const prepared = await prepareDocumentComparison(join(cwd, old), join(cwd, next));
  const chunks: string[] = [];
  let writing = false;
  const result = await writeDocumentComparison(
    {
      json: true,
      async writeReport(chunk) {
        expect(writing).toBe(false);
        writing = true;
        if (!chunks.length) await save(next, 'changed during report');
        await setImmediate();
        chunks.push(chunk);
        writing = false;
      },
    },
    prepared,
    true
  );
  expect(chunks.length).toBeGreaterThan(3);
  expect(result).toMatchObject({ exitCode: 1, stdout: '' });
  const first = JSON.parse(chunks.join(''));
  expect(first.changes.at(-1).after).toEqual({ line: 2400, text: 'right' });
  expect([...prepared].slice(1, -1)).toEqual(first.changes);
  expect(chunks.join('').endsWith('\n')).toBe(true);
  const sent: string[] = [];
  const failed = await executeCli(['doc', 'compare', old, next, '--jsonl'], {
    cwd,
    onJsonl: async (chunk) => {
      if (sent.length) throw new Error('a private write failure');
      sent.push(chunk);
    },
  });
  expect(sent.join('')).not.toContain('"type":"summary"');
  expect(JSON.parse(failed.stderr).error.code).toBe('OUTPUT_WRITE_FAILED');
  expect(failed.stderr).not.toContain('private');
});

it('makes indentation and empty lines visible in the terminal', async () => {
  await save(old, 'value\n\n');
  await save(next, 'value\t\n ');
  const text = (await compare()).stdout;
  expect(text).toContain('- L2 | ""');
  expect(text).toContain('+ L1 | "value\\t"');
  expect(text).toContain('+ L2 | " "');
});

it('finds and runs a full comparison from Chinese task search', async () => {
  const r = await executeCli(['help', 'doc', '--search', '文档对比', '--json'], { cwd });
  const match = JSON.parse(r.stdout).matches[0];
  expect(match.command).toBe('zw doc compare');
  const actual = await executeCli([...match.example.split(' ').slice(1), '--json'], {
    cwd: process.cwd(),
  });
  expect(JSON.parse(actual.stdout)).toMatchObject({ removed: 1, added: 1, context: 1 });
});

it('locates long replacements in their original columns even when ignoring spaces', async () => {
  const common = 'x'.repeat(162);
  await save(old, '   ' + common + '\t \t' + 'A\u202eB' + '  end\n');
  await save(next, common + ' C\u0085D end\n');
  const report = await compare('--ignore-space-change', '--strict');
  expect(report.exitCode).toBe(1);
  expect(report.stdout).toContain('Changed at chars 169 → 164 · "A\\u202eB" → "C\\u0085D"');
  expect(report.stdout).not.toMatch(/[\u0085\u202e]/);
  const stream = await compare('--jsonl', '--ignore-space-change');
  const row = JSON.parse(stream.stdout.split('\n')[3]);
  expect(row.difference).toEqual({
    before: { start: 169, count: 3, text: 'A\u202eB' },
    after: { start: 164, count: 3, text: 'C\u0085D' },
  });
});

it('shows the actual change and omitted lengths in a bounded table preview', async () => {
  const prefix = 'x'.repeat(450);
  const args = ['data', 'compare', 'a.csv', 'b.csv', '--key', 'id'];
  await save('a.csv', 'id,text\n1,' + prefix + 'old\n2,' + prefix);
  await save('b.csv', 'id,text\n1,' + prefix + 'new\n2,' + prefix + '界'.repeat(76));
  const report = await executeCli([...args, '--strict'], { cwd });
  expect(report.exitCode).toBe(1);
  expect(report.stdout).toContain('char 451 · "old" → "new"');
  expect(report.stdout).toContain('char 451 · "" → "' + '界'.repeat(64) + '"… (12 more)');
  expect(report.stdout).not.toContain('x'.repeat(100));
  const stream = await executeCli([...args, '--jsonl'], { cwd });
  const row = JSON.parse(stream.stdout.split('\n')[1]);
  expect(row.cells[0].before).toEqual(prefix + 'old');
  expect(row.cells[0]).not.toHaveProperty('difference');
});

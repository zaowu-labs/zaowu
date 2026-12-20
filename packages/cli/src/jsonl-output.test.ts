import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { it, expect, beforeEach, afterEach } from 'vitest';
import { executeCli } from './run.js';

let cwd: string;
const save = (name: string, text: string) => writeFile(join(cwd, name), text);
const run = (...args: string[]) => executeCli([...args, '--jsonl'], { cwd });
const decode = (s: string) => s.split('\n').map((row) => JSON.parse(row));
const compare = ['data', 'compare', 'a.csv', 'b.tsv', '--key', 'id'];
const search = ['doc', 'search', 'a.md', 'release window'];
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'zw-lines-'));
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});

it('keeps every identifier, multiline value and column outside the report preview', async () => {
  const key = '001' + 'x'.repeat(175),
    value = '换行\n' + '💡'.repeat(180) + '\u0085\u202e\u2028\u2029END';
  const ids = [key, ...Array.from({ length: 15 }, (_, i) => String(i))];
  await save(
    'a.csv',
    ['id,a,b,c,d,e,f', ...ids.map((id) => id + ',1,2,3,4,5,"' + value + '"'), '001,left,,,,,'].join(
      '\r\n'
    )
  );
  await save(
    'b.tsv',
    [
      'f\tid\ta\tb\tc\td\te',
      ...[...ids].reverse().map((id) => 'Z\t' + id + '\tA\tB\tC\tD\tE'),
      'new\t01\tA\tB\tC\tD\tE',
    ].join('\n')
  );
  const preview = await executeCli([...compare, '--json'], { cwd });
  const { counts, examples } = JSON.parse(preview.stdout);
  expect(examples.changed).toHaveLength(10);
  expect(examples.changed[0]).toMatchObject({ keyTruncated: true, omittedCells: 1 });
  expect((await executeCli(compare, { cwd })).stdout).toContain('--jsonl');
  const result = await run(...compare, '--strict');
  expect(result).toMatchObject({ exitCode: 1, stderr: '' });
  expect(result.stdout).not.toMatch(/[\r\u0085\u202e\u2028\u2029]/u);
  const rows = decode(result.stdout);
  expect(rows[0]).toMatchObject({
    type: 'start',
    command: 'data compare',
    schemaVersion: 1,
    layout: { revision: { headers: ['f', 'id', 'a', 'b', 'c', 'd', 'e'], firstColumn: 1 } },
  });
  expect(rows.slice(1, 17).map((r) => r.key)).toEqual(ids);
  for (const [i, row] of rows.slice(1, 17).entries()) {
    expect(row).toMatchObject({
      type: 'changed',
      before: { record: i + 1, location: { start: i * 2 + 2, end: i * 2 + 3 } },
      after: { record: 16 - i },
    });
    expect(row.cells).toHaveLength(6);
    expect(row.cells[5]).toEqual({
      column: 'f',
      beforeColumn: 7,
      afterColumn: 1,
      before: value,
      after: 'Z',
    });
  }
  expect(rows.slice(17)).toMatchObject([
    { type: 'removed', key: '001', values: ['001', 'left', '', '', '', '', ''] },
    { type: 'added', key: '01', values: ['new', '01', 'A', 'B', 'C', 'D', 'E'] },
    { type: 'summary', counts, identical: false, status: 'ok', strictPassed: false },
  ]);
});

it('separates schema-only changes from identical comparisons', async () => {
  await save('a.csv', 'id,n\n1,9');
  for (const same of [true, false]) {
    await save('b.tsv', 'id\t' + (same ? 'n' : 'm') + '\n1\t9');
    const r = await run(...compare, '--strict');
    expect(r.exitCode).toBe(same ? 0 : 1);
    expect(decode(r.stdout)).toMatchObject([
      { type: 'start', columns: { added: same ? [] : ['m'], removed: same ? [] : ['n'] } },
      {
        type: 'summary',
        counts: { unchanged: 1, changed: 0 },
        strictPassed: same,
        identical: same,
      },
    ]);
  }
});

it('validates the last key before sending any bytes', async () => {
  const ids = Array.from({ length: 6000 }, (_, i) => i).join('\n');
  await save('a.csv', 'id\n' + ids);
  await save('b.tsv', 'id\n' + ids + '\n0');
  let sent = 0;
  const r = await executeCli([...compare, '--jsonl'], {
    cwd,
    onJsonl: () => {
      sent++;
    },
  });
  expect([sent, r.stdout, r.exitCode]).toEqual([0, '', 1]);
  expect(JSON.parse(r.stderr).error.why).toContain('6001');
});

it.each(['\n', '\r', '\r\n'])(
  'counts physical lines without treating final %j as an extra line',
  async (eol) => {
    for (const suffix of ['', eol, eol + eol]) {
      await save('a.md', ['# Header', 'release', 'window'].join(eol) + suffix);
      const n = suffix === eol + eol ? 4 : 3;
      const summary = await executeCli(['doc', 'summary', 'a.md', '--json'], { cwd });
      expect(JSON.parse(summary.stdout).lineCount).toBe(n);
      const args = [...search, '--context', '5', '--join-lines'];
      const report = JSON.parse((await executeCli([...args, '--json'], { cwd })).stdout);
      expect(report.context).toHaveLength(n);
      const streamed = decode((await run(...args)).stdout);
      expect(streamed.at(-1)).toMatchObject({ matches: 1, context: n });
      expect(streamed.at(-2)).toMatchObject({ line: n, text: n === 3 ? 'window' : '' });
    }
  }
);

it('rejects excessive overlapping excerpts before starting a stream', async () => {
  const word = 'a'.repeat(256);
  await save('a.md', (word + '\n').repeat(3500));
  let batches = 0;
  const r = await executeCli(
    ['doc', 'search', 'a.md', Array(6).fill(word).join(' '), '--join-lines', '--jsonl'],
    {
      cwd,
      onJsonl: () => {
        batches++;
      },
    }
  );
  expect(batches).toBe(0);
  expect(r).toMatchObject({ exitCode: 1, stdout: '' });
  expect(JSON.parse(r.stderr).error.code).toBe('DOCUMENT_INPUT_TOO_LARGE');
});

it('merges overlapping context and preserves the heading at each hit and source line', async () => {
  await save(
    'a.md',
    '# Alpha\nrelease\nwindow\n# Beta\n release window \nno\nmore\n\n# Gamma\nrelease window'
  );
  const args = [...search, '--join-lines', '--context', '2'];
  const report = JSON.parse((await executeCli([...args, '--json'], { cwd })).stdout);
  const rows = decode((await run(...args)).stdout);
  expect(rows[0]).toMatchObject({
    command: 'doc search',
    type: 'start',
    schemaVersion: 1,
    radius: 2,
    joinLines: true,
  });
  const hits = rows.filter((r) => r.type === 'match');
  expect(hits).toMatchObject([
    { line: 2, endLine: 3, section: 'Alpha' },
    { line: 5, section: 'Beta' },
    { line: 10, section: 'Gamma' },
  ]);
  expect(hits).toEqual(report.matches.map((m: object) => ({ ...m, type: 'match' })));
  const context = rows.filter((r) => r.type === 'context');
  expect(context.map((r) => r.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect(context[4]).toEqual({
    type: 'context',
    line: 5,
    text: ' release window ',
    section: 'Beta',
  });
  expect(context).toEqual(report.context.map((e: object) => ({ ...e, type: 'context' })));
  expect(rows.at(-1)).toEqual({ type: 'summary', matches: 3, context: 10, status: 'ok' });
});

it.each(['jsonl', '逐行输出', 'JSON Lines'])(
  'finds a runnable stream example for %s',
  async (query) => {
    const r = await executeCli(['help', '--search', query, '--json'], { cwd });
    const matches = JSON.parse(r.stdout).matches;
    expect(matches.map((m: { command: string }) => m.command).sort()).toEqual([
      ...(query === '逐行输出' ? [] : ['zw data analyze']),
      'zw data compare',
      'zw doc compare',
      'zw doc search',
    ]);
    for (const match of matches) {
      if (match.command === 'zw data analyze') expect(match.example).toContain('calibration.jsonl');
      else expect(match.example).toContain('--jsonl');
    }
  }
);

it('overrides output preferences even when no line matches', async () => {
  await save('zw.yml', 'version: 1\nproject:\n  name: sample\ndefaults:\n  output: json\n');
  await save('a.md', 'unrelated');
  expect(decode((await run(...search)).stdout)).toMatchObject([
    { type: 'start' },
    { type: 'summary', matches: 0, context: 0 },
  ]);
});

it('waits for each batch and omits the summary on an interrupted body', async () => {
  await save('a.md', 'release window\n'.repeat(3000));
  const chunks: string[] = [];
  let active = 0,
    peak = 0;
  const r = await executeCli([...search, '--jsonl'], {
    cwd,
    onJsonl: async (chunk) => {
      peak = Math.max(++active, peak);
      await setImmediate();
      chunks.push(chunk);
      active--;
    },
  });
  expect(r).toEqual({ stdout: '', stderr: '', exitCode: 0 });
  expect(peak).toBe(1);
  expect(chunks.length).toBeGreaterThan(3);
  expect(chunks.every((c) => c.endsWith('\n'))).toBe(true);
  const rows = decode(chunks.join('').slice(0, -1));
  expect(rows).toHaveLength(3002);
  expect(rows.at(-1)).toMatchObject({ type: 'summary', matches: 3000 });
  const seen: string[] = [];
  const failure = await executeCli([...search, '--jsonl'], {
    cwd,
    onJsonl: async (chunk) => {
      seen.push(chunk);
      if (seen.length === 2) throw new Error('internal reader detail');
    },
  });
  expect(seen).toHaveLength(2);
  expect(seen.join('')).not.toContain('summary');
  expect(failure).toMatchObject({ stdout: '', exitCode: 1 });
  expect(JSON.parse(failure.stderr).error.code).toBe('OUTPUT_WRITE_FAILED');
  expect(failure.stderr).not.toContain('internal reader');
});

it('bounds programmatic capture without applying its limit to a sink', async () => {
  await save('a.md', 'a\n'.repeat(500000));
  const args = ['doc', 'search', 'a.md', 'a', '--jsonl'];
  const captured = await executeCli(args, { cwd });
  expect(captured.stdout).toBe('');
  expect(JSON.parse(captured.stderr).error.fix).toContain('onJsonl');
  let bytes = 0,
    last = '';
  const result = await executeCli(args, {
    cwd,
    onJsonl: (chunk) => {
      bytes += Buffer.byteLength(chunk);
      last = chunk;
    },
  });
  expect(result.exitCode).toBe(0);
  expect(bytes).toBeGreaterThan(16 * 1024 * 1024);
  expect(JSON.parse(last)).toMatchObject({ type: 'summary', matches: 500000 });
}, 15000);

it.each([['--json'], ['--human'], ['--raw'], ['--jsonl=false'], ['--help'], ['--version']])(
  'rejects conflicting or malformed %s before output',
  async (flag) => {
    const result = await run(...search, flag);
    expect(result).toMatchObject({ exitCode: 1, stdout: '' });
    expect(JSON.parse(result.stderr).error.code).toBe('OPTION_VALUE_INVALID');
  }
);
it.each([['data', 'analyze', 'a.csv'], ['doctor'], ['doc', 'search'], search])(
  'errors on unsupported commands and invalid inputs (%s)',
  async (...args) => {
    const result = await run(...args);
    expect(result).toMatchObject({ exitCode: 1, stdout: '' });
    expect(JSON.parse(result.stderr).error.code).toBeTruthy();
  }
);

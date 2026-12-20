import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { it, expect, beforeEach, afterEach } from 'vitest';
import { executeCli } from './run.js';

let cwd: string;
const save = (file: string, text: string) => writeFile(join(cwd, file), text);
const args = ['data', 'compare', 'a.json', 'b.ndjson', '--key', 'id'];
const run = (...extra: string[]) => executeCli([...args, '--json-types', ...extra], { cwd });
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'zw-types-'));
  await save('a.json', '[{"id":1,"n":0,"flag":true,"unit":null,"msg":" ok "},{"id":2,"note":""}]');
  await save(
    'b.ndjson',
    '{"id":2,"note":null}\n\n{"id":1,"n":"0","flag":"true","unit":"","msg":"ok","note":""}\n'
  );
});
afterEach(() => rm(cwd, { recursive: true, force: true }));

it('makes otherwise identical parsed text explainable, with unchanged default matching', async () => {
  const plain = await executeCli([...args, '--strict'], { cwd });
  expect(plain.exitCode).toBe(0);
  expect(plain.stdout).toContain('Use --json-types');
  const typed = await run('--strict');
  expect(typed.exitCode).toBe(1);
  expect(typed.stderr).toBe('');
  for (const text of [
    'id=number 1',
    'JSON /0 → line 3',
    'number 0 → string "0"',
    'boolean true → string "true"',
    'null → string ""',
    'string " ok " → string "ok"',
    'missing → string ""',
    'string "" → null',
    'changed cells 6',
  ])
    expect(typed.stdout).toContain(text);
  const report = JSON.parse((await run('--strict', '--json')).stdout);
  expect(report).toMatchObject({
    jsonTypes: true,
    identical: false,
    strictPassed: false,
    counts: { changed: 2, changedCells: 6 },
  });
  const text = await run('--jsonl', '--strict');
  expect(text.exitCode).toBe(1);
  const [start, first, last, end] = text.stdout
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line));
  expect(start.jsonTypes).toBe(true);
  expect(first.cells).toEqual(report.examples.changed[0].cells);
  expect(last.cells).toEqual(report.examples.changed[1].cells);
  expect(end).toMatchObject({ strictPassed: false, counts: report.counts });
});

it('preserves component types after a swap and distinguishes added and removed keys', async () => {
  await save('a.json', '[{"id":1,"k":"1","n":2},{"k":1,"id":"1","n":null},{"id":true,"k":" 1 "}]');
  await save('b.ndjson', '{"k":1,"id":"1","n":2}\n{"k":"1","id":1,"n":5}\n{"k":true,"id":"1"}');
  const more = ['--key', 'k', '--map-column', 'id=k', '--map-column', 'k=id'];
  const r = await run(...more, '--jsonl');
  const [, change, remove, add, end] = r.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  expect(change).toMatchObject({
    key: ['1', '1'],
    keyTypes: ['string', 'number'],
    cells: [{ beforeType: 'null', afterType: 'number' }],
  });
  expect(remove).toMatchObject({
    type: 'removed',
    key: ['true', ' 1 '],
    keyTypes: ['boolean', 'string'],
    values: ['true', ' 1 ', ''],
    valueTypes: ['boolean', 'string', 'missing'],
  });
  expect(add).toMatchObject({
    type: 'added',
    key: ['true', '1'],
    keyTypes: ['boolean', 'string'],
    valueTypes: ['boolean', 'string', 'missing'],
  });
  expect(end.counts).toEqual({ added: 1, removed: 1, changed: 1, unchanged: 1, changedCells: 1 });
  const human = await run(...more);
  expect(human.stdout).toContain('id=boolean true · k=string " 1 "');
});

it('keeps type-only changes visible after clipping and avoids inventing a text span', async () => {
  const number = '9'.repeat(180);
  await save('a.json', '{"id":"x","n":' + number + ',"a":{"z":"x"}}');
  await save('b.ndjson', '{"id":"x","n":"' + number + '","a":{"z":"x\\u00a0"}}');
  const report = JSON.parse((await run('--json')).stdout);
  const [n, a] = report.examples.changed[0].cells;
  expect(n).toMatchObject({ beforeType: 'number', afterType: 'string', truncated: true });
  expect(n.before).toEqual(n.after);
  expect(n.difference).toBeUndefined();
  expect(a.after).toBe('{"z":"x\u00a0"}');
  const human = (await run()).stdout;
  expect(human).toContain('object {"z":"x\\u00a0"}');
  expect(human).not.toContain('\u00a0');
  expect(human).toContain('(truncated)');
});

it.each(['{}', '[1]', 'null', '""', '"  "', 'false,"other":1,"\\u0069d":2'])(
  'refuses unsuitable identifiers %s before publishing a start record',
  async (token) => {
    await save('b.ndjson', '{"id":4}\n{"id":' + token + ',"label":"private-contents"}');
    const r = await run('--jsonl');
    expect(r.exitCode).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).not.toContain('private-contents');
    const { message, why } = JSON.parse(r.stderr).error;
    expect(message + ' ' + why).toContain('revision');
    expect(why).toMatch(/line 2/);
  }
);

it.each(['a.csv', 'a.xlsx', 'a.json'])(
  'rejects incompatible comparison modes on %s',
  async (file) => {
    const r = await executeCli(
      [
        'data',
        'compare',
        file,
        'b.ndjson',
        '--key',
        'id',
        '--json-types',
        '--jsonl',
        ...(file === 'a.json' ? ['--formulas'] : []),
      ],
      { cwd }
    );
    expect(r.stdout).toBe('');
    expect(JSON.parse(r.stderr).error.code).toBe('OPTION_VALUE_INVALID');
  }
);

it('keeps comparable nested JSON stable and refuses repeated names or ambiguous headers', async () => {
  await save('a.json', '{"id":0,"o":{"__proto__":[2],"a":"b"}}');
  await save('b.ndjson', '{"o":{"a":"\\u0062","__proto__":[ 2 ]},"id":0}');
  expect(JSON.parse((await run('--json')).stdout).identical).toBe(true);
  for (const text of [
    '{"id":0,"o":{"tag":"private","\\u0074ag":"ok"}}',
    '{"id":0," o":"private"}',
  ]) {
    await save('b.ndjson', text);
    const r = await run('--jsonl');
    expect(r.stdout).toBe('');
    expect(JSON.parse(r.stderr).error.code).toBe('DATA_READ_FAILED');
    expect(r.stderr).not.toContain('private');
  }
});

it('rejects duplicate keys after string decoding but permits the same spelling in another type', async () => {
  await save('b.ndjson', '{"id":"1"}\n{"id":1}\n{"id":"\\u0031"}');
  const response = await run('--jsonl');
  expect(response.stdout).toBe('');
  expect(JSON.parse(response.stderr).error.why).toContain('Records 1 and 3');
});

it('handles the nesting limit predictably without changing text-mode inputs', async () => {
  const row = (depth: number) =>
    '{"id":1,"value":' + '['.repeat(depth) + 'true' + ']'.repeat(depth) + '}';
  await save('a.json', row(128));
  await save('b.ndjson', row(128));
  expect(JSON.parse((await run('--json')).stdout).identical).toBe(true);
  await save('b.ndjson', row(129));
  const overflow = await run('--jsonl');
  expect(overflow.stdout).toBe('');
  expect(JSON.parse(overflow.stderr).error.message).toContain('128');
  expect((await executeCli([...args, '--json'], { cwd })).exitCode).toBe(0);
});

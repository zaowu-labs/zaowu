import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { prepareDocumentSearch, searchDocument } from '@zaowu-labs/doc';
import { it, expect, beforeEach, afterEach } from 'vitest';
import { writeSearch } from './search-output.js';
import { executeCli } from './run.js';

let dir: string;
let file: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'zw-output-'));
  file = join(dir, 'test.md');
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

it.each([true, false])('replays one source for a slow search reader (json=%s)', async (json) => {
  const source = Array.from(
    { length: 540 },
    (_, i) => '# Heading ' + i + '\nprevious\nopening\nwindow\nopening window \u202e💡\nnext\n'
  ).join('\n');
  await writeFile(file, source);
  const query = 'opening window';
  const options = { joinLines: true, context: 1 };
  const records = await prepareDocumentSearch(file, query, options);
  const expected = await searchDocument(file, query, options);
  const captured = await executeCli([
    'doc',
    'search',
    file,
    query,
    '--context',
    '1',
    '--join-lines',
    json ? '--json' : '--human',
  ]);
  const chunks: string[] = [];
  let writing = false;
  const result = await writeSearch(
    {
      json,
      async writeReport(chunk) {
        expect(writing).toBe(false);
        writing = true;
        if (!chunks.length) await writeFile(file, 'replacement');
        await setImmediate();
        chunks.push(chunk);
        writing = false;
      },
    },
    records
  );
  expect(result).toMatchObject({ stdout: '', exitCode: 0 });
  expect(chunks.length).toBeGreaterThan(1);
  const actual = chunks.join('');
  expect(actual).toBe(captured.stdout + '\n');
  expect(actual).not.toContain('\u202e');
  expect(actual).not.toContain('replacement');
  if (json) {
    expect(JSON.parse(actual)).toEqual(expected);
    expect(expected.matches[0].section).toBe('Heading 0');
    expect(expected.matches.at(-1)?.section).toBe('Heading 539');
  } else {
    expect(actual).toContain(
      'Matches: 1080\n\n  2: previous\n> 3: opening\n> 4: window\n> 5: opening window'
    );
  }
});

it('keeps independent section cursors when an iterator pauses or closes', async () => {
  await writeFile(file, '# First\nx\n# Second\nx\n');
  const records = await prepareDocumentSearch(file, 'x', { context: 1 });
  const first = records[Symbol.iterator]();
  first.next();
  const expected = [...records];
  expect(first.next().value).toMatchObject({ line: 1, section: 'First' });
  first.return();
  expect([...records]).toEqual(expected);
});

it('stops the report on the first rejected write', async () => {
  await writeFile(file, 'match\n'.repeat(5000));
  const records = await prepareDocumentSearch(file, 'match');
  let writes = 0;
  await expect(
    writeSearch(
      {
        json: true,
        async writeReport() {
          writes++;
          throw new Error('closed');
        },
      },
      records
    )
  ).rejects.toThrow('closed');
  expect(writes).toBe(1);
});

import { ok as assert } from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createPdfFixture } from '../evaluation/formats.mjs';
import { readLines } from '../contracts/semantics.mjs';
export function verifyDocuments(zw, appDir, root) {
  for (const [name, value] of [
    ['first', '50'],
    ['second', '49'],
  ])
    writeFileSync(
      path.join(appDir, name + '.csv'),
      'id,note\n1,' + '界'.repeat(180) + value + '\n',
      { flag: 'wx' }
    );
  const pair = ['first.csv', 'second.csv'];
  const cell = JSON.parse(zw(['data', 'compare', ...pair, '--key', 'id', '--json'])).examples
    .changed[0].cells[0];
  assert(cell.difference.before.start === 181 && cell.difference.after.text === '49');
  const prose = pair.map((file) => file + '.txt');
  for (const [i, file] of prose.entries())
    writeFileSync(path.join(appDir, file), '🔎'.repeat(90) + (i ? '49' : '50'), { flag: 'wx' });
  const note = readLines(zw(['doc', 'compare', ...prose, '--jsonl']))[3];
  assert(note.difference.before.start === 91 && note.difference.before.text === '50');
  const guide = path.join(root, 'examples/docs/status.md');
  const compare = [
    'doc',
    'compare',
    guide,
    path.join(root, 'examples/docs/status-revised.md'),
    '--context',
    '1',
  ];
  const diff = JSON.parse(zw([...compare, '--json']));
  const changes = readLines(zw([...compare, '--jsonl']));
  assert(
    diff.removed === 1 &&
      diff.added === 1 &&
      diff.changes[2].before.line === 5 &&
      changes.at(-1).unchanged === 6,
    'Installed document comparison must preserve both line evidence and totals.'
  );
  const exact = JSON.parse(zw(['doc', 'search', guide, 'active', '--whole-word', '--json']));
  const excerpt = JSON.parse(
    zw(['doc', 'summary', guide, '--focus', 'active', '--whole-word', '--json'])
  );
  assert(
    exact.matches.length === 1 &&
      excerpt.evidence.length === 1 &&
      excerpt.evidence[0].line === 5 &&
      exact.wholeWord &&
      excerpt.wholeWord,
    'Installed search and summary must agree on whole words.'
  );
  const found = JSON.parse(zw(['doc', 'search', 'fields.docx', 'sample_id', '--json']));
  assert(
    found.matches[0]?.line === 2 && found.matches[0].text === 'Rename sample_id to run_id.',
    'Installed DOCX search must preserve field names in plain text.'
  );

  writeFileSync(
    path.join(appDir, 'phrase.pdf'),
    createPdfFixture('release\fwindow\nrelease\nwindow\nend')
  );
  const focus = JSON.parse(
    zw(['doc', 'summary', 'phrase.pdf', '--focus', 'release window', '--json'])
  );
  assert(
    focus.evidence.length === 1 &&
      focus.evidence[0].page === 2 &&
      focus.evidence[0].text === 'release\nwindow',
    'Installed summary should find a wrapped phrase on the correct page.'
  );
  const absent = JSON.parse(zw(['doc', 'search', 'phrase.pdf', ' of ', '--json']));
  assert(!absent.matches.length, 'Do not count generated PDF separators.');

  const phrase = JSON.parse(
    zw(['doc', 'search', 'phrase.pdf', 'release window', '--join-lines', '--json'])
  );
  assert(
    phrase.matches.length === 1 && phrase.matches[0].page === 2,
    'Installed search must respect page boundaries.'
  );

  const hits = readLines(
    zw(['doc', 'search', 'phrase.pdf', 'release window', '--join-lines', '--jsonl'])
  );
  assert(
    hits.length === 3 &&
      hits[0].command === 'doc search' &&
      hits[1].page === 2 &&
      hits[2].matches === 1,
    'Installed search must stream page evidence and totals.'
  );

  const scanInput = path.join(root, 'examples', 'docs', 'scan.pdf');
  const preview = JSON.parse(zw(['doc', 'scan', scanInput, '--pages', '2', '--json']));
  assert(
    preview.status === 'preview' && preview.operationPlan.network.length === 0,
    'Installed OCR should preview locally.'
  );
  if (process.platform === 'darwin') {
    const raw = zw(['doc', 'scan', scanInput, '--pages', '2', '--yes', '--raw']);
    assert(
      raw.includes('周五') && !/first column/i.test(raw),
      'Installed OCR helper should read the selected page only.'
    );
  }

  const notes = path.join(root, 'examples', 'docs', 'deliveries.md');
  const decision = JSON.parse(
    zw(['doc', 'summary', notes, '--focus', '运费', '--points', '2', '--json'])
  );
  const context = JSON.parse(zw(['doc', 'search', notes, '运费', '--context', '1', '--json']));
  assert(
    decision.evidence.length === 2 &&
      decision.evidence.every((e) =>
        context.context.some((line) => line.line === e.line && line.text === e.text)
      ),
    'Installed summary excerpts must match the source lines returned by search.'
  );

  writeFileSync(path.join(appDir, 'source.html'), '<p>See <a href="./orders">orders</a>.</p>');
  assert(
    JSON.parse(zw(['doc', 'extract', 'source.html', '--json'])).links[0] === './orders',
    'Installed extraction must preserve the relative anchor.'
  );
  assert(
    zw(['doc', 'convert', 'source.html', '--raw']) === 'See [orders](./orders).',
    'Installed conversion must preserve the linked label.'
  );

  writeFileSync(path.join(appDir, 'weekly.txt'), '本周完成了表格导入功能，修复了两个数据错误。');
  assert(
    JSON.parse(zw(['doc', 'summary', 'weekly.txt', '--json'])).wordCount > 8,
    'Installed summaries must segment unspaced Chinese prose.'
  );
}

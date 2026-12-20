import { ok as assert } from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createPdfFixture } from '../evaluation/formats.mjs';
import { importBuiltPackage } from './runner.mjs';
import path from 'node:path';
import process from 'node:process';

/** @param {import("./runner.mjs").Contracts} context */
export async function verifyDoc({
  root,
  fixture,
  validators,
  assertValid,
  runCliJson,
  runCliErrorJson,
  runLines,
}) {
  const doc = await importBuiltPackage('doc');
  const old = path.join(root, 'examples/docs/status.md'),
    revision = path.join(root, 'examples/docs/status-revised.md');
  const compare = ['doc', 'compare', old, revision, '--context', '2', '--strict'];
  const report = runCliJson(compare, { exit: 1 });
  assertValid('docCompare', report);
  assertValid('docCompare', await doc.compareDocuments(old, revision));
  const stream = runLines('docCompareLines', compare, { exit: 1 });
  assert(
    JSON.stringify(stream.slice(1, -1)) === JSON.stringify(report.changes) && !report.identical,
    'Document stream must match all report records.'
  );
  const same = ['doc', 'compare', old, old, '--ignore-space-change', '--strict'];
  assertValid('docCompare', runCliJson(same));
  assert(runLines('docCompareLines', same).length === 2, 'No edit records for identical text.');
  runCliErrorJson(['doc', 'compare', old], 'TARGET_REQUIRED');
  runCliErrorJson(['doc', 'compare', old, 'missing.docx', '--jsonl'], 'DOCUMENT_READ_FAILED');
  runCliErrorJson([...compare, '--context', '6'], 'OPTION_VALUE_INVALID');
  assert(
    !validators.docCompare({ ...report, strictPassed: true }) &&
      !validators.docCompareLines({ type: 'added', after: { text: 'x', line: 0 } }),
    'Reject invalid strict decisions or source lines.'
  );

  runCliErrorJson(['doc', 'search', 'missing.txt', 'word', '--jsonl'], 'DOCUMENT_READ_FAILED');

  const documentPath = path.join(root, 'examples', 'docs', 'report.md');

  const packageFixture = await fixture('doc');
  const pair = ['before', 'after'].map((name) => path.join(packageFixture, name + '.txt'));
  await writeFile(pair[0], 'x'.repeat(180) + '🔎');
  await writeFile(pair[1], 'x'.repeat(180) + '📎');
  const argsLong = ['doc', 'compare', ...pair];
  const longReport = runCliJson(argsLong);
  assertValid('docCompare', longReport);
  const added = runLines('docCompareLines', argsLong)[3];
  assert(
    added.difference.before.start === 181 &&
      added.difference.before.text === '🔎' &&
      longReport.changes[2].difference.after.text === '📎'
  );
  for (const edit of [
    { count: -1 },
    { start: 0 },
    { text: '📎'.repeat(65) },
    { count: 0 },
    { text: '' },
  ])
    assert(
      !validators.docCompareLines({
        ...added,
        difference: { ...added.difference, after: { ...added.difference.after, ...edit } },
      })
    );

  const documentSummary = await doc.summarizeDocument(documentPath);
  const documentExtract = await doc.extractDocument(documentPath);
  const documentOutline = await doc.outlineDocument(documentPath);
  const documentSearch = await doc.searchDocument(documentPath, 'ZaoWu');
  const documentConversion = await doc.convertDocument(documentPath, {
    outputPath: path.join(packageFixture, 'report.txt'),
  });

  assertValid('docSummary', documentSummary);
  assertValid('docExtract', documentExtract);
  assertValid('docOutline', documentOutline);
  assertValid('docSearch', documentSearch);
  assertValid('docConvert', documentConversion);
  assert(documentConversion.schemaVersion === 1, 'doc convert result schemaVersion must be 1.');
  assert(documentConversion.status === 'preview', 'doc convert package output should preview.');

  const cliDocSummary = runCliJson(['doc', 'summary', documentPath]);
  const cliDocExtract = runCliJson(['doc', 'extract', documentPath]);
  const cliDocConvert = runCliJson(['doc', 'convert', documentPath]);
  const cliDocOutline = runCliJson(['doc', 'outline', documentPath]);
  const cliDocSearch = runCliJson(['doc', 'search', documentPath, 'ZaoWu']);

  assertValid('docSummary', cliDocSummary);
  assertValid('docExtract', cliDocExtract);
  assertValid('docConvert', cliDocConvert);
  assertValid('docOutline', cliDocOutline);
  assertValid('docSearch', cliDocSearch);
  assert(cliDocConvert.schemaVersion === 1, 'CLI doc convert schemaVersion must be 1.');
  assert(
    cliDocConvert.operationPlan?.confirmationRequired === false,
    'CLI doc convert without an output path should not require confirmation.'
  );
  assert(
    cliDocConvert.operationPlan?.subjects?.some((subject) =>
      /^content-sha256:[a-f0-9]{64}$/.test(subject)
    ),
    'CLI doc convert operation plan should bind the converted content hash.'
  );

  assertValid('docSearch', runCliJson(['doc', 'search', documentPath, 'ZaoWu', '--context', '1']));
  assertValid(
    'docSummary',
    runCliJson(['doc', 'summary', documentPath, '--focus', 'ZaoWu', '--points', '1'])
  );

  const status = path.join(root, 'examples/docs/status.md');
  const words = ['doc', 'search', status, 'active', '--whole-word'];
  const wordSearch = runCliJson(words);
  assertValid('docSearch', wordSearch);
  const wordStream = runLines('docSearchLines', words);
  const wordSummary = runCliJson(['doc', 'summary', status, '--focus', 'active', '--whole-word']);
  assertValid('docSummary', wordSummary);
  assert(
    wordSearch.wholeWord &&
      wordStream[0].wholeWord &&
      wordSummary.wholeWord &&
      wordSearch.matches.length === 1 &&
      wordStream.at(-1).matches === 1 &&
      wordSummary.evidence[0].line === 5,
    'Exact term scope should agree across document output modes.'
  );
  runCliErrorJson(['doc', 'summary', status, '--whole-word'], 'OPTION_VALUE_INVALID');

  const wrapped = path.join(packageFixture, 'wrapped.pdf');
  await writeFile(wrapped, createPdfFixture('release\fwindow\nrelease\nwindow\nend'));
  const joined = runCliJson([
    'doc',
    'search',
    wrapped,
    'release window',
    '--join-lines',
    '--context',
    '1',
  ]);
  assertValid('docSearch', joined);
  const focused = runCliJson(['doc', 'summary', wrapped, '--focus', 'release window']);
  assertValid('docSummary', focused);
  assert(
    focused.evidence.length === 1 &&
      focused.evidence[0].page === 2 &&
      focused.evidence[0].endLine === joined.matches[0].endLine &&
      focused.evidence[0].text === joined.matches[0].text,
    'Focused summary and search should agree on the wrapped PDF citation.'
  );
  const hits = runLines('docSearchLines', [
    'doc',
    'search',
    wrapped,
    'release window',
    '--join-lines',
    '--context',
    '1',
  ]);
  assert(
    hits.find((r) => r.type === 'match').page === 2 &&
      hits.at(-1).context === joined.context.length,
    'Missing PDF context.'
  );
  assert(
    !validators.docSearchLines({ type: 'match', line: 0, text: 'bad' }),
    'Reject zero-based source lines.'
  );
  assert(
    joined.joinLines &&
      joined.matches.length === 1 &&
      joined.matches[0].page === 2 &&
      joined.matches[0].endLine === joined.matches[0].line + 1,
    'Expected one two-line phrase on page two.'
  );

  const scanArgs = [
    'doc',
    'scan',
    path.join(root, 'examples', 'docs', 'scan.pdf'),
    '--focus',
    '周五',
  ];
  const scanPreview = runCliJson([...scanArgs, '--dry-run']);
  assertValid('docScan', scanPreview);
  assert(scanPreview.status === 'preview' && !scanPreview.pages, 'OCR must wait for confirmation.');
  if (process.platform === 'darwin') {
    const scanned = runCliJson([
      ...scanArgs,
      '--yes',
      '--plan-fingerprint',
      scanPreview.operationPlan.fingerprint,
    ]);
    assertValid('docScan', scanned);
    const english = scanned.pages[0].lines.map((line) => line.text).join(' ');
    assert(
      scanned.totalPages === 2 &&
        scanned.pages[0].order === 'columns' &&
        /first.*maps.*record.*second.*notes.*target/i.test(english),
      'The image-only fixture should read down each column.'
    );
    assert(
      scanned.evidence.some((e) => e.page === 2 && e.text.includes('周五')),
      'Focused recognition should locate the Chinese note on the second page.'
    );
  }

  const documentTables = runCliJson([
    'doc',
    'tables',
    path.join(root, 'examples', 'docs', 'measurements.html'),
  ]);
  assertValid('docTables', documentTables);
  assert(
    documentTables.tables[0].spans.length === 1,
    'Table structure must preserve merged labels.'
  );

  runCliErrorJson(['doc', 'convert', 'README.md', '--output'], 'OPTION_VALUE_REQUIRED');
  runCliErrorJson(['doc', 'convert', 'README.md', '--format', 'pdf'], 'OPTION_VALUE_INVALID');
}

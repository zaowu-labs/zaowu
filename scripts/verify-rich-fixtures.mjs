/* global console */
import {
  XLSX,
  createPdfFixture,
  createRuledPdfFixture,
  writeDocxFixture,
} from './evaluation/formats.mjs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliEntry = path.join(root, 'packages', 'cli', 'dist', 'index.js');
const scratch = mkdtempSync(path.join(tmpdir(), 'zaowu-rich-fixtures-'));
const assert = (condition, message) => {
  if (!condition) {
    throw new Error(message);
  }
};

const runJson = (args) =>
  JSON.parse(
    execFileSync('node', [cliEntry, ...args, '--json'], {
      cwd: scratch,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  );

const writeXlsxFixture = (filePath) => {
  const workbook = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ['region', 'amount', 'active'],
      ['north', 1200, true],
      ['south', 950, false],
      ['unknown', null, true],
    ]),
    'Details'
  );
  workbook.Sheets.Details.B2.z = '000000';
  XLSX.writeFile(workbook, filePath);
};

try {
  const pdfPath = path.join(scratch, 'fixture.pdf');
  const docxPath = path.join(scratch, 'fixture.docx');
  const xlsxPath = path.join(scratch, 'sales.xlsx');

  writeFileSync(
    pdfPath,
    createPdfFixture('ZaoWu PDF Fixture\n-- 4 of 7 --\fDecision: retain both copies.')
  );
  await writeDocxFixture(docxPath, 'ZaoWu DOCX Fixture');
  writeXlsxFixture(xlsxPath);

  const grid = path.join(scratch, 'grid.pdf');
  writeFileSync(grid, createRuledPdfFixture());
  const tables = runJson(['doc', 'tables', grid]);
  const table = tables.tables[0];
  assert(
    tables.tableCount === 1 &&
      table.page === 2 &&
      table.spans[0]?.rowSpan === 2 &&
      table.rows[1].join('|') === '|7',
    'Respect merged PDF labels and skip the cover.'
  );
  const direct = runJson([
    'data',
    'analyze',
    grid,
    '--table',
    '1',
    '--metric',
    'value',
    '--group-by',
    'series',
    '--fill-merged',
    'series',
    '--trace',
  ]);
  const cell = direct.trace.items[0]?.location;
  assert(
    direct.grouping.groups[0]?.average === 5 &&
      cell?.page === 2 &&
      cell.row === 4 &&
      cell.column === 2,
    'Locate the invalid number on the original PDF page.'
  );
  const pdfSearch = runJson(['doc', 'search', pdfPath, 'fixture']);
  assert(
    pdfSearch.matches?.some((match) => match.text === 'ZaoWu PDF Fixture'),
    'PDF fixture should be searchable through the CLI.'
  );

  const cited = runJson(['doc', 'summary', pdfPath, '--focus', 'decision']);
  const where = runJson(['doc', 'search', pdfPath, 'decision', '--context', '1']);
  assert(
    cited.evidence?.[0]?.page === 2 &&
      cited.evidence[0].line === where.matches?.[0]?.line &&
      where.context?.some((e) => e.text === cited.summary && e.page === 2),
    'PDF evidence and search must match the second page even with a false footer.'
  );
  const docxSummary = runJson(['doc', 'summary', docxPath]);
  assert(
    docxSummary.summary === 'ZaoWu DOCX Fixture',
    'DOCX fixture should be summarized through the CLI.'
  );

  const outline = runJson(['doc', 'outline', docxPath]);
  assert(
    outline.outline?.[0]?.title === 'Fixture Report',
    'DOCX headings must survive compiled CLI extraction.'
  );
  assert(docxSummary.method === 'extractive', 'Document summaries must disclose the local method.');
  const analysis = runJson(['data', 'analyze', xlsxPath, '--sheet', 'Details']);
  const amount = analysis.numericColumns?.find((column) => column.column === 'amount');
  assert(
    amount?.count === 2 && amount?.missingCount === 1 && amount?.average === 1075,
    'XLSX numeric analysis must explain missing cells.'
  );

  const xlsxSchema = runJson(['data', 'schema', xlsxPath, '--sheet', 'Details']);
  assert(
    xlsxSchema.columns?.some((column) => column.column === 'amount' && column.type === 'number'),
    'XLSX fixture should infer numeric columns through the CLI.'
  );

  const xlsxSample = runJson(['data', 'sample', xlsxPath, '--sheet', 'Details', '--rows', '1']);
  assert(xlsxSample.rows?.[0]?.region === 'north', 'XLSX fixture should sample rows.');
  const displayed = runJson(['data', 'sample', xlsxPath, '--display-values', '--rows', '1']);
  assert(
    displayed.cellMode === 'display' && displayed.rows[0].amount === '001200',
    'The compiled CLI must preserve a formatted XLSX value when requested.'
  );
  const exportPath = path.join(scratch, 'formatted.csv');
  const cleanArgs = ['data', 'clean', xlsxPath, '--display-values', '--output', exportPath];
  const preview = runJson(cleanArgs);
  const confirmed = runJson([
    ...cleanArgs,
    '--yes',
    '--plan-fingerprint',
    preview.operationPlan.fingerprint,
  ]);
  assert(
    confirmed.wroteFile && confirmed.content.includes('north,001200'),
    'Confirmation must use the worksheet representation from the export preview.'
  );
  const docText = runJson(['doc', 'convert', docxPath, '--format', 'text']).content;
  const rawDoc = execFileSync(
    'node',
    [cliEntry, 'doc', 'convert', docxPath, '--format', 'text', '--raw'],
    { cwd: scratch, encoding: 'utf8' }
  );
  assert(
    rawDoc === docText && rawDoc.includes('ZaoWu DOCX Fixture'),
    'Raw DOCX output must equal the converted text.'
  );

  console.log('ZaoWu rich fixtures: ok');
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

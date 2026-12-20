import { Buffer } from 'node:buffer';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSZip, XLSX, writeDocxGrid } from './formats.mjs';

// A package can lose its only test without removing the test path from a diff.
// Reuse the same worktree to verify a failing state and the repair.
function testChanges({ cwd, put, git, check }) {
  const dir = 'packages/units/src';
  mkdirSync(join(cwd, dir), { recursive: true });
  const source = dir + '/scale.ts',
    spec = dir + '/scale.test.ts';
  put(source, 'export const factor=1;\n');
  put(spec, 'verify(1);\n');
  git('add', '--', '.');
  put(source, 'export const factor=2;\n');
  const flags = ['dev', 'review', '--worktree', '--impact', '--strict'];
  const verdict = (r) => [
    r.strictPassed,
    r.findings.filter((f) => f.category === 'test').map((f) => f.title),
  ];
  put(spec, '');
  check(
    'dev',
    'reject a package change with only a removed assertion',
    flags,
    [false, ['Tests not detected', 'Package tests not detected']],
    verdict,
    { exit: 1 }
  );
  put(spec, 'test.skip("units",verify);\n');
  check(
    'dev',
    'identify disabled coverage without disclosing test names',
    flags,
    [false, ['Disabled test marker added']],
    verdict,
    { exit: 1 }
  );
  put(spec, 'verify(2);\n');
  check('dev', 'accept the revised package test', flags, [true, []], verdict);
}

async function parts({ cwd, put, check }) {
  const table = [
    ['id', 'score'],
    ['MARK', '42'],
  ];
  const sheet = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(sheet, XLSX.utils.aoa_to_sheet(table), 'Readings');
  const word = join(cwd, 'ids.docx');
  await writeDocxGrid(word, table);
  for (const [ext, part, data] of [
    ['docx', 'word/document.xml', readFileSync(word)],
    ['xlsx', 'xl/worksheets/sheet1.xml', XLSX.write(sheet, { type: 'buffer', bookType: 'xlsx' })],
  ]) {
    const file = 'unicode.' + ext;
    const zip = await JSZip.loadAsync(data);
    const xml = await zip.file(part).async('text');
    const body = xml.replace(/^<\?xml[^>]*>\s*/, '').replace('MARK', '测量🌟');
    const utf16 = Buffer.from('\ufeff<?xml version="1.0" encoding="UTF-16"?>' + body, 'utf16le');
    zip.file(part, utf16.swap16());
    put(file, await zip.generateAsync({ type: 'nodebuffer' }));
    const doc = ext === 'docx',
      domain = doc ? 'doc' : 'data';
    const args = doc ? ['doc', 'tables', file] : ['data', 'sample', file];
    const id = (r) => (doc ? r.tables[0].rows[0][0] : r.rows[0].id);
    check(domain, 'preserve a UTF-16BE identifier in ' + ext, args, '测量🌟', id);
    const bytes = Buffer.from(xml);
    const index = bytes.indexOf('MARK');
    if (index < 0) throw new Error('Missing identifier in generated table.');
    bytes[index] = 0xff;
    zip.file(part, bytes);
    put(file, await zip.generateAsync({ type: 'nodebuffer' }));
    check(
      domain,
      'reject invalid bytes before reporting ' + ext + ' identifiers',
      args,
      [doc ? 'DOCUMENT_READ_FAILED' : 'DATA_READ_FAILED', true, true],
      (r) => [r.error.code, r.error.why.includes(file), r.error.why.includes(part)],
      { error: true, exit: 1 }
    );
  }
}

export async function inputIntegrity(context) {
  testChanges(context);
  await parts(context);
}

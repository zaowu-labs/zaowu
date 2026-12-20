import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSZip, XLSX, writeDocxGrid } from './formats.mjs';

function limits({ git, put, check }) {
  const write = (changed) =>
    put(
      'limits.ts',
      [
        'export const large = (n: bigint) => n < ' +
          (changed ? '9007199254740993n' : '9007199254740992n') +
          ';',
        'export const same = (n: bigint) => n < ' + (changed ? '16n' : '0x10n') + ';',
        'export const lower = (n: number) => (' + (changed ? '-.25' : '-.24') + ') <= n;',
        'export const call = (n: number) => Math.floor(' + (changed ? '15' : '14') + ') <= n;',
        '',
      ].join('\n')
    );
  write(false);
  git('add', '--', '.');
  write(true);
  check(
    'dev',
    'large and parenthesized limits with equivalent and call controls',
    ['dev', 'review', '--worktree', '--strict'],
    [
      [1, 'threshold'],
      [3, 'threshold'],
    ],
    (r) => r.findings.filter((f) => f.severity === 'warning').map((f) => [f.line, f.ruleId]),
    { exit: 1 }
  );
}

export async function exactValues({ cwd, git, put, check }) {
  limits({ git, put, check });
  const old = '9007199254740992',
    current = '9007199254740993';
  const key = 'P\u20117';
  const reference = 'identifiers.docx';
  await writeDocxGrid(join(cwd, reference), [
    ['id', 'reading'],
    ['P-MARK-7', current],
    ['P7', '4'],
  ]);
  const doc = await JSZip.loadAsync(readFileSync(join(cwd, reference)));
  const part = 'word/document.xml';
  doc.file(
    part,
    (await doc.file(part).async('text')).replace('-MARK-', '</w:t><w:noBreakHyphen/><w:t>')
  );
  put(reference, await doc.generateAsync({ type: 'nodebuffer' }));
  check(
    'doc',
    'retain distinct run identifiers with and without a nonbreaking hyphen',
    ['doc', 'tables', reference],
    [key, 'P7'],
    (r) => r.tables[0].rows.map((row) => row[0])
  );
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      ['id', 'reading'],
      [key, 12345],
      ['P7', 4],
    ]),
    'Readings'
  );
  const zip = await JSZip.loadAsync(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
  const sheet = 'xl/worksheets/sheet1.xml';
  const xml = await zip.file(sheet).async('text');
  for (const [name, token] of [
    ['old', old],
    ['new', current],
    ['bad', '123xyz'],
  ]) {
    zip.file(sheet, xml.replace('<v>12345</v>', '<v>' + token + '</v>'));
    put(name + '.xlsx', await zip.generateAsync({ type: 'nodebuffer' }));
  }
  const flags = ['--key', 'id', '--strict'];
  check(
    'data',
    'report an adjacent integer beyond safe precision',
    ['data', 'compare', 'old.xlsx', 'new.xlsx', ...flags, '--jsonl'],
    [key, old, current, 1, false],
    ([, change, end]) => [
      change.key,
      change.cells[0].before,
      change.cells[0].after,
      end.counts.unchanged,
      end.strictPassed,
    ],
    { exit: 1 }
  );
  check(
    'data',
    'match Word identifiers and decimal digits to saved Excel values',
    ['data', 'compare', reference, 'new.xlsx', '--table', '1', ...flags],
    [2, true],
    (r) => [r.counts.unchanged, r.strictPassed]
  );
  check(
    'data',
    'trace the rejected quantity to its worksheet position',
    ['data', 'analyze', 'new.xlsx', '--metric', 'reading', '--trace'],
    [4, 1, 'precision', { kind: 'sheet', row: 2, column: 2 }],
    (r) => [
      r.numericColumns[0].average,
      r.precisionExcludedByColumn.reading,
      r.trace.items[0].reason,
      r.trace.items[0].location,
    ]
  );
  check(
    'data',
    'stop a stream before a damaged numeric cell can supply a partial value',
    ['data', 'compare', 'old.xlsx', 'bad.xlsx', ...flags, '--jsonl'],
    ['DATA_READ_FAILED', true],
    ([r]) => [r.error.code, r.error.why.includes('Readings!B2')],
    { error: true, exit: 1 }
  );
}

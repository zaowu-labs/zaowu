import { Buffer } from 'node:buffer';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { URL } from 'node:url';
export const XLSX = createRequire(new URL('../../packages/data/package.json', import.meta.url))(
  'xlsx'
);
export const JSZip = createRequire(new URL('../../packages/doc/package.json', import.meta.url))(
  'jszip'
);

const escapeXml = (value) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');

export const writeDocxFixture = (filePath, text) =>
  writeWordBody(
    filePath,
    text
      .split('\n')
      .map((line) => '<w:p><w:r><w:t>' + escapeXml(line) + '</w:t></w:r></w:p>')
      .join('')
  );

export const writeDocxGrid = (filePath, grid) =>
  writeWordBody(
    filePath,
    '<w:tbl>' +
      grid
        .map(
          (row) =>
            '<w:tr>' +
            row
              .map(
                (text) => '<w:tc><w:p><w:r><w:t>' + escapeXml(text) + '</w:t></w:r></w:p></w:tc>'
              )
              .join('') +
            '</w:tr>'
        )
        .join('') +
      '</w:tbl>'
  );

const writeWordBody = async (filePath, body) => {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );
  zip.folder('_rels')?.file(
    '.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  zip.folder('word')?.file(
    'document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Fixture Report</w:t></w:r></w:p>
    ${body}
  </w:body>
</w:document>`
  );

  writeFileSync(filePath, await zip.generateAsync({ type: 'nodebuffer' }));
};

export function formulaWorkbook(expression, saved) {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(sheet, [['id', 'reading'], [], ['001', 1]], { origin: 'AA4' });
  sheet['!ref'] = 'AA4:AB6';
  sheet.AB6 = { t: 'n', f: expression, ...(saved === undefined ? {} : { v: saved }) };
  XLSX.utils.book_append_sheet(workbook, sheet, 'Run');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

const escapePdfText = (value) => value.replace(/[\\()]/g, '\\$&');

export const createPdfFixture = (text) =>
  createPdfPages(
    text.split('\f').map(
      (page) =>
        `BT\n/F1 11 Tf\n72 720 Td\n16 TL\n${page
          .split('\n')
          .map((line) => '(' + escapePdfText(line) + ') Tj')
          .join('\nT*\n')}\nET`
    )
  );

/** @param {(string | null)[]} [headers] A null entry inserts a page without a table. */
export function createRuledPdfFixture(headers = ['value']) {
  const text = (x, y, t) => `BT /F1 11 Tf ${x} ${y} Td (${t}) Tj ET`;
  return createPdfPages([
    text(55, 700, 'Borderless cover') + '\n' + text(220, 700, 'value'),
    ...headers.map((header, index) =>
      header === null
        ? text(55, 700, 'Break')
        : [
            'q 1 0 0 1 35 120 cm',
            '0 500 240 100 re S',
            '0 575 m 240 575 l 120 550 m 240 550 l 0 525 m 240 525 l S',
            '120 500 m 120 600 l S',
            text(10, 580, 'series'),
            text(130, 580, header),
            text(10, 555, String.fromCharCode(65 + index)),
            text(130, 555, '3'),
            text(130, 530, '7'),
            text(10, 505, String.fromCharCode(66 + index)),
            text(130, 505, 'pending'),
            'Q',
            'BT /F1 12 Tf 0 1 -1 0 20 100 Tm (margin) Tj ET',
          ].join('\n')
    ),
  ]);
}

export function createAlignedPdfFixture() {
  const rows = [
    ['bench', 'day', 'score'],
    ...Array.from({ length: 5 }, () => ['Fast', '2025-02-01', '80']),
    ['Slow', '2025-02-01', '10'],
    ['Fast', '2025-02-02', '90'],
    ...Array.from({ length: 5 }, () => ['Slow', '2025-02-02', '20']),
    ['Slow', '2025-02-02', 'pending'],
  ];
  const table = rows
    .map((row, i) =>
      row
        .map(
          (cell, j) =>
            'BT /F1 11 Tf ' + [64, 170, 330][j] + ' ' + (700 - 20 * i) + ' Td (' + cell + ') Tj ET'
        )
        .join('\n')
    )
    .join('\n');
  return createPdfPages(['BT /F1 12 Tf 65 725 Td (Cover) Tj ET', table]);
}

function createPdfPages(pages) {
  const refs = pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ');
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    `2 0 obj\n<< /Type /Pages /Kids [${refs}] /Count ${pages.length} >>\nendobj\n`,
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];
  for (const [i, stream] of pages.entries()) {
    const n = 4 + i * 2;
    objects.push(
      `${n} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${n + 1} 0 R >>\nendobj\n`,
      `${n + 1} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'ascii')} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  }

  let output = '%PDF-1.4\n';
  const offsets = [0];

  for (const object of objects) {
    offsets.push(Buffer.byteLength(output, 'ascii'));
    output += object;
  }

  const xrefOffset = Buffer.byteLength(output, 'ascii');
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;

  for (const offset of offsets.slice(1)) {
    output += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }

  output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(output, 'ascii');
}

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  convertDocument,
  DOC_DOMAIN,
  extractDocument,
  extractDocumentTables,
  outlineDocument,
  searchDocument,
  searchRecords,
  summarizeDocument,
} from './index';

const escapeXml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');

const writeDocxFixture = async (filePath: string, text: string): Promise<void> => {
  const zip = new JSZip();
  const relationships = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );
  zip.folder('_rels')?.file('.rels', relationships);
  zip.folder('word')?.file(
    'document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:r>
        <w:t>${escapeXml(text)}</w:t>
      </w:r>
    </w:p>
  </w:body>
</w:document>`
  );

  await writeFile(filePath, await zip.generateAsync({ type: 'nodebuffer' }));
};

const escapePdfText = (value: string): string => value.replace(/[\\()]/g, '\\$&');

const createPdfFixture = (text: string, paths = ''): Buffer => {
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];
  const stream = `${paths}\nBT\n/F1 18 Tf\n72 720 Td\n(${escapePdfText(text)}) Tj\nET`;

  objects.push(
    `5 0 obj\n<< /Length ${Buffer.byteLength(stream, 'ascii')} >>\nstream\n${stream}\nendstream\nendobj\n`
  );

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
};

describe('doc domain', () => {
  it('declares document workflow commands', () => {
    expect(DOC_DOMAIN.name).toBe('doc');
    expect(DOC_DOMAIN.commands.map((command) => command.name)).toEqual([
      'summary',
      'extract',
      'convert',
      'outline',
      'search',
      'compare',
      'scan',
      'tables',
    ]);
  });

  it('summarizes a Markdown document', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-'));
    const filePath = path.join(root, 'note.md');

    await writeFile(filePath, '# Title\n\nFirst line.\nSecond line.\n', 'utf8');

    try {
      await expect(summarizeDocument(filePath)).resolves.toMatchObject({
        status: 'ok',
        title: 'Title',
        wordCount: 5,
        summary: 'First line. Second line.',
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('summarizes documents with a UTF-8 BOM', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-'));
    const filePath = path.join(root, 'note.md');

    await writeFile(filePath, '\uFEFF# Demo\n\nHello world.\n', 'utf8');

    try {
      await expect(summarizeDocument(filePath)).resolves.toMatchObject({
        title: 'Demo',
        summary: 'Hello world.',
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('summarizes empty supported documents without failing', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-'));
    const filePath = path.join(root, 'empty.txt');

    await writeFile(filePath, '', 'utf8');

    try {
      await expect(summarizeDocument(filePath)).resolves.toEqual({
        schemaVersion: 1,
        status: 'ok',
        filePath,
        method: 'extractive',
        title: 'empty.txt',
        lineCount: 1,
        wordCount: 0,
        summary: 'No summary text found.',
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('extracts headings and links', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-'));
    const filePath = path.join(root, 'note.md');

    await writeFile(
      filePath,
      '---\nauthor: team\n---\n# Title\n\nSee [docs](https://example.com).\n```ts\nx\n```\n',
      'utf8'
    );

    try {
      await expect(extractDocument(filePath)).resolves.toMatchObject({
        headings: ['Title'],
        links: ['https://example.com'],
        codeBlockCount: 1,
        frontmatter: {
          author: 'team',
        },
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('converts underlined titles and prose links while retaining literal code blocks', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-text-'));
    try {
      const input = path.join(root, 'lesson.md');
      const code = ['~~~md', '# Literal', '[example](here)', '~~~', '    # Indented'];
      await writeFile(input, ['Report', '====', '', 'Read [this](notes.md).', ...code].join('\r'));
      const converted = await convertDocument(input, { format: 'text' });
      expect(converted.content).toBe(['Report', '', 'Read this.', ...code].join('\r'));
      expect((await summarizeDocument(input)).title).toBe('Report');
      expect((await searchDocument(input, 'Read')).matches[0].line).toBe(4);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('creates a heading outline', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-'));
    const filePath = path.join(root, 'note.md');

    await writeFile(filePath, '# Title\n\n## Step one\n\n### Detail\n', 'utf8');

    try {
      await expect(outlineDocument(filePath)).resolves.toMatchObject({
        outline: [
          {
            level: 1,
            title: 'Title',
            line: 1,
          },
          {
            level: 2,
            title: 'Step one',
            line: 3,
          },
          {
            level: 3,
            title: 'Detail',
            line: 5,
          },
        ],
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('searches supported documents by keyword', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-'));
    const filePath = path.join(root, 'note.md');

    await writeFile(filePath, '# Title\n\nInstall ZaoWu locally.\nRun tests.\n', 'utf8');

    try {
      await expect(searchDocument(filePath, 'zaowu')).resolves.toEqual({
        schemaVersion: 1,
        status: 'ok',
        filePath,
        keyword: 'zaowu',
        matches: [
          {
            line: 3,
            text: 'Install ZaoWu locally.',
          },
        ],
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects empty document search keywords', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-'));
    const filePath = path.join(root, 'note.md');

    await writeFile(filePath, '# Title\n\nInstall ZaoWu locally.\n', 'utf8');

    try {
      await expect(searchDocument(filePath, '   ')).rejects.toThrow('Search keyword is required.');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('keeps metadata and fenced examples out of summaries and outlines', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-markdown-'));
    const filePath = path.join(root, 'report.md');
    try {
      await writeFile(
        filePath,
        '---\nauthor: team\n---\n# Report\n```md\n# Fake heading\n```\nReal prose.\n~~~js\ncode()\n~~~\n## Actions #\nNext action.'
      );
      await expect(summarizeDocument(filePath)).resolves.toMatchObject({
        method: 'extractive',
        summary: 'Real prose. Next action.',
      });
      await expect(extractDocument(filePath)).resolves.toMatchObject({
        headings: ['Report', 'Actions'],
        codeBlockCount: 2,
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('reads real PDF text content', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-'));
    const filePath = path.join(root, 'fixture.pdf');

    await writeFile(filePath, createPdfFixture('ZaoWu PDF Fixture'));

    try {
      await expect(searchDocument(filePath, 'fixture')).resolves.toMatchObject({
        status: 'ok',
        matches: expect.arrayContaining([
          {
            line: 1,
            text: 'ZaoWu PDF Fixture',
            page: 1,
          },
        ]),
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 20_000);

  it('searches the source page even if its only content resembles an export separator', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zw-physical-'));
    const file = path.join(root, 'footer.pdf');
    try {
      await writeFile(file, createPdfFixture('-- 1 of 1 --'));
      const row = { line: 1, text: '-- 1 of 1 --', page: 1 };
      for (const joinLines of [false, true]) {
        const result = await searchDocument(file, 'of', { joinLines, context: 5 });
        expect(result.matches).toEqual([row]);
        expect(result.context).toEqual([row]);
      }
      const info = await summarizeDocument(file, { focus: 'of' });
      expect(info.wordCount).toBe(3);
      expect(info.evidence).toEqual([row]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 20_000);

  it('explains OCR for an image-only PDF and restores runtime globals after concurrent reads', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-pdf-'));
    const empty = path.join(root, 'scanned.pdf');
    const text = path.join(root, 'text.pdf');
    const keys = ['DOMMatrix', 'ImageData', 'Path2D'] as const;
    const before = keys.map((key) => ({ had: key in globalThis, value: globalThis[key] }));
    try {
      await writeFile(empty, createPdfFixture(''));
      await writeFile(text, createPdfFixture('Concurrent PDF text'));
      await expect(summarizeDocument(empty)).rejects.toMatchObject({
        code: 'DOCUMENT_TEXT_UNAVAILABLE',
        fix: expect.stringContaining('OCR'),
      });
      const grid = path.join(root, 'grid.pdf');
      await writeFile(
        grid,
        createPdfFixture('Item', '50 650 220 100 re S 50 700 m 270 700 l S 160 650 m 160 750 l S')
      );
      const [report, emptyGrid] = await Promise.all([
        extractDocumentTables(grid),
        extractDocumentTables(empty),
        summarizeDocument(text),
        summarizeDocument(text),
      ]);
      expect(report.tables).toMatchObject([{ page: 1, headers: ['Item', ''], rows: [['', '']] }]);
      expect(emptyGrid.tables).toEqual([]);
      expect(keys.map((key) => ({ had: key in globalThis, value: globalThis[key] }))).toEqual(
        before
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 20_000);

  it('reads real DOCX text content', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-'));
    const filePath = path.join(root, 'fixture.docx');

    await writeDocxFixture(filePath, 'ZaoWu DOCX Fixture');

    try {
      await expect(summarizeDocument(filePath)).resolves.toMatchObject({
        status: 'ok',
        title: 'fixture.docx',
        summary: 'ZaoWu DOCX Fixture',
      });
      await expect(searchDocument(filePath, 'docx')).resolves.toMatchObject({
        matches: [
          {
            line: 1,
            text: 'ZaoWu DOCX Fixture',
          },
        ],
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects damaged PDF and DOCX files consistently', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-'));
    const pdfPath = path.join(root, 'damaged.pdf');
    const docxPath = path.join(root, 'damaged.docx');

    await writeFile(pdfPath, 'not a pdf', 'utf8');
    await writeFile(docxPath, 'not a docx', 'utf8');

    try {
      await expect(extractDocumentTables(pdfPath)).rejects.toMatchObject({
        code: 'DOCUMENT_READ_FAILED',
      });
      await expect(summarizeDocument(pdfPath)).rejects.toThrow('Could not read document.');
      await expect(summarizeDocument(docxPath)).rejects.toThrow('Could not read document.');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('previews document conversion without writing by default', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-'));
    const filePath = path.join(root, 'note.md');
    const outputPath = path.join(root, 'note.txt');

    await writeFile(filePath, '# Title\n\nSee [docs](https://example.com).\n', 'utf8');

    try {
      await expect(convertDocument(filePath, { outputPath })).resolves.toMatchObject({
        status: 'preview',
        format: 'text',
        wroteFile: false,
        content: 'Title\n\nSee docs.\n',
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('writes converted documents only after confirmation', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-'));
    const filePath = path.join(root, 'note.md');
    const outputPath = path.join(root, 'note.txt');

    await writeFile(filePath, '# Title\n\nSee [docs](https://example.com).\n', 'utf8');

    try {
      await expect(convertDocument(filePath, { outputPath, yes: true })).resolves.toMatchObject({
        status: 'ok',
        outputPath,
        format: 'text',
        wroteFile: true,
        content: 'Title\n\nSee docs.\n',
      });
      await expect(readFile(outputPath, 'utf8')).resolves.toBe('Title\n\nSee docs.\n');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('refuses to overwrite document inputs or existing outputs', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-'));
    const filePath = path.join(root, 'note.md');
    const outputPath = path.join(root, 'note.txt');

    await writeFile(filePath, '# Title\n\nBody.\n', 'utf8');
    await writeFile(outputPath, 'existing', 'utf8');

    try {
      await expect(convertDocument(filePath, { outputPath: filePath, yes: true })).rejects.toThrow(
        'Document output path conflicts with input path.'
      );
      await expect(convertDocument(filePath, { outputPath, yes: true })).rejects.toThrow(
        'Document output file already exists.'
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects unsupported document formats', async () => {
    await expect(summarizeDocument('slides.pptx')).rejects.toThrow(
      'Document format is not supported yet.'
    );
  });

  it('converts an HTML document while preserving headings and readable tables', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-doc-'));
    const filePath = path.join(root, 'test.html');

    await writeFile(
      filePath,
      [
        '<html><head><title>Test</title><style>body { color: red; }</style></head>',
        '<body><h1>Hello</h1><p>World &amp; code</p>',
        '<p>caf&#233; na&#xEF;ve &#8212; dash</p>',
        '<table><tr><th>Name</th><th>Amount</th></tr><tr><td>A</td><td>10</td></tr></table>',
        '</body></html>',
      ].join(''),
      'utf8'
    );

    try {
      await expect(convertDocument(filePath)).resolves.toMatchObject({
        status: 'ok',
        content: '# Hello\nWorld & code\ncafé naïve — dash\nName | Amount\nA | 10',
      });
      await expect(outlineDocument(filePath)).resolves.toMatchObject({
        outline: [
          {
            level: 1,
            title: 'Hello',
            line: 1,
          },
        ],
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

it('uses the same prose links for extraction and conversion, including titles and balanced destinations', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'zw-md-sources-'));
  const file = path.join(root, 'report.md');
  try {
    const ticks = String.fromCharCode(96);
    const prefix = ['---', 'source: "[author](ignored)"', '---', '# Weekly'];
    const prose = [
      'Read [guide](manual(v2).md "May edition") and [next](<relative path>),',
      'see [this\\] note](a\\(b\\)) or [two',
      'lines](destination).',
      ticks +
        '[literal](code)' +
        ticks +
        ' and ' +
        ticks.repeat(2) +
        'example ' +
        ticks +
        ' [literal](also-code)' +
        ticks.repeat(2) +
        '.',
    ];
    const code = ['~~~md', '[example](fenced)', '~~~', '    [literal](indented)'];
    await writeFile(file, [...prefix, ...prose, ...code].join('\r\n'));
    expect(await extractDocument(file)).toMatchObject({
      links: ['manual(v2).md', 'relative path', 'a(b)', 'destination'],
      headings: ['Weekly'],
      codeBlockCount: 1,
    });
    const text = (await convertDocument(file, { format: 'text' })).content;
    expect(text).toContain('Read guide and next,\r\nsee this] note or two\r\nlines.');
    expect(text).toContain(prose.at(-1));
    expect(text).toContain(code.join('\r\n'));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('resolves referenced images, linked images and autolinks in document order', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'zw-handbook-'));
  try {
    const file = path.join(root, 'notes.md');
    await writeFile(
      file,
      '[![manual][Cover]](manual.pdf) and [the manual][DOCS] and [Cover][].\nSee <https://example.org> or <info@example.org>.\n\n[cover]: <cover image.png> "Cover"\n[docs]: manual.pdf\n[docs]: duplicate.pdf\n'
    );
    expect((await extractDocument(file)).links).toEqual([
      'manual.pdf',
      'cover image.png',
      'manual.pdf',
      'cover image.png',
      'https://example.org',
      'mailto:info@example.org',
    ]);
    expect((await convertDocument(file, { format: 'text' })).content.trim()).toBe(
      'manual and the manual and Cover.\nSee https://example.org or info@example.org.'
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('derives HTML structure from elements and preserves preformatted content during export', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'zw-html-structure-'));
  try {
    const file = path.join(root, 'article.html');
    await writeFile(
      file,
      '<p># literal</p><h2>Rotating\n <em>machinery</em></h2><p>===</p><pre>  example [x]\n~~~\n# code</pre><p>End.</p>'
    );
    expect((await outlineDocument(file)).outline).toEqual([
      { level: 2, title: 'Rotating machinery', line: 2 },
    ]);
    expect(await extractDocument(file)).toMatchObject({
      headings: ['Rotating machinery'],
      frontmatter: {},
      codeBlockCount: 1,
    });
    expect((await summarizeDocument(file)).summary).toBe('# literal === End.');
    const markdown = (await convertDocument(file)).content;
    expect(markdown).toContain('\\# literal\n## Rotating machinery\n\\===');
    expect(markdown).toContain('~~~~\n  example [x]\n~~~\n# code\n~~~~');
    const roundtrip = path.join(root, 'export.md');
    await writeFile(roundtrip, markdown);
    expect((await extractDocument(roundtrip)).headings).toEqual(['Rotating machinery']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('captures one query for a long overlapping term and its report while reading', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'zw-word-'));
  try {
    const file = path.join(dir, 'long.txt');
    const token = 'ab'.repeat(15000);
    await writeFile(file, 'ab'.repeat(100000) + '\n' + token);
    const options = { wholeWord: true, focus: token, context: 1 };
    const found = searchDocument(file, token, options);
    const summary = summarizeDocument(file, options);
    options.wholeWord = false;
    options.focus = 'changed';
    options.context = 0;
    const result = await found;
    const records = [...(await searchRecords(file, token, { wholeWord: true }))];
    expect(records).toMatchObject([
      { type: 'start', wholeWord: true },
      { type: 'match', line: 2 },
      { type: 'summary', matches: 1 },
    ]);
    expect(result.context?.length).toBe(2);
    expect(result).toMatchObject({ wholeWord: true, matches: [{ line: 2, text: token }] });
    expect(await summary).toMatchObject({
      focus: token,
      wholeWord: true,
      evidence: [{ line: 2, text: token }],
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

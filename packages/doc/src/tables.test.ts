import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { beforeEach, afterEach, it, expect } from 'vitest';
import JSZip from 'jszip';
import {
  convertDocument,
  extractDocumentTables,
  tableCsv,
  projectTables,
  type DocumentTable,
} from './index.js';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'zw-tables-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});
async function read(content: string, format = 'html', number?: number) {
  const file = join(root, 'notes.' + format);
  await writeFile(file, content);
  return extractDocumentTables(file, number);
}
it('retains document order, literal pipes, blank headers and physical lines outside code', async () => {
  const text = [
    '---',
    'name: Demo',
    '---',
    '~~~',
    '|fake|data|',
    '|---|---|',
    '~~~',
    '    ignore|code',
    '    ---|---',
    '| key | value | value | |',
    '| :--- | ---: | --- | --- |',
    '| a\\|b | 1 | 2 | "x,y" |',
    '| \x60a|b\x60 | 3 |',
    '',
    'next | table',
    '--- | ---',
    'a | 4',
  ].join('\r\n');
  const result = await read(text, 'md');
  expect(result.tableCount).toBe(2);
  expect(result.tables[0]).toMatchObject({
    line: 10,
    endLine: 13,
    headers: ['key', 'value', 'value', ''],
    columnCount: 4,
    paddedRows: 1,
    rows: [
      ['a|b', '1', '2', '"x,y"'],
      ['\x60a|b\x60', '3', '', ''],
    ],
  });
  expect((await read(text, 'markdown', 2)).tables).toEqual([result.tables[1]]);
  expect(tableCsv(result.tables[0])).toContain('"a|b","1","2","""x,y"""');
  expect(() => tableCsv(result.tables[0], 'value')).toThrow('single');
});
it('preserves merged HTML cells and fills only one named vertical data span on request', async () => {
  const hidden = '<table><tr><th>fake</th></tr></table>';
  const result = await read(
    '<script>' +
      hidden +
      '</script><!--' +
      hidden +
      '--><template>' +
      hidden +
      '</template>' +
      '<table><tr><th>team<th>value<th>note<tr><td rowspan=2>A &amp; B<td rowspan="2">9<td>line<br>2<tr><td>other<tr><td></td><td colspan=2>footer</td></tr></table>'
  );
  expect(result.tableCount).toBe(1);
  const table = result.tables[0];
  expect(table.rows).toEqual([
    ['A & B', '9', 'line\n2'],
    ['', '', 'other'],
    ['', 'footer', ''],
  ]);
  expect(table.spans).toEqual([
    { row: 2, column: 1, rowSpan: 2, columnSpan: 1 },
    { row: 2, column: 2, rowSpan: 2, columnSpan: 1 },
    { row: 4, column: 2, rowSpan: 1, columnSpan: 2 },
  ]);
  expect(tableCsv(table, 'team')).toContain('"A & B","","other"\r\n"","footer",""');
  expect(table.rows[1]).toEqual(['', '', 'other']);
});
it('retains Word grid spans and merges across rows without duplicating the anchor', async () => {
  const source = join(root, 'merge.docx');
  const cell = (text: string, opts = '') =>
    '<w:tc><w:tcPr>' + opts + '</w:tcPr><w:p><w:r><w:t>' + text + '</w:t></w:r></w:p></w:tc>';
  const row = (content: string) => '<w:tr>' + content + '</w:tr>';
  const xml =
    row(cell('team') + cell('value') + cell('note')) +
    row(cell('苏州', '<w:vMerge w:val="restart"/>') + cell('7') + cell('a|b')) +
    row(cell('', '<w:vMerge/>') + cell('9') + cell('c')) +
    row(cell('end', '<w:gridSpan w:val="3"/>'));
  const zip = new JSZip();
  zip.file(
    'word/document.xml',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>' +
      xml +
      '</w:tbl></w:body></w:document>'
  );
  await writeFile(source, await zip.generateAsync({ type: 'nodebuffer' }));
  const { tables } = await extractDocumentTables(source);
  expect(tables[0].rows).toEqual([
    ['苏州', '7', 'a|b'],
    ['', '9', 'c'],
    ['end', '', ''],
  ]);
  expect(tables[0].spans).toEqual([
    { row: 2, column: 1, rowSpan: 2, columnSpan: 1 },
    { row: 4, column: 1, rowSpan: 1, columnSpan: 3 },
  ]);
  expect(tableCsv(tables[0], 'team')).toContain('"苏州","9","c"');
});
it('rejects unsupported, oversized, overlapping and nested structures before exporting', async () => {
  const empty = await read('no tables', 'md');
  expect(empty.tables).toEqual([]);
  await expect(read('x', 'txt')).rejects.toMatchObject({ code: 'DOCUMENT_FORMAT_UNSUPPORTED' });
  await expect(read('x', 'html', 1)).rejects.toMatchObject({ code: 'OPTION_VALUE_INVALID' });
  for (const text of [
    '<table><tr><td>bad',
    '<table><tr><td><table></table></td></tr></table>',
    '<table><tr><td rowspan=2>x</table>',
    '<table><tr><td>a<td rowspan=2>b<tr><td colspan=2>c</table>',
    '<table><tr><td colspan=oops>x</td></tr></table>',
  ]) {
    await expect(read(text)).rejects.toMatchObject({ code: 'DOCUMENT_READ_FAILED' });
  }
  for (const text of [
    '<table><tr><td colspan=1025>x</table>',
    '<table><tr><td rowspan=500000 colspan=1000>x</table>',
    '<table><tr><td>t</table>'.repeat(201),
  ]) {
    await expect(read(text)).rejects.toMatchObject({ code: 'DOCUMENT_INPUT_TOO_LARGE' });
  }
});

it('reads rows and cells inside Word content controls and bounds sparse Markdown expansion', async () => {
  const source = join(root, 'controls.docx');
  const save = async (xml: string) => {
    const zip = new JSZip();
    zip.file(
      'word/document.xml',
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>' +
        xml +
        '</w:tbl></w:body></w:document>'
    );
    await writeFile(source, await zip.generateAsync({ type: 'nodebuffer' }));
  };
  const cell = (s: string) => '<w:tc><w:p><w:r><w:t>' + s + '</w:t></w:r></w:p></w:tc>';
  await save(
    '<w:tr>' +
      cell('day') +
      cell('v') +
      '</w:tr><w:tr><w:trPr><w:del/></w:trPr>' +
      cell('withdrawn') +
      cell('999') +
      '</w:tr><w:sdt><w:sdtContent><w:tr><w:ins>' +
      cell('Mon') +
      '</w:ins><w:del>' +
      cell('old') +
      '</w:del>' +
      cell('3') +
      '</w:tr></w:sdtContent></w:sdt>'
  );
  expect((await extractDocumentTables(source)).tables[0].rows).toEqual([['Mon', '3']]);
  expect((await convertDocument(source)).content).toContain('| Mon | 3 |');
  expect((await convertDocument(source, { format: 'text' })).content).not.toContain('withdrawn');
  expect((await convertDocument(source)).content).not.toContain('withdrawn');
  await save('<w:tr>' + cell('z').repeat(1000) + '</w:tr>' + '<w:tr><w:tc/></w:tr>'.repeat(500));
  await expect(convertDocument(source)).rejects.toMatchObject({ code: 'DOCUMENT_INPUT_TOO_LARGE' });
  await expect(extractDocumentTables(source)).rejects.toMatchObject({
    code: 'DOCUMENT_INPUT_TOO_LARGE',
  });
});

it('joins explicitly selected adjacent pages once and validates headers and provenance', () => {
  const first: DocumentTable = {
    number: 3,
    page: 7,
    headers: ['team', 'score'],
    columnCount: 2,
    rowCount: 2,
    rows: [
      ['A', '1'],
      ['', '2'],
    ],
    spans: [{ column: 1, row: 2, rowSpan: 2, columnSpan: 1 }],
    paddedRows: 0,
  };
  const next = {
    ...first,
    number: 4,
    page: 8,
    rows: [
      ['B', '3'],
      ['', '4'],
    ],
  };
  const projected = projectTables([first, next], 'team');
  expect(projected.rows).toEqual([
    ['A', '1'],
    ['A', '2'],
    ['B', '3'],
    ['B', '4'],
  ]);
  expect(projected.source.segments).toEqual([
    { number: 3, page: 7, firstRecord: 1, rowCount: 2 },
    { number: 4, page: 8, firstRecord: 3, rowCount: 2 },
  ]);
  expect(tableCsv([first, next])).toBe('"team","score"\r\n"A","1"\r\n"","2"\r\n"B","3"\r\n"","4"');
  expect(first.rows[1][0]).toBe('');
  for (const edit of [
    { page: 7 },
    { page: 9 },
    { page: undefined },
    { number: 6 },
    { headers: ['score', 'team'] },
    { paddedRows: 1 },
    { rows: [] },
    { spans: [{ row: 1, column: 1, rowSpan: 2, columnSpan: 1 }] },
  ])
    expect(() => projectTables([first, { ...next, ...edit }])).toThrow(/combine/);
  for (const headers of [
    ['score', ' score'],
    ['', 'score'],
  ])
    expect(() =>
      projectTables([
        { ...first, headers },
        { ...next, headers },
      ])
    ).toThrow(/combine/);
});
it('rejects non-PDF ranges, zero and decreasing indices before reading', async () => {
  for (const v of ['1-2', '1-1', '-1', 201, NaN])
    await expect(extractDocumentTables(join(root, 'missing.docx'), v)).rejects.toMatchObject({
      code: 'OPTION_VALUE_INVALID',
    });
});

it.each([
  ['<th colspan=2>Group</th>', '<th>item</th><th>item</th>', 'column 2 repeats column 1'],
  ['<th></th><th>Group</th>', '<th></th><th>item</th>', 'column 1 is blank'],
])(
  'locates the projected heading conflict in a selected table %s',
  async (first, second, problem) => {
    const path = join(root, 'conflict.html');
    await writeFile(
      path,
      '<table><tr><td>other</td></tr></table>' +
        `<table><tr>${first}</tr><tr>${second}</tr><tr><td>1</td><td>2</td></tr></table>`
    );
    await expect(extractDocumentTables(path, 2, { headerRows: 2 })).rejects.toMatchObject({
      code: 'OPTION_VALUE_INVALID',
      why: 'Table 2, ' + problem + ' after combining headings.',
    });
  }
);

it('rejects ambiguous header projections without inventing labels from blanks', async () => {
  const path = join(root, 'levels.html');
  const table = (a: string, b: string) =>
    `<table><tr><th colspan=2>Group</th></tr><tr><th>${a}</th><th>${b}</th></tr><tr><td>1</td><td>2</td></tr></table>`;
  await writeFile(path, table('item', 'item'));
  await expect(extractDocumentTables(path, 1, { headerRows: 2 })).rejects.toMatchObject({
    code: 'OPTION_VALUE_INVALID',
  });
  await writeFile(path, table('x', 'y') + table('a', 'b'));
  await expect(extractDocumentTables(path, undefined, { headerRows: 2 })).rejects.toMatchObject({
    code: 'OPTION_VALUE_INVALID',
  });
  const { tables } = await extractDocumentTables(path, 2, { headerRows: 2 });
  expect(tables[0].headers).toEqual(['Group / a', 'Group / b']);
  await writeFile(
    path,
    '<table><tr><th>Group</th><th></th></tr><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>'
  );
  const {
    tables: [single],
  } = await extractDocumentTables(path, 1, { headerRows: 2 });
  expect(single.headers).toEqual(['Group / a', 'b']);
  await writeFile(path, table('a', 'b').replace('Group', 'a'.repeat(1000001)));
  await expect(extractDocumentTables(path, 1, { headerRows: 2 })).rejects.toMatchObject({
    code: 'DOCUMENT_INPUT_TOO_LARGE',
  });
});
it('checks physical header structure for visually identical flattened PDF labels', () => {
  const first: DocumentTable = {
    number: 1,
    page: 3,
    columnCount: 2,
    rowCount: 1,
    paddedRows: 0,
    headers: ['A / x', 'A / y'],
    headerGrid: [
      ['A', ''],
      ['x', 'y'],
    ],
    spans: [{ row: 1, column: 1, rowSpan: 1, columnSpan: 2 }],
    rows: [['1', '2']],
  };
  const second = { ...first, page: 4, number: 2 };
  expect(projectTables([first, second]).source).toMatchObject({
    headerRows: 2,
    segments: [{ firstRecord: 1 }, { firstRecord: 2 }],
  });
  for (const variant of [
    { spans: [] },
    {
      headerGrid: [
        ['A', 'A'],
        ['x', 'y'],
      ],
    },
  ]) {
    expect(() => projectTables([first, { ...second, ...variant }])).toThrow(/combine these tables/);
  }
});

it('preserves JSON strings, escaped delimiters and literal punctuation across Markdown cells', async () => {
  const code = '\x60' + JSON.stringify({ path: 'C:\\demo', symbols: 'a|b', slash: '\\|' }) + '\x60';
  const text = [
    'key | example | meaning',
    '--- | --- | ---',
    'path | ' + code + ' | ok',
    'mark | \\\x60 | \x60optional\x60',
    'tick | \x60\x60x\x60|y\x60\x60 | paired',
    'unpaired | \x60no | delimiter',
    'plain | x\\|y | a\\\\b',
    'end | \x60p\\\x60 | \x60a\\|b\x60',
  ].join('\n');
  const table = (await read(text, 'md')).tables[0];
  expect(table.paddedRows).toBe(0);
  expect(table.rows).toEqual([
    ['path', code, 'ok'],
    ['mark', '\\\x60', '\x60optional\x60'],
    ['tick', '\x60\x60x\x60|y\x60\x60', 'paired'],
    ['unpaired', '\x60no', 'delimiter'],
    ['plain', 'x|y', 'a\\b'],
    ['end', '\x60p\\\x60', '\x60a|b\x60'],
  ]);
  expect(JSON.parse(table.rows[0][1].slice(1, -1))).toEqual({
    path: 'C:\\demo',
    symbols: 'a|b',
    slash: '\\|',
  });
});

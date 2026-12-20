import { readFile, mkdtemp, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, beforeEach, afterEach } from 'vitest';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { sampleData, cleanData, compareData, analyzeData, listSheets } from './index.js';

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'zw-stored-'));
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

// Write literals into the part, since constructing a JS number first would
// round away precisely the differences we want the reader to catch.
async function fixture(
  values: string[],
  name = 'input',
  edit?: (zip: JSZip, xml: string) => Promise<string>,
  calendar = false
) {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(
    sheet,
    [['id', 'n'], [], ...values.map((_, i) => ['R' + i, 987654]), ['control', 2]],
    { origin: 'C4' }
  );
  sheet['!ref'] = 'C4:D' + (6 + values.length);
  if (calendar) {
    for (const row of [6, 7]) {
      sheet['C' + row] = { t: 'n', v: row };
      sheet['D' + row].z = 'yyyy-mm-dd';
    }
  }
  XLSX.utils.book_append_sheet(book, sheet, 'Run');
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['id'], [1]]), 'Other');
  const zip = await JSZip.loadAsync(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
  const part = 'xl/worksheets/sheet1.xml';
  let i = 0;
  const xml = (await zip.file(part)!.async('text')).replaceAll(
    '<v>987654</v>',
    () => '<v>' + values[i++] + '</v>'
  );
  expect(i).toBe(values.length);
  const body = edit ? await edit(zip, xml) : xml;
  zip.file(part, body);
  const filePath = join(folder, name + '.xlsx');
  await writeFile(filePath, await zip.generateAsync({ type: 'nodebuffer' }));
  return filePath;
}

it('preserves decimal exceptions before sample, analysis and CSV export', async () => {
  const values = [
    '9007199254740993',
    '0.10000000000000001',
    '1e-500',
    '1E400',
    '-1.234567890123456789e+4',
  ];
  const file = await fixture([...values, '+002.00', '20e-1']);
  const before = await readFile(file);
  const sample = await sampleData(file, { rows: 20 });
  expect(sample.rows.map((row) => row.n)).toEqual([...values, '2', '2', '2']);
  const report = await analyzeData(file, { metric: 'n', trace: true });
  expect(report.precisionExcludedByColumn).toEqual({ n: 5 });
  expect(report.numericColumns).toMatchObject([{ column: 'n', count: 3, average: 2 }]);
  expect(report.trace?.items).toMatchObject(
    values.map((_, i) => ({
      reason: 'precision',
      record: i + 1,
      location: { kind: 'sheet', row: i + 6, column: 4 },
    }))
  );
  const clean = await cleanData(file);
  for (const value of values) expect(clean.content).toContain(',' + value);
  expect(await readFile(file)).toEqual(before);
});

it('distinguishes cached values without changing expression comparison', async () => {
  const cached = async (_: JSZip, xml: string) =>
    xml.replace('<c r="D6"><v>', `<c r="D6" t='n'><f>1+2</f><v>`);
  const a = { filePath: await fixture(['9007199254740992'], 'a', cached) };
  const b = { filePath: await fixture(['9007199254740993'], 'b', cached) };
  expect(await sampleData(b.filePath)).toMatchObject({
    cellEvidence: { formulas: 1, uncached: 0 },
  });
  expect((await compareData(a, b, 'id')).examples.changed[0].cells).toMatchObject([
    { before: '9007199254740992', after: '9007199254740993' },
  ]);
  expect((await compareData(a, b, 'id', { formulas: true })).identical).toBe(true);
});

it('resolves a moved sheet by relationship and checks only that sheet for malformed numbers', async () => {
  const file = await fixture(['9007199254740993'], 'moved', async (zip, xml) => {
    const part = 'xl/workbook.xml';
    zip.file(
      part,
      (await zip.file(part)!.async('text')).replace(/(<sheet [^>]+\/>)(<sheet [^>]+\/>)/, '$2$1')
    );
    const second = 'xl/worksheets/sheet2.xml';
    zip.file(second, (await zip.file(second)!.async('text')).replace('<v>1</v>', '<v>1broken</v>'));
    return xml;
  });
  expect((await listSheets(file)).sheets).toEqual(['Other', 'Run']);
  expect((await sampleData(file, { sheet: 'Run' })).rows[0].n).toBe('9007199254740993');
  await expect(sampleData(file)).rejects.toMatchObject({
    code: 'DATA_READ_FAILED',
    why: expect.stringContaining('Other!A2'),
  });
});

it.each(['1.2units', '1e+', 'Infinity', 'NaN', '1</v><v>2', ' '])(
  'refuses %s even beyond a sample or before a confirmed export',
  async (bad) => {
    const file = await fixture(['1', bad]);
    const expected = { code: 'DATA_READ_FAILED', why: expect.stringContaining('Run!D7') };
    await expect(sampleData(file, { rows: 1 })).rejects.toMatchObject(expected);
    await expect(sampleData(file, { displayValues: true })).rejects.toMatchObject(expected);
    await expect(
      cleanData(file, { yes: true, outputPath: join(folder, 'partial.csv') })
    ).rejects.toMatchObject(expected);
    expect(await readdir(folder)).toEqual(['input.xlsx']);
  }
);

it('uses source fractions for dates that round up across midnight', async () => {
  const file = await fixture(
    ['59.99999999999999999', '6.199999999999999999e1'],
    'calendar',
    undefined,
    true
  );
  const report = await analyzeData(file, { metric: 'id', trend: 'n' });
  expect(report.trend?.points).toEqual([
    { key: '1900-02-28', count: 1, average: 6 },
    { key: '1900-03-01', count: 1, average: 7 },
  ]);
});

it.each([
  '<c r="C7" t="str"><v>replacement</v></c>',
  '<!--<c r="C6" t="str"><v>replacement</v></c>-->',
  '<!--<c r="C5" t="str"><v>extra</v></c>-->',
  '<?sample <c r="C6" t="str"><v>replacement</v></c>?>',
  '<c r="D6" t="n"><v>1</v></c>',
])('rejects a second interpretation of a saved row through %s', async (extra) => {
  const file = await fixture(['9007199254740993'], 'duplicate', async (_, xml) =>
    xml.replace('<row r="7">', '<row r="7">' + extra)
  );
  await expect(sampleData(file)).rejects.toMatchObject({ code: 'DATA_READ_FAILED' });
});

it('preserves implicit positions, ordinary comments, text identifiers and an exact display choice', async () => {
  const file = await fixture(['0.10000000000000001'], 'implicit', async (_, xml) =>
    xml
      .replace('<sheetData>', '<!-- a < b --><sheetData>')
      .replace('r="D6"', '')
      .replace('>R0<', '>000123<')
  );
  expect((await sampleData(file)).rows[0]).toEqual({ id: '000123', n: '0.10000000000000001' });
  expect((await sampleData(file, { displayValues: true })).rows[0]).toEqual({
    id: '000123',
    n: '0.1',
  });
});

it('preserves adjacent numeric headers and keys before normalizing columns or matching records', async () => {
  const first = '9007199254740992',
    second = '9007199254740993';
  const file = await fixture([first, second], 'keys', async (_, xml) =>
    xml
      .replace(/<c r="D4"[^>]*>.*?<\/c>/, '<c r="D4"><v>' + second + '</v></c>')
      .replace(/<c r="C4"[^>]*>.*?<\/c>/, '<c r="C4"><v>' + first + '</v></c>')
  );
  const result = await compareData({ filePath: file }, { filePath: file }, second);
  expect(result.identical).toBe(true);
  expect(result.counts.unchanged).toBe(3);
});

it('never substitutes a different worksheet when an internal relationship is missing', async () => {
  const file = await fixture(['9'], 'bad-link', async (zip, xml) => {
    const rel = 'xl/_rels/workbook.xml.rels';
    zip.file(
      rel,
      (await zip.file(rel)!.async('text')).replace(
        'Target="worksheets/sheet1.xml"',
        'TargetMode="External" Target="worksheets/sheet1.xml"'
      )
    );
    return xml;
  });
  await expect(sampleData(file)).rejects.toMatchObject({ code: 'DATA_READ_FAILED' });
});

it.each(['测', '🌟', 'number'])('preserves a %s split across XML decoder chunks', async (mode) => {
  const reading = '9007199254740993';
  const file = await fixture([reading], mode, async (_, xml) => {
    const start = xml.indexOf('<sheetData>');
    const body = xml.replace('>R0<', '>测试🌟<');
    const boundary = body.indexOf(mode === 'number' ? reading : mode);
    const padding = 65536 - Buffer.byteLength(body.slice(0, boundary)) - 2;
    return body.slice(0, start) + ' '.repeat(padding) + body.slice(start);
  });
  expect((await sampleData(file)).rows[0]).toEqual({ id: '测试🌟', n: reading });
});

it('identifies the damaged side without printing its raw value', async () => {
  const ok = { filePath: await fixture(['42'], 'first') },
    bad = { filePath: await fixture(['123INTERNAL'], 'last') };
  for (const [left, right] of [
    [ok, bad],
    [bad, ok],
  ]) {
    await expect(compareData(left, right, 'id')).rejects.toMatchObject({
      code: 'DATA_READ_FAILED',
      why: expect.stringMatching(/^(?!.*INTERNAL).*last\.xlsx.*Run!D6/),
    });
  }
});

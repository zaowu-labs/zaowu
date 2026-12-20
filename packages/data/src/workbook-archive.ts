import { readOfficePart } from '@zaowu-labs/core';
import { dataTooLarge } from './input-limits.js';

// Name standard parts for diagnosis without echoing arbitrary ZIP paths.
function partLabel(name: string) {
  return /^xl\/(?:worksheets\/sheet\d{1,8}\.xml|(?:workbook|sharedStrings|styles)\.xml|_rels\/workbook\.xml\.rels)$/.test(
    name
  )
    ? name
    : 'workbook XML';
}

// Check actual inflated bytes before SheetJS can replace invalid characters.
// A shared index or string part can affect every worksheet in the archive.
export async function prepareWorkbook(buffer: Buffer, filePath: string): Promise<Buffer> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buffer);
  const input = JSON.stringify(filePath);
  const entries = Object.values(zip.files);
  if (entries.length > 2000) throw dataTooLarge();
  const budget = { remaining: 64 * 1024 * 1024, tooLarge: dataTooLarge };
  let changed = false;
  for (const entry of entries) {
    if (entry.dir) continue;
    const before = budget.remaining;
    const text = await readOfficePart(entry.nodeStream('nodebuffer'), {
      mode: /\.(?:xml|rels)$/i.test(entry.name) ? 'transcode' : 'binary',
      budget,
      invalid: {
        code: 'DATA_READ_FAILED',
        message: 'Cannot decode Excel workbook text.',
        why: `The ${partLabel(entry.name)} part in ${input} contains invalid bytes, a forbidden XML character or an inconsistent encoding declaration.`,
        fix: 'Save a new XLSX copy with UTF-8 or byte-order-marked UTF-16 XML, or export the selected sheet as CSV.',
      },
    });
    if (text === undefined) continue;
    // UTF-8 can need more bytes for a CJK part. Charge the larger size.
    const used = before - budget.remaining;
    budget.remaining -= Math.max(0, Buffer.byteLength(text) - used);
    if (budget.remaining < 0) throw dataTooLarge();
    zip.file(entry.name, text);
    changed = true;
  }
  return changed ? zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }) : buffer;
}

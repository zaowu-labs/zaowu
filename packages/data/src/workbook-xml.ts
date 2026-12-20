import { posix } from 'node:path';
import { SaxesParser } from 'saxes';
import type { SheetProps, WorkBook } from 'xlsx';
import { ZaoWuError } from '@zaowu-labs/core';
import { dataTooLarge } from './input-limits.js';

// These properties are returned by the XLSX reader with bookFiles enabled.
// Keep the adapter here so the rest of the pipeline only sees worksheet XML.
type Archive = WorkBook & {
  Directory?: { workbooks?: string[] };
  files?: Record<string, { content?: Uint8Array }>;
};

function unreadable(name: string): never {
  throw new ZaoWuError({
    code: 'DATA_READ_FAILED',
    message: 'Cannot verify stored worksheet values.',
    why: `The workbook relationship or worksheet XML for ${name} could not be read reliably.`,
    fix: 'Save a fresh XLSX workbook or export this worksheet as CSV.',
  });
}

interface PartVisitor {
  open(path: readonly string[], attributes: Record<string, string>): void;
  close?(path: readonly string[]): void;
  text?(part: string): void;
}

// Keep only the active element path. XML comments and processing
// instructions never become data, even when they contain entire rows.
export function visitPart(bytes: Uint8Array, name: string, root: string, visitor: PartVisitor) {
  const parser = new SaxesParser({ position: false, xmlns: false });
  const path: string[] = [];
  // SheetJS can interpret markup inside a comment as another cell, even
  // replacing an existing address. Refuse ambiguous embedded examples.
  function checkMarkup(text: string) {
    if (
      /<\/?(?:[\w.-]+:)?(?:worksheet|sheetData|dimension|row|c|v|f|t|is|mergeCell|Relationship)(?=[\s/>])/i.test(
        text
      )
    )
      unreadable(name);
  }
  parser.on('comment', checkMarkup);
  parser.on('processinginstruction', ({ body }) => checkMarkup(body));
  parser.on('doctype', () => unreadable(name));
  parser.on('error', () => unreadable(name));
  parser.on('opentag', ({ name: tag, attributes }) => {
    if (path.length >= 256) throw dataTooLarge();
    path.push(tag.slice(tag.lastIndexOf(':') + 1));
    if (path[0] !== root) unreadable(name);
    visitor.open(path, attributes);
  });
  if (visitor.text) {
    parser.on('text', visitor.text);
    parser.on('cdata', visitor.text);
  }
  parser.on('closetag', () => {
    visitor.close?.(path);
    path.pop();
  });
  // bookFiles already contains the validated bytes. Avoid retaining a
  // second decoded copy of a large worksheet while traversing its cells.
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const chunk = 64 * 1024;
  for (let start = 0; start < bytes.length; start += chunk) {
    parser.write(decoder.decode(bytes.subarray(start, start + chunk), { stream: true }));
  }
  parser.write(decoder.decode()).close();
}

// Sheet order and sheet IDs can both differ from the part number, especially
// after tabs have been moved. Follow only an internal workbook relationship.
export function worksheetXml(book: Archive, index: number) {
  const name = book.SheetNames[index];
  function read(part: string) {
    const entry = book.files?.[part];
    if (!(entry?.content instanceof Uint8Array)) return unreadable(name);
    return entry.content;
  }
  const sheet = book.Workbook?.Sheets?.[index] as (SheetProps & { id?: string }) | undefined;
  const part = book.Directory?.workbooks?.[0]?.replace(/^\//, '');
  if (!sheet?.id || !part) return unreadable(name);
  const dir = posix.dirname(part);
  const relationships = posix.join(dir, '_rels', posix.basename(part) + '.rels');
  let file: string | undefined;
  visitPart(read(relationships), name, 'Relationships', {
    open(path, { Id, Type, Target, TargetMode }) {
      if (path.length !== 2 || path[1] !== 'Relationship' || Id !== sheet.id) return;
      if (
        file ||
        !Type?.endsWith('/worksheet') ||
        !Target ||
        (TargetMode && TargetMode !== 'Internal')
      )
        unreadable(name);
      file = posix.resolve('/', dir, Target).slice(1);
    },
  });
  return file ? read(file) : unreadable(name);
}

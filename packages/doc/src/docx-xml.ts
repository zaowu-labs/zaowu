import JSZip from 'jszip';
import { DOMParser } from '@xmldom/xmldom';
import { readOfficePart, ZaoWuError } from '@zaowu-labs/core';
const WORD_NAMESPACES = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main',
]);
const MAX_XML_BYTES = 8 * 1024 * 1024;
export const MAX_DEPTH = 100;

export const invalidDocx = (): Error => new Error('Invalid or unsupported DOCX XML.');
export const tooLarge = (): ZaoWuError =>
  new ZaoWuError({
    code: 'DOCUMENT_INPUT_TOO_LARGE',
    message: 'Document is too large to extract safely.',
    why: 'A DOCX XML part exceeds 8 MiB, the archive exceeds 2,000 entries, XML nesting exceeds 100 levels, or expanded hyperlinks exceed two million characters.',
    fix: 'Split the document or export a smaller text-only copy.',
  });

export const children = (element: Element): Element[] => {
  const result: Element[] = [];
  for (let node = element.firstChild; node; node = node.nextSibling) {
    if (node.nodeType === 1) result.push(node as Element);
  }
  return result;
};
export const word = (node: Element, name: string): boolean =>
  WORD_NAMESPACES.has(node.namespaceURI ?? '') && node.localName === name;
export const child = (node: Element | undefined, name: string): Element | undefined =>
  node && children(node).find((item) => word(item, name));
export const attr = (node: Element | undefined, name: string): string => {
  if (!node) return '';
  for (const ns of WORD_NAMESPACES) {
    if (node.hasAttributeNS(ns, name)) return node.getAttributeNS(ns, name) ?? '';
  }
  return '';
};

/** Pause the decompressor on actual inflated bytes, not ZIP size claims. */
export const readXml = async (
  { zip, filePath }: { zip: JSZip; filePath: string },
  name: string,
  required = false
): Promise<Document | undefined> => {
  const entry = zip.file(name);
  if (!entry) {
    if (required) throw invalidDocx();
    return undefined;
  }
  const xml = await readOfficePart(entry.nodeStream('nodebuffer'), {
    mode: 'text',
    budget: { remaining: MAX_XML_BYTES, tooLarge },
    invalid: {
      code: 'DOCUMENT_READ_FAILED',
      message: 'Cannot decode Word document text.',
      why: `The ${name} part in ${JSON.stringify(filePath)} contains invalid bytes, a forbidden XML character or an inconsistent encoding declaration.`,
      fix: 'Open the source in a document editor and re-export it as DOCX with UTF-8 or byte-order-marked UTF-16 XML.',
    },
  });
  if (!xml) throw invalidDocx();
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) throw invalidDocx();
  let malformed = false;
  const document = new DOMParser({
    errorHandler: () => {
      malformed = true;
    },
  }).parseFromString(xml, 'application/xml');
  if (malformed || !document.documentElement) throw invalidDocx();
  const stack: Array<[Element, number]> = [[document.documentElement, 1]];
  while (stack.length) {
    const [element, depth] = stack.pop()!;
    if (depth > MAX_DEPTH) throw tooLarge();
    for (const elementChild of children(element)) stack.push([elementChild, depth + 1]);
  }
  return document;
};

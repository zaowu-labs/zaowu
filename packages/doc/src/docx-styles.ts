import { child, children, attr, word, MAX_DEPTH } from './docx-xml.js';

// Zero explicitly suppresses a heading inherited from the base style.
// Only an absent outline setting may fall back to the style chain.
function headingLevel(properties: Element | undefined) {
  const value = attr(child(properties, 'outlineLvl'), 'val');
  if (!value) return;
  return /^[0-5]$/.test(value) ? Number(value) + 1 : 0;
}

export function wordStyles(styles?: Document, numbering?: Document) {
  const styleMap = new Map<string, { level?: number; basedOn: string }>();
  if (styles) {
    for (const style of children(styles.documentElement)) {
      if (!word(style, 'style')) continue;
      const id = attr(style, 'styleId');
      const name = attr(child(style, 'name'), 'val');
      const match = /^(?:heading|标题)\s*([1-6])$/i.exec(name || id);
      const level = headingLevel(child(style, 'pPr')) ?? (match ? Number(match[1]) : undefined);
      styleMap.set(id, { level, basedOn: attr(child(style, 'basedOn'), 'val') });
    }
  }
  const styleLevel = (id: string, seen = new Set<string>()): number | undefined => {
    if (seen.has(id) || seen.size >= MAX_DEPTH) return undefined;
    seen.add(id);
    const style = styleMap.get(id);
    return (
      style?.level ??
      (style?.basedOn ? styleLevel(style.basedOn, seen) : undefined) ??
      (/^Heading([1-6])$/i.test(id) ? Number(id.slice(-1)) : undefined)
    );
  };
  const numIds = new Map<string, string>();
  const numFormats = new Map<string, string>();
  if (numbering) {
    for (const item of children(numbering.documentElement)) {
      if (word(item, 'num'))
        numIds.set(attr(item, 'numId'), attr(child(item, 'abstractNumId'), 'val'));
      if (word(item, 'abstractNum')) {
        for (const level of children(item).filter((node) => word(node, 'lvl'))) {
          numFormats.set(
            `${attr(item, 'abstractNumId')}:${attr(level, 'ilvl')}`,
            attr(child(level, 'numFmt'), 'val')
          );
        }
      }
    }
  }
  return function style(element: Element) {
    const properties = child(element, 'pPr');
    const level = headingLevel(properties) ?? styleLevel(attr(child(properties, 'pStyle'), 'val'));
    if (level) return { level, prefix: '#'.repeat(level) + ' ' };
    const numPr = child(properties, 'numPr');
    const numId = attr(child(numPr, 'numId'), 'val');
    if (numId && numId !== '0') {
      const ilvl = attr(child(numPr, 'ilvl'), 'val') || '0';
      const indent = '  '.repeat(Math.max(0, Math.min(8, Number(ilvl) || 0)));
      const marker = numFormats.get(`${numIds.get(numId)}:${ilvl}`) === 'bullet' ? '-' : '1.';
      return { prefix: indent + marker + ' ' };
    }
    return { prefix: '' };
  };
}

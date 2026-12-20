import { htmlTableReader } from './html-tables.js';
import type { TableCollector } from './table-grid.js';
const namedEntities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  Tab: '\t',
  NewLine: '\n',
  colon: ':',
};

const decodeEntities = (text: string): string =>
  text.replace(/&(#[0-9]+|#[xX][\da-fA-F]+|[A-Za-z]+);/g, (entity, name: string) => {
    if (!name.startsWith('#'))
      return Object.hasOwn(namedEntities, name) ? namedEntities[name] : entity;
    const point =
      name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
      ? String.fromCodePoint(point)
      : entity;
  });

const anchorTarget = (attributes: string): string | undefined => {
  // Consume complete attributes so a quoted title containing "href=" is just text.
  for (const match of attributes.matchAll(
    /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g
  )) {
    if (match[1].toLowerCase() !== 'href') continue;
    const target = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '').trim();
    if (!target || /[\p{Cc}\\]/u.test(target)) return;
    try {
      const url = new URL(target, 'https://example.invalid/');
      if (['http:', 'https:', 'mailto:'].includes(url.protocol) && !url.username && !url.password)
        return target;
    } catch {
      return;
    }
    return;
  }
};

const markdownTarget = (target: string): string =>
  target.replace(
    /[\s()<>"']/gu,
    (char) => '%' + Buffer.from(char).toString('hex').match(/../g)!.join('%').toUpperCase()
  );

// Scan visible markup once. No DOM, URLs or external resources are loaded.
export const readHtml = (html: string, format?: 'markdown' | 'text', tables?: TableCollector) => {
  const table = tables && htmlTableReader(tables);
  let chunks: string[] = [];
  const lines: string[] = [];
  const headings: { level: number; title: string; line: number }[] = [];
  const proseLines: number[] = [];
  let headingLevel = 0;
  let preformatted = false;
  let codeBlockCount = 0;
  const flush = () => {
    const raw = chunks.join('');
    chunks = [];
    if (preformatted) {
      const code = raw.split(/\r\n|[\r\n]/);
      let fence = '~~~';
      if (format === 'markdown') {
        for (const line of code) {
          const markers = /^ {0,3}(~+)/.exec(line);
          if (markers && markers[1].length >= fence.length) fence = markers[1] + '~';
        }
        lines.push(fence);
      }
      for (const line of code) lines.push(line);
      if (format === 'markdown') lines.push(fence);
      return;
    }
    const text = raw.replace(/[\t\r\n\f ]+/g, ' ').trim();
    if (!text) return;
    if (headingLevel) headings.push({ level: headingLevel, title: text, line: lines.length + 1 });
    else {
      proseLines.push(lines.length + 1);
    }
    let rendered = text;
    if (headingLevel && format !== 'text') rendered = '#'.repeat(headingLevel) + ' ' + text;
    if (!headingLevel && format === 'markdown')
      rendered = rendered.replace(/^(?=#{1,6}(?:\s|$)|[-=]+$)/, '\\');
    lines.push(rendered);
  };
  const links: string[] = [];
  let link: string | undefined;
  let inHead = false;
  let templateDepth = 0;
  let cellsInRow = 0;
  const closeLink = () => {
    if (link && format === 'markdown' && !preformatted)
      chunks.push('](' + markdownTarget(link) + ')');
    link = undefined;
  };
  const appendText = (raw: string) => {
    if (!raw || inHead || templateDepth) return;
    const text = decodeEntities(raw);
    table?.text(text);
    chunks.push(format === 'markdown' && !preformatted ? text.replace(/[\\[\]]/g, '\\$&') : text);
  };
  const tags = /<!--|<(\/?)([a-z][\w:-]*|!doctype)(?=[\s/>])/gi;
  const attributes = /(?:[^<>"']|"[^"]*"|'[^']*')*>/y;
  let cursor = 0;
  let tag: RegExpExecArray | null;
  while ((tag = tags.exec(html))) {
    appendText(html.slice(cursor, tag.index));
    if (tag[0] === '<!--') {
      const end = html.indexOf('-->', tags.lastIndex);
      cursor = tags.lastIndex = end < 0 ? html.length : end + 3;
      continue;
    }
    attributes.lastIndex = tags.lastIndex;
    const tail = attributes.exec(html);
    if (!tail) {
      // A malformed start tag consumes its name. Resume at the next candidate.
      appendText(tag[0]);
      cursor = tags.lastIndex;
      continue;
    }
    cursor = tags.lastIndex = attributes.lastIndex;
    const name = tag[2].toLowerCase();
    const closing = Boolean(tag[1]);
    if (!inHead && !templateDepth && !preformatted) table?.tag(name, closing, tail[0].slice(0, -1));
    if (name === 'head') {
      inHead = !closing;
    } else if (name === 'template') {
      templateDepth = closing ? Math.max(0, templateDepth - 1) : templateDepth + 1;
    } else if (name === 'body' && !closing && !templateDepth) {
      inHead = false;
    } else if (!closing && ['script', 'style', 'title', 'textarea'].includes(name)) {
      const end = new RegExp('</' + name + '\\s*>', 'gi');
      end.lastIndex = cursor;
      const close = end.exec(html);
      if (name === 'textarea') appendText(html.slice(cursor, close?.index));
      cursor = tags.lastIndex = close ? end.lastIndex : html.length;
    } else if (inHead || templateDepth) {
      continue;
    } else if (name === 'a') {
      closeLink();
      if (!closing) {
        link = anchorTarget(tail[0].slice(0, -1));
        if (link) {
          links.push(link);
          if (format === 'markdown' && !preformatted) chunks.push('[');
        }
      }
    } else if (/^h[1-6]$/.test(name)) {
      flush();
      headingLevel = closing ? 0 : Number(name[1]);
    } else if (name === 'pre') {
      flush();
      preformatted = !closing;
      if (!closing) codeBlockCount++;
    } else if (name === 'br') {
      if (headingLevel || preformatted) chunks.push(headingLevel ? ' ' : '\n');
      else flush();
    } else if (['p', 'div', 'li', 'tr', 'section', 'article', 'blockquote'].includes(name)) {
      flush();
      if (name === 'tr') cellsInRow = 0;
    } else if (!closing && (name === 'td' || name === 'th')) {
      if (cellsInRow > 0) chunks.push(' | ');
      cellsInRow++;
    }
  }
  appendText(html.slice(cursor));
  table?.end();
  closeLink();
  flush();
  return { content: lines.join('\n'), links, headings, proseLines, codeBlockCount };
};

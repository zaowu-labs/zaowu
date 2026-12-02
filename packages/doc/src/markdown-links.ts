import { scanMarkdown } from '@zaowu-labs/core';

const unescapePunctuation = (text: string): string => text.replace(/\\([!-/:-@[-\x60{-~])/g, '$1');
const referenceKey = (text: string): string =>
  unescapePunctuation(text).trim().replace(/\s+/g, ' ').toLowerCase();

interface Link {
  from: number;
  labelStart: number;
  labelEnd: number;
  to: number;
  url: string;
}

const collectLinks = (input: string, references: ReadonlyMap<string, string>): Link[] => {
  if (!input.includes('[') && !input.includes('<')) return [];
  // Index delimiters once. Unfinished code spans or parentheses in a manual
  // must not repeatedly scan the rest of a long paragraph.
  const parentheses = new Map<number, number>();
  const open: number[] = [];
  const codeEnd = new Map<number, number>();
  const ticks = new Map<number, number>();
  for (const token of input.matchAll(/\\[!-/:-@[-\x60{-~]|[()]|`+/g)) {
    const i = token.index!;
    if (token[0] === '(') open.push(i);
    else if (token[0] === ')' && open.length) parentheses.set(open.pop()!, i);
    else if (token[0][0] === '`') {
      const length = token[0].length;
      const previous = ticks.get(length);
      if (previous !== undefined) codeEnd.set(previous, i + length);
      ticks.set(length, i);
    }
  }
  const whitespace = /[ \t\r\n]*/y;
  const angle = /<((?:\\[^\r\n]|[^<>\r\n\\])*)>/y;
  const ending =
    /(?:[ \t\r\n]+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\)))?[ \t\r\n]*\)/y;
  const named = /\[((?:\\.|[^[\]\\])*)\]/y;
  const auto =
    /<((?:[a-z][a-z\d+.-]{1,31}:[^\s<>\p{Cc}]*|[a-z\d.!#$%&'*+/=?^_`{|}~-]+@[a-z\d-]+(?:\.[a-z\d-]+)+))>/iuy;
  const markers = /\\[!-/:-@[-\x60{-~]|`+|!?\[|\]|</g;
  const labels: { from: number; image: boolean }[] = [];
  const hits: Link[] = [];
  let match: RegExpExecArray | null;
  while ((match = markers.exec(input))) {
    const token = match[0];
    if (token[0] === '`') {
      markers.lastIndex = codeEnd.get(match.index) ?? markers.lastIndex;
      continue;
    }
    if (token === '<') {
      auto.lastIndex = match.index;
      const link = auto.exec(input);
      if (link) {
        hits.push({
          from: match.index,
          labelStart: match.index + 1,
          labelEnd: auto.lastIndex - 1,
          to: auto.lastIndex,
          url: link[1].includes(':') ? link[1] : 'mailto:' + link[1],
        });
        markers.lastIndex = auto.lastIndex;
      }
      continue;
    }
    if (token.endsWith('[') && token[0] !== '\\') {
      labels.push({ from: match.index, image: token === '![' });
      continue;
    }
    if (token !== ']') continue;
    const label = labels.pop();
    if (!label) continue;
    const labelStart = label.from + (label.image ? 2 : 1);
    let pos = markers.lastIndex;
    let url: string | undefined;
    if (input[pos] === '(') {
      whitespace.lastIndex = pos + 1;
      whitespace.exec(input);
      pos = whitespace.lastIndex;
      if (input[pos] === '<') {
        angle.lastIndex = pos;
        const target = angle.exec(input);
        if (!target) continue;
        url = target[1];
        pos = angle.lastIndex;
      } else {
        const begin = pos;
        while (pos < input.length && !/[\s)]/.test(input[pos])) {
          if (input[pos] === '(') {
            const close = parentheses.get(pos);
            if (close === undefined) break;
            pos = close + 1;
          } else if (input[pos] === '\\' && pos + 1 < input.length) pos += 2;
          else pos++;
        }
        url = input.slice(begin, pos);
      }
      ending.lastIndex = pos;
      if (!ending.test(input)) continue;
      pos = ending.lastIndex;
      url = unescapePunctuation(url);
    } else if (references.size > 0) {
      named.lastIndex = pos;
      const ref = named.exec(input);
      // CommonMark limits reference labels to 999 characters.
      const key =
        ref?.[1] || (match.index - labelStart <= 999 ? input.slice(labelStart, match.index) : '');
      url = key.length <= 999 ? references.get(referenceKey(key)) : undefined;
      if (ref) pos = named.lastIndex;
    }
    if (url === undefined) continue;
    hits.push({ from: label.from, labelStart, labelEnd: match.index, to: pos, url });
    markers.lastIndex = pos;
    // An image may form a link's entire label. Ordinary links cannot nest.
    if (!label.image) labels.length = 0;
  }
  return hits.sort((a, b) => a.from - b.from);
};

const renderLinks = (input: string, hits: Link[]): string => {
  if (!hits.length) return input;
  const boundaries = hits
    .flatMap((link) => [
      { from: link.from, to: link.labelStart, open: true },
      { from: link.labelEnd, to: link.to, open: false },
    ])
    .sort((a, b) => a.from - b.from);
  let cursor = 0;
  let depth = 0;
  const parts: string[] = [];
  for (const boundary of boundaries) {
    const part = input.slice(cursor, boundary.from);
    parts.push(depth ? unescapePunctuation(part) : part);
    depth += boundary.open ? 1 : -1;
    cursor = boundary.to;
  }
  parts.push(input.slice(cursor));
  return parts.join('');
};

export const scanDocumentMarkdown = (content: string) => {
  const parts = content.split(/(\r\n|[\r\n])/);
  const blocks: { first: number; last: number }[] = [];
  const references = new Map<string, string>();
  const scan = scanMarkdown(content, (index, text) => {
    const definition = text?.match(
      /^ {0,3}\[((?:\\.|[^[\]\\]){1,999})\]:[ \t]*(?:<((?:\\.|[^<>\\])*)>|(\S+?))(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^()]*\)))?[ \t]*$/
    );
    if (text === null || definition) {
      if (definition) {
        const key = referenceKey(definition[1]);
        if (!references.has(key))
          references.set(key, unescapePunctuation(definition[2] ?? definition[3]));
      }
      parts[2 * index] = '';
      if (2 * index + 1 < parts.length) parts[2 * index + 1] = '';
      return;
    }
    parts[2 * index] = text;
    const block = blocks.at(-1);
    if (block && block.last + 1 === index) block.last = index;
    else blocks.push({ first: index, last: index });
  });
  const links: string[] = [];
  for (const { first, last } of blocks) {
    const start = 2 * first;
    const end = 2 * last + 1;
    const paragraph = parts.slice(start, end).join('');
    const hits = collectLinks(paragraph, references);
    if (!hits.length) continue;
    for (const hit of hits) links.push(hit.url);
    parts.fill('', start, end);
    parts[start] = renderLinks(paragraph, hits);
  }
  return { scan, links, text: parts.join('') };
};

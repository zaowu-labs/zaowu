import { scanMarkdown } from '@zaowu-labs/core';
import { largeTable, type TableCollector } from './table-grid.js';

// Preserve inline Markdown. Only unescape table delimiters and literal
// backslashes. An unmatched backtick must not swallow the rest of a row.
function cells(line: string) {
  const text = line.trim();
  const markers = new Map<number, number>();
  for (const match of text.matchAll(/\x60+/g)) markers.set(match[0].length, match.index!);
  let code = 0,
    value = '',
    separators = 0;
  const fields: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') {
      const next = text[i + 1];
      if (next === '|' || next === '\\') {
        // Inline code is source text. Keep both slashes of an escaped
        // JSON backslash. A lone slash can still escape a table pipe.
        if (code && next === '\\') value += c;
        value += text[++i];
        continue;
      }
      if (!code && next === '\x60') {
        value += c + text[++i];
        continue;
      }
    }
    if (c === '\x60') {
      let end = i + 1;
      while (text[end] === c) end++;
      const length = end - i;
      if (code === length) code = 0;
      else if (!code && (markers.get(length) ?? -1) > i) code = length;
      value += text.slice(i, end);
      i = end - 1;
      continue;
    }
    if (c === '|' && !code) {
      if (i > 0) fields.push(value.trim());
      value = '';
      separators++;
      if (fields.length > 1024) largeTable();
    } else value += c;
  }
  if (value || !separators) fields.push(value.trim());
  return separators ? fields : [];
}

export function collectMarkdownTables(text: string, tables: TableCollector) {
  let prior: string[] = [];
  let previous = -2;
  const append = (values: string[]) => {
    tables.row();
    for (const text of values) tables.cell({ text });
  };
  scanMarkdown(text, (index, raw) => {
    const eligible = raw?.includes('|') && !/^ {0,3}#{1,6}\s/.test(raw);
    if (index !== previous + 1 || !eligible) {
      tables.end(previous + 1);
      prior = [];
    }
    previous = index;
    if (!eligible || raw === null) return;
    const values = cells(raw);
    if (!values.length) {
      tables.end(index);
      prior = [];
      return;
    }
    if (tables.active) {
      append(values);
      return;
    }
    if (prior.length === values.length && values.every((value) => /^:?-+:?$/.test(value))) {
      tables.begin(index);
      append(prior);
    }
    prior = values;
  });
  tables.end(previous + 1);
}

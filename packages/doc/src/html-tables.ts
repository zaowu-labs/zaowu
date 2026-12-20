import { invalidTable, type TableCollector } from './table-grid.js';

function spans(attributes: string) {
  let width = 1,
    height = 1;
  for (const part of attributes.matchAll(
    /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g
  )) {
    const key = part[1].toLowerCase();
    if (key !== 'colspan' && key !== 'rowspan') continue;
    const value = (part[2] ?? part[3] ?? part[4] ?? '').trim();
    if (!/^\d+$/.test(value) || Number(value) < 1)
      invalidTable('HTML spans must specify positive integers.');
    if (key === 'colspan') width = Number(value);
    else height = Number(value);
  }
  return { width, height };
}

// Consumes exactly the same visible text and tag events as readHtml.
export function htmlTableReader(tables: TableCollector) {
  let cell: { width: number; height: number; parts: string[] } | undefined;
  const finish = () => {
    if (!cell) return;
    const text = cell.parts
      .join('')
      .replace(/[ \t\r\f]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .trim();
    tables.cell({ text, width: cell.width, height: cell.height });
    cell = undefined;
  };
  return {
    text(value: string) {
      cell?.parts.push(value.replace(/\s+/g, ' '));
    },
    tag(name: string, closing: boolean, attributes: string) {
      if (name === 'table') {
        if (closing) {
          finish();
          tables.end();
        } else tables.begin();
      } else if (tables.active) {
        if (name === 'tr') {
          finish();
          if (!closing) tables.row();
        } else if (name === 'td' || name === 'th') {
          finish();
          if (!closing) cell = { ...spans(attributes), parts: [] };
        } else if (!closing && ['br', 'p', 'div', 'li'].includes(name)) cell?.parts.push('\n');
      }
    },
    end() {
      if (tables.active) invalidTable('HTML table is missing its closing tag.');
    },
  };
}

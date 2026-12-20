import { invalidTable, type TableCollector } from './table-grid.js';
import { children, child, word, attr } from './docx-xml.js';

// Content controls and tracked insertions may wrap entire rows or cells.
// Traverse these containers only. Nested tables own their own grid.
export function gridItems(parent: Element, name: 'tr' | 'tc'): Element[] {
  return children(parent).flatMap((item) => {
    if (word(item, name)) {
      // A deleted row can retain all of its cell text in WordprocessingML.
      if (name === 'tr' && child(child(item, 'trPr'), 'del')) return [];
      return [item];
    }
    if (['sdt', 'sdtContent', 'ins', 'moveTo', 'customXml'].some((wrapper) => word(item, wrapper)))
      return gridItems(item, name);
    return [];
  });
}
export function collectWordTable(
  item: Element,
  tables: TableCollector,
  blocks: (cell: Element) => string[]
) {
  tables.begin();
  const offset = (pr: Element | undefined, key: string) => {
    const raw = attr(child(pr, key), 'val');
    if (!raw) return;
    const size = Number(raw);
    if (!Number.isInteger(size) || size < 0 || size > 1024)
      invalidTable('Invalid Word table grid offset.');
    for (let i = 0; i < size; i++) tables.cell({ text: '' });
  };
  for (const row of gridItems(item, 'tr')) {
    tables.row();
    const props = child(row, 'trPr');
    offset(props, 'gridBefore');
    for (const cell of gridItems(row, 'tc')) {
      const pr = child(cell, 'tcPr');
      if (child(pr, 'hMerge'))
        invalidTable('Legacy Word horizontal merges require conversion to a standard grid span.');
      const width = Number(attr(child(pr, 'gridSpan'), 'val') || 1);
      const vertical = child(pr, 'vMerge');
      if (vertical && !['', 'restart', 'continue'].includes(attr(vertical, 'val')))
        invalidTable('Invalid Word vertical merge.');
      const merge = vertical
        ? attr(vertical, 'val') === 'restart'
          ? 'start'
          : 'continue'
        : undefined;
      tables.cell({ text: blocks(cell).join('\n').trim(), width, merge });
    }
    offset(props, 'gridAfter');
  }
  tables.end();
}

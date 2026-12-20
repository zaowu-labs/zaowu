import { ZaoWuError } from '@zaowu-labs/core';

export interface TableSpan {
  row: number;
  column: number;
  rowSpan: number;
  columnSpan: number;
}
export interface DocumentTable {
  number: number;
  page?: number;
  inferred?: true;
  line?: number;
  endLine?: number;
  columnCount: number;
  rowCount: number;
  headers: string[];
  headerGrid?: string[][];
  rows: string[][];
  spans: TableSpan[];
  paddedRows: number;
}
export interface DocumentTables {
  schemaVersion: 1;
  status: 'ok';
  filePath: string;
  format: 'markdown' | 'html' | 'docx' | 'pdf';
  tableCount: number;
  tables: DocumentTable[];
}

export function invalidTable(why: string): never {
  throw new ZaoWuError({
    code: 'DOCUMENT_READ_FAILED',
    message: 'Cannot reconstruct the table reliably.',
    why,
    fix: 'Check the table structure, remove nesting or export a simple rectangular table.',
  });
}
export function largeTable(): never {
  throw new ZaoWuError({
    code: 'DOCUMENT_INPUT_TOO_LARGE',
    message: 'Document tables exceed the extraction limits.',
    why: 'At most 200 tables, 1024 columns, 500,000 expanded cells and two million text characters are supported.',
    fix: 'Split the document into smaller tables and try again.',
  });
}

export interface TableCell {
  text: string;
  width?: number;
  height?: number;
  merge?: 'start' | 'continue';
}

// Only the anchor owns the value. Mark every covered slot explicitly, so a
// later cell can never slide into a merged region or multiply an amount.
export class TableCollector {
  constructor(readonly borderless = false) {}
  private inferred = false;
  readonly tables: DocumentTable[] = [];
  private remaining = 500000;
  private characters = 0;
  private rowCount = 0;
  private cellCount = 0;
  private grid?: string[][];
  private spans: TableSpan[] = [];
  private column = 0;
  private width = 0;
  private line?: number;
  private page?: number;
  private vertical = new Map<number, TableSpan>();
  get active() {
    return !!this.grid;
  }
  begin(line?: number, page?: number, inferred = false) {
    this.inferred = inferred;
    this.page = page;
    if (this.active) invalidTable('Nested tables cannot be flattened safely.');
    this.grid = [];
    this.line = line;
    this.spans = [];
    this.vertical.clear();
    this.column = this.width = this.rowCount = this.cellCount = 0;
  }
  row() {
    if (!this.grid) return;
    this.rowCount++;
    if (this.rowCount > this.remaining) largeTable();
    this.grid[this.rowCount - 1] ??= [];
    this.column = 0;
  }
  cell({ text, width = 1, height = 1, merge }: TableCell) {
    if (!this.grid) return;
    if (!this.rowCount) this.row();
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1)
      invalidTable('A cell has an invalid row or column span.');
    const index = this.rowCount - 1;
    const row = this.grid[index];
    while (row[this.column] !== undefined) this.column++;
    const start = this.column;
    this.column += width;
    this.width = Math.max(this.width, this.column);
    this.characters += text.length;
    this.cellCount += width * height;
    if (
      this.width > 1024 ||
      this.cellCount > this.remaining ||
      this.characters > 2000000 ||
      Math.max(index + height, this.grid.length) * this.width > this.remaining
    )
      largeTable();
    if (merge === 'continue') {
      const span = this.vertical.get(start);
      if (
        !span ||
        span.row + span.rowSpan !== this.rowCount ||
        span.columnSpan !== width ||
        text.trim()
      )
        invalidTable('An inconsistent Word vertical merge would lose cell content.');
      span.rowSpan++;
    } else if (width > 1 || height > 1 || merge === 'start') {
      const span = { row: this.rowCount, column: start + 1, rowSpan: height, columnSpan: width };
      this.spans.push(span);
      if (merge === 'start') this.vertical.set(start, span);
    }
    for (let y = index; y < index + height; y++) {
      const target = (this.grid[y] ??= []);
      for (let x = start; x < this.column; x++) {
        if (target[x] !== undefined) invalidTable('Two merged cells overlap.');
        target[x] = x === start && y === index ? text : '';
      }
    }
  }
  end(endLine?: number) {
    const grid = this.grid;
    this.grid = undefined;
    if (!grid || !this.width) return;
    if (grid.length !== this.rowCount) invalidTable('A cell spans beyond the last table row.');
    if (this.tables.length >= 200 || this.width * grid.length > this.remaining) largeTable();
    this.remaining -= this.width * grid.length;
    let paddedRows = 0;
    for (const row of grid) {
      let padded = false;
      for (let i = 0; i < this.width; i++)
        if (row[i] === undefined) {
          row[i] = '';
          padded = true;
        }
      if (padded) paddedRows++;
    }
    const [headers, ...rows] = grid;
    this.tables.push({
      number: this.tables.length + 1,
      ...(this.inferred ? { inferred: true as const } : {}),
      ...(this.page ? { page: this.page } : {}),
      ...(this.line ? { line: this.line, endLine } : {}),
      headers,
      rows,
      columnCount: this.width,
      rowCount: rows.length,
      paddedRows,
      spans: this.spans.filter((s) => s.rowSpan > 1 || s.columnSpan > 1),
    });
  }
}

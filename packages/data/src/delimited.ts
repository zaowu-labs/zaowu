import type { SourceLocation } from './source-location.js';
import { ZaoWuError } from '@zaowu-labs/core';
import { MAX_DATA_COLUMNS, assertTableSize, dataTooLarge } from './input-limits.js';

interface ParsedDelimitedLine {
  values: string[];
  trimmedCells: number;
}

interface CellCollector {
  values: string[];
  trimmedCells: number;
  push(value: string): void;
}

const createCellCollector = (header = false): CellCollector => ({
  values: [],
  trimmedCells: 0,
  push(value: string): void {
    if (this.values.length >= MAX_DATA_COLUMNS) throw dataTooLarge();
    const trimmed = value.trim();

    if (value !== trimmed) {
      this.trimmedCells += 1;
    }

    // Header ownership needs to distinguish exact from padded spellings.
    this.values.push(header ? value : trimmed);
  },
});

const parseTsvLine = (line: string, header: boolean): ParsedDelimitedLine => {
  const cells = createCellCollector(header);

  for (const value of line.split('\t', MAX_DATA_COLUMNS + 1)) {
    cells.push(value);
  }

  return { values: cells.values, trimmedCells: cells.trimmedCells };
};

interface ParsedDelimitedRecords {
  records: ParsedDelimitedLine[];
  width: number;
  emptyLineCount: number;
}

/**
 * Record-aware CSV parser (RFC 4180). Unlike a naive line split, this tracks
 * quote state across newlines, so a quoted field containing a newline —
 * `"line one\nline two"` — stays a single field instead of being torn across
 * two records. Blank records (whose raw text trims to empty) are excluded and
 * counted as empty lines, matching the previous line-filtering behavior.
 */
export const parseCsvRecords = (
  content: string,
  limit = Infinity,
  locations?: SourceLocation[]
): ParsedDelimitedRecords => {
  const records: ParsedDelimitedLine[] = [];
  let emptyLineCount = 0;
  let widestRecord = 0;
  let count = 0;
  let cells: CellCollector | undefined = createCellCollector(true);
  let physicalLine = 1,
    firstLine = 1;
  let recordStart = 0;
  let fieldStart = 0;
  let opening = -1;
  let closing = -1;
  let columns = 0;
  let quoted = false;

  function invalidQuote(unclosed = false): never {
    const position =
      firstLine === physicalLine ? `line ${firstLine}` : `lines ${firstLine}–${physicalLine}`;
    const rule = unclosed
      ? 'The file ended before the quoted field was closed.'
      : 'A quote must open at the start of a field and close before a delimiter or the end of a record.';
    throw new ZaoWuError({
      code: 'DATA_READ_FAILED',
      message: unclosed
        ? 'CSV contains an unclosed quoted field.'
        : 'CSV contains a misplaced quote.',
      why: `CSV ${position}, field ${columns + 1}. ${rule}`,
      fix: unclosed
        ? 'Close the quoted field or re-export the file as valid CSV.'
        : 'Escape a literal quote as two quotes inside a quoted field, or re-export valid CSV.',
    });
  }

  // Keep offsets, not a character-by-character copy of a potentially large cell.
  // Beyond the prefix still check quoting, width and all record/cell limits.
  const finishCell = (end: number) => {
    if (++columns > MAX_DATA_COLUMNS) throw dataTooLarge();
    if (cells) {
      const value =
        opening < 0
          ? content.slice(fieldStart, end)
          : content.slice(fieldStart, opening) +
            content.slice(opening + 1, closing).replaceAll('""', '"') +
            content.slice(closing + 1, end);
      cells.push(value);
    }
    opening = closing = -1;
    fieldStart = end + 1;
  };
  const finishRecord = (end: number) => {
    if (!columns && !content.slice(recordStart, end).trim()) {
      emptyLineCount++;
    } else {
      finishCell(end);
      widestRecord = Math.max(widestRecord, columns);
      assertTableSize(count++, widestRecord);
      if (count > 1) locations?.push({ kind: 'lines', start: firstLine, end: physicalLine });
      if (cells) records.push({ values: cells.values, trimmedCells: cells.trimmedCells });
    }
    cells = count <= limit ? createCellCollector(count === 0) : undefined;
    columns = 0;
    opening = closing = -1;
    recordStart = fieldStart = end + 1;
  };

  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    if (quoted) {
      if (char === '\r' || (char === '\n' && content[i - 1] !== '\r')) physicalLine++;
      if (char === '"') {
        if (content[i + 1] === '"') i++;
        else {
          closing = i;
          quoted = false;
        }
      }
      continue;
    }
    if (char === '"') {
      if (closing >= 0 || content.slice(fieldStart, i).trim()) invalidQuote();
      opening = i;
      quoted = true;
    } else if (char === ',') finishCell(i);
    else if (char === '\n' || char === '\r') {
      finishRecord(i);
      firstLine = ++physicalLine;
      if (char === '\r' && content[i + 1] === '\n') {
        i++;
        recordStart = fieldStart = i + 1;
      }
    } else if (closing >= 0 && char !== ' ' && char !== '\t') invalidQuote();
  }

  if (quoted) invalidQuote(true);
  if (recordStart < content.length) finishRecord(content.length);
  return { records, emptyLineCount, width: widestRecord };
};

export const parseTsvRecords = (
  content: string,
  limit = Infinity,
  locations?: SourceLocation[]
): ParsedDelimitedRecords => {
  const records: ParsedDelimitedLine[] = [];
  let emptyLineCount = 0;
  let width = 0;
  let count = 0;
  // Walk one record at a time. Never allocate all lines just to keep a prefix.
  let start = 0;
  while (start < content.length) {
    let end = start;
    while (end < content.length && content[end] !== '\r' && content[end] !== '\n') end++;
    const line = content.slice(start, end);
    start = end + (content[end] === '\r' && content[end + 1] === '\n' ? 2 : 1);
    if (!line.includes('\t') && line.trim() === '') {
      emptyLineCount += 1;
      continue;
    }
    if (count > 0)
      locations?.push({
        kind: 'lines',
        start: count + emptyLineCount + 1,
        end: count + emptyLineCount + 1,
      });
    if (count <= limit) {
      const record = parseTsvLine(line, count === 0);
      width = Math.max(width, record.values.length);
      records.push(record);
    } else {
      let columns = 1;
      for (let i = 0; i < line.length; i++) if (line[i] === '\t') columns++;
      width = Math.max(width, columns);
    }
    assertTableSize(count++, width);
  }
  return { records, emptyLineCount, width };
};

export const serializeDelimitedLine = (
  values: readonly string[],
  delimiter: ',' | '\t'
): string => {
  const emptySingleCell = values.length === 1 && !values[0].trim();
  if (delimiter === '\t') {
    if (emptySingleCell || values.some((value) => /[\t\r\n]/.test(value))) {
      throw new ZaoWuError({
        code: 'DATA_FORMAT_UNSUPPORTED',
        message: 'This record cannot be written as plain TSV.',
        why: 'A tab or line break inside a cell would split the record. A single empty cell would become a blank line.',
        fix: 'Choose a .csv output path to preserve the record.',
      });
    }
    return values.map((value) => value.trim()).join(delimiter);
  }
  if (emptySingleCell) return '""';
  return values
    .map((value) => {
      const trimmed = value.trim();

      if (/[",\n\r]/.test(trimmed)) {
        return `"${trimmed.replaceAll('"', '""')}"`;
      }

      return trimmed;
    })
    .join(delimiter);
};

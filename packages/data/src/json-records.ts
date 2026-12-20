import { readJsonToken } from './json-comparison.js';
import { ZaoWuError } from '@zaowu-labs/core';
import { assertTableSize } from './input-limits.js';
import { jsonCells } from './json-cells.js';
import type { TableReadContext } from './source.js';

function invalid(message: string, why: string, fix: string): never {
  throw new ZaoWuError({ code: 'DATA_READ_FAILED', message, why, fix });
}

export function readJsonRecords(
  source: string,
  format: 'json' | 'jsonl',
  context: TableReadContext
) {
  const { limit = Infinity, locations, comparison } = context;
  const columns = new Map<string, { index: number; lastRecord: number }>();
  const rows: string[][] = [];
  let count = 0,
    emptyLineCount = 0;

  function read(text: string, line?: number) {
    let parsed: unknown;
    const at = line ? ' at line ' + line : '';
    try {
      parsed = JSON.parse(text);
    } catch {
      invalid(
        'Could not read JSON data.',
        'Invalid JSON' + at + '.',
        line
          ? 'Put one complete JSON object on each line.'
          : 'Check the JSON syntax or use .jsonl for one object per line.'
      );
    }
    const array = Array.isArray(parsed);
    if (line && array)
      invalid(
        'JSON Lines data must contain records.',
        'Expected one object' + at + '.',
        'Use .json for an array of records.'
      );
    if (!line && !array) locations?.push({ kind: 'json', index: null });
    const records: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
    assertTableSize(count + records.length, columns.size);
    const cells = jsonCells(text);
    if (array) cells.next();
    for (const [i, record] of records.entries()) {
      if (!record || typeof record !== 'object' || Array.isArray(record))
        invalid(
          'JSON data must contain records.',
          'Expected a JSON object' + (at || ' at record ' + (count + 1)) + '.',
          'Use records such as [{"name":"A","amount":10}] in JSON or one object per line in JSON Lines.'
        );
      if (i) cells.next();
      cells.next(); // opening brace
      count++;
      const keep = count <= limit;
      const row = keep ? new Array<string>(columns.size).fill('') : undefined;
      let key = cells.next();
      while (key !== '}') {
        const name = JSON.parse(key) as string;
        if (comparison?.jsonTypes && name.trim() !== name)
          invalid(
            'Whitespace around a JSON field name.',
            'A field name in record ' + count + at + ' would be trimmed during header matching.',
            'Remove surrounding spaces from the field names or omit --json-types to compare parsed text.'
          );
        let column = columns.get(name);
        if (!column) {
          assertTableSize(count, columns.size + 1);
          column = { index: columns.size, lastRecord: 0 };
          columns.set(name, column);
        }
        if (column.lastRecord === count)
          invalid(
            'Repeated JSON field' + (comparison ? ' in the ' + comparison.side : '') + '.',
            'Record ' + count + at + ' defines the same column more than once.',
            'Keep a single value per field before reading the table.'
          );
        column.lastRecord = count;
        cells.next(); // colon
        const value = comparison?.jsonTypes
          ? readJsonToken(cells.next, count, line)
          : cells.value(keep);
        if (row) row[column.index] = value;
        key = cells.next();
        if (key === ',') key = cells.next();
      }
      if (row) rows.push(row);
      if (line) locations?.push({ kind: 'lines', start: line, end: line });
    }
  }

  if (format === 'json') read(source);
  else {
    // Do not allocate an array of every physical line. Validate the full
    // tail even when only the first few rows will be returned.
    let line = 0;
    for (let start = 0; start < source.length; ) {
      const lf = source.indexOf('\n', start);
      const end = lf < 0 ? source.length : lf;
      line++;
      const text = source.slice(start, end);
      if (/^[\t\r ]*$/.test(text)) emptyLineCount++;
      else read(text, line);
      start = end + 1;
    }
    if (!count)
      invalid(
        'No JSON Lines records found.',
        'The input has no nonblank lines.',
        'Provide at least one JSON object on its own line.'
      );
  }
  for (const row of rows) while (row.length < columns.size) row.push('');
  return { rows, sourceKeys: [...columns.keys()], emptyLineCount };
}

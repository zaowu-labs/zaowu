import { ZaoWuError } from '@zaowu-labs/core';
import { assertTableSize } from './input-limits.js';

// Native parsing checks the whole grammar. Walk just the record fields a second
// time to read their source text; Node 20's JSON reviver cannot recover numbers.
export const readJsonRecords = (source: string): Record<string, string>[] => {
  const parsed: unknown = JSON.parse(source);
  const records: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
  assertTableSize(records.length, 0);
  if (records.some((item) => !item || typeof item !== 'object' || Array.isArray(item))) {
    throw new ZaoWuError({
      code: 'DATA_READ_FAILED',
      message: 'JSON data must contain records.',
      why: 'Table commands require an object or an array of objects; primitive and mixed arrays have no stable columns.',
      fix: 'Use records such as [{"name":"A","amount":10}] or export a CSV table.',
    });
  }

  // A quoted string is a single token even when it contains braces or commas.
  const tokens = /"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g;
  const next = (): string => tokens.exec(source)![0];
  if (Array.isArray(parsed)) next();
  return records.map((record, index) => {
    assertTableSize(records.length, Object.keys(record as object).length);
    if (index) next(); // separator
    next(); // opening brace
    let key = next();
    while (key !== '}') {
      next(); // colon
      const first = next();
      let cell: string;
      if (first === '{' || first === '[') {
        // Keep composite cells as compact JSON with the original number tokens.
        const start = tokens.lastIndex - 1;
        let depth = 1;
        while (depth) {
          const token = next();
          if (token === '{' || token === '[') depth++;
          if (token === '}' || token === ']') depth--;
        }
        cell = source
          .slice(start, tokens.lastIndex)
          .replace(/"(?:[^"\\]|\\.)*"|\s+/g, (token) => (token.startsWith('"') ? token : ''));
      } else {
        cell = first.startsWith('"')
          ? (JSON.parse(first) as string).trim()
          : first === 'null'
            ? ''
            : first;
      }
      (record as Record<string, unknown>)[JSON.parse(key) as string] = cell;
      key = next();
      if (key === ',') key = next();
    }
    return record as Record<string, string>;
  });
};

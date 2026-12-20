import { ZaoWuError } from '@zaowu-labs/core';
import type { ComparisonKey } from './comparison-key.js';

export type JsonKeyType = 'string' | 'number' | 'boolean';
export type JsonCellType = JsonKeyType | 'missing' | 'null' | 'array' | 'object';

// In typed comparisons each grid entry holds ONE JSON token (or a complete
// container). The empty grid entry is reserved for an absent property.
// JSON.parse already validated the grammar. Never round numbers through JS.
export function readJsonToken(next: () => string, record: number, line?: number) {
  function invalid(message: string, fix: string): never {
    throw new ZaoWuError({
      code: 'DATA_READ_FAILED',
      message,
      why: 'Check the nested JSON in record ' + record + (line ? ' at line ' + line : '') + '.',
      fix,
    });
  }
  function read(first: string, depth: number): string {
    if (first.startsWith('"'))
      return first.includes('\\') ? JSON.stringify(JSON.parse(first)) : first;
    if (first !== '{' && first !== '[') return first;
    if (depth >= 128)
      invalid(
        'JSON cell exceeds 128 levels of nesting.',
        'Flatten the nested value and compare the files again.'
      );
    let item = next();
    if (first === '[') {
      let result = '[';
      while (item !== ']') {
        result += read(item, depth + 1);
        item = next();
        if (item === ',') {
          result += ',';
          item = next();
        }
      }
      return result + ']';
    }
    const fields = new Map<string, string>();
    while (item !== '}') {
      const key = JSON.parse(item) as string;
      if (fields.has(key))
        invalid(
          'Repeated field in a nested JSON object.',
          'Give each field a unique name in that object.'
        );
      next(); // colon
      fields.set(key, read(next(), depth + 1));
      item = next();
      if (item === ',') item = next();
    }
    // Append in UTF-16 code unit order, independent of locale and of
    // JavaScript's special enumeration rules for integer-like keys.
    let result = '{';
    for (const key of [...fields.keys()].sort()) {
      if (result.length > 1) result += ',';
      result += JSON.stringify(key) + ':' + fields.get(key);
    }
    return result + '}';
  }
  return read(next(), 0);
}

export function jsonCellType(token: string): JsonCellType {
  switch (token[0]) {
    case undefined:
      return 'missing';
    case '"':
      return 'string';
    case '[':
      return 'array';
    case '{':
      return 'object';
    case 'n':
      return 'null';
    case 't':
    case 'f':
      return 'boolean';
    default:
      return 'number';
  }
}

export function jsonCellText(token: string): string {
  return token.startsWith('"') ? (JSON.parse(token) as string) : token;
}

export function jsonKeyType(token: string): JsonKeyType | undefined {
  const kind = jsonCellType(token);
  if (kind === 'number' || kind === 'boolean') return kind;
  if (kind === 'string' && jsonCellText(token).trim()) return kind;
}

// Called only on keys already validated while indexing each input.
export function jsonIdentity(tokens: ComparisonKey) {
  const parts = typeof tokens === 'string' ? [tokens] : tokens;
  const keyTypes = parts.map((token) => jsonKeyType(token)!);
  const key = typeof tokens === 'string' ? jsonCellText(tokens) : parts.map(jsonCellText);
  return { key, keyTypes };
}

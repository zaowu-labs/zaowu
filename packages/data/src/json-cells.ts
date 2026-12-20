// JSON.parse validates the grammar first. Read source tokens separately:
// property enumeration reorders numeric keys, and a JS number cannot recover
// the spelling of a decimal, negative zero or a very large identifier.
export function jsonCells(text: string) {
  let cursor = 0;

  function quoted() {
    const begin = cursor++;
    while (cursor < text.length) {
      const c = text[cursor++];
      if (c === '"') return text.slice(begin, cursor);
      if (c === '\\') cursor++;
    }
    throw new SyntaxError('Incomplete JSON string.');
  }

  const token = /[{}[\],:]|[^\s{}[\],:"]+/y;
  function next() {
    while (cursor < text.length && text.charCodeAt(cursor) <= 32) cursor++;
    if (text[cursor] === '"') return quoted();
    token.lastIndex = cursor;
    const value = token.exec(text);
    if (!value) throw new SyntaxError('Incomplete JSON record.');
    cursor = token.lastIndex;
    return value[0];
  }

  function value(keep: boolean) {
    const first = next();
    if (first === '{' || first === '[') {
      const start = cursor - 1;
      let depth = 1;
      while (depth) {
        const item = next();
        if (item === '{' || item === '[') depth++;
        if (item === '}' || item === ']') depth--;
      }
      return keep ? compact(text.slice(start, cursor)) : '';
    }
    if (!keep || first === 'null') return '';
    return first.startsWith('"') ? (JSON.parse(first) as string).trim() : first;
  }

  return { next, value };
}

// Copy each code unit at most once. Long escaped strings and deeply nested
// values must not require a recursive walk or a regex backtracking stack.
function compact(raw: string) {
  if (!/[\t\n\r ]/.test(raw)) return raw;
  const bytes = Buffer.alloc(raw.length * 2);
  let quoted = false,
    end = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (!quoted && raw.charCodeAt(i) <= 32) continue;
    bytes.writeUInt16LE(raw.charCodeAt(i), end);
    end += 2;
    if (quoted && ch === '\\') {
      bytes.writeUInt16LE(raw.charCodeAt(++i), end);
      end += 2;
    } else if (ch === '"') quoted = !quoted;
  }
  return bytes.toString('utf16le', 0, end);
}

import { numberAt } from './comparison-limits.js';

// Diff fragments need not be valid modules. Recognize Python's quoting and
// comments without loading a parser or treating floor division as a comment.
export function pythonScanner() {
  let quote = '';
  function scan(line: string) {
    const tokens: string[] = [];
    if (line.length > 16384) return [line];
    const parts = /\s+|['"]|[\p{L}\p{M}\p{N}_]+|>=|<=|==|!=|:=|>>|<<|./guy;
    let i = 0;
    while (i < line.length) {
      const start = i;
      parts.lastIndex = i;
      const token = quote || numberAt(line, i) || parts.exec(line)?.[0];
      if (!token || token === '#') break;
      if (!quote && token !== "'" && token !== '"') {
        if (token.trim()) tokens.push(token);
        i += token.length;
        continue;
      }
      if (!quote) {
        quote = line.startsWith(token.repeat(3), i) ? token.repeat(3) : token;
        i += quote.length;
      }
      while (i < line.length) {
        if (line[i] === '\\') {
          i += 2;
          continue;
        }
        if (line.startsWith(quote, i)) {
          i += quote.length;
          quote = '';
          break;
        }
        i++;
      }
      tokens.push(line.slice(start, i));
    }
    return tokens;
  }
  return (lines: readonly string[], context: readonly string[] = []) => {
    for (const line of context) scan(line);
    return lines.map(scan);
  };
}

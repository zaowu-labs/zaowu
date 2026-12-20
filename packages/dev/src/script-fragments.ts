import { numberAt } from './comparison-limits.js';
export const MAX_SCRIPT_LINE = 16384;
// Fragments can start in the middle of a function. Keep quoted operands in
// the pairing key but never interpret their contents as changed operators.
export function scriptScanner() {
  let block = false;
  let template = false;
  const interpolations: number[] = [];
  function scan(line: string) {
    if (line.length > MAX_SCRIPT_LINE) return { tokens: [line], code: line };
    let code = '';
    const tokens: string[] = [];
    const parts =
      /\s+|\/\/|\/\*|['"`]|[\p{L}\p{M}\p{N}_$]+|===|!==|=>|>=|<=|==|!=|&&=?|\|\|=?|\?\?=?|\?\.|>>|<<|\+\+|--|./guy;
    let i = 0;
    while (i < line.length) {
      if (block) {
        const end = line.indexOf('*/', i);
        if (end === -1) break;
        i = end + 2;
        block = false;
        code += ' ';
        continue;
      }
      parts.lastIndex = i;
      const t = template ? '`' : (numberAt(line, i) ?? parts.exec(line)?.[0]);
      if (!t || t === '//') break;
      const start = i;
      if (!template) i += t.length;
      if (t === '/*') {
        block = true;
        continue;
      }
      if (interpolations.length) {
        const level = interpolations.length - 1;
        if (t === '{') interpolations[level]++;
        if (t === '}' && --interpolations[level] === 0) {
          interpolations.pop();
          template = true;
          tokens.push(t);
          code += ' ';
          continue;
        }
      }
      if (t === '"' || t === "'" || t === '`') {
        let closed = false;
        while (i < line.length) {
          const char = line[i++];
          if (char === '\\') i++;
          else if (t === '`' && char === '$' && line[i] === '{') {
            i++;
            interpolations.push(1);
            closed = true;
            break;
          } else if (char === t) {
            closed = true;
            break;
          }
        }
        template = t === '`' && !closed;
        tokens.push(line.slice(start, i));
        code += ' "" ';
        continue;
      }
      if (
        t === '/' &&
        (!tokens.length || ['=', '(', '!', ',', 'return', ':', '&&', '||'].includes(tokens.at(-1)!))
      ) {
        let inClass = false;
        while (i < line.length) {
          const char = line[i++];
          if (char === '\\') i++;
          else if (char === '[') inClass = true;
          else if (char === ']') inClass = false;
          else if (char === '/' && !inClass) break;
        }
        tokens.push(line.slice(start, i));
        code += ' / / ';
        continue;
      }
      if (t.trim()) tokens.push(t);
      code += t;
    }
    return { tokens, code };
  }
  return (lines: readonly string[]) => lines.map(scan);
}

export type ScriptLine = { tokens: string[] };

// Do not concatenate a whole generated patch or read past a Git context gap.
export function ahead(lines: ScriptLine[], row: number, index: number) {
  const result: string[] = [];
  for (let i = row; i < Math.min(row + 8, lines.length) && result.length < 128; i++) {
    const start = i === row ? index : 0;
    result.push(...lines[i].tokens.slice(start, start + 128 - result.length));
  }
  return result;
}

export function afterPair(tokens: string[], index: number, open: string, close: string) {
  let depth = 0;
  for (let i = index; i < tokens.length; i++) {
    if (tokens[i] === open) depth++;
    if (tokens[i] === close) depth--;
    else if (close === '>' && tokens[i] === '>>') depth -= 2;
    if (depth === 0) return i + 1;
    if (depth < 0) return -1;
  }
  return -1;
}

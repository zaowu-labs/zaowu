import { importedCall, nodeImports, type Binding } from './script-imports.js';
import { ahead, afterPair, type ScriptLine } from './script-fragments.js';

// Track simple parameters with a braced body. Do not treat names in
// nested type expressions or default arguments as parameters.
function parameters(tokens: string[]) {
  const end = afterPair(tokens, 0, '(', ')');
  if (end < 0) return;
  const body = tokens[end] === '=>' ? end + 1 : end;
  if (tokens[body] !== '{') return;
  const names: string[] = [];
  let nested = 0;
  for (let i = 1; i < end - 1; i++) {
    if (!nested && (i === 1 || tokens[i - 1] === ',')) names.push(tokens[i]);
    if (['(', '[', '{', '<'].includes(tokens[i])) nested++;
    if ([')', ']', '}', '>'].includes(tokens[i])) nested--;
  }
  return { body, names };
}

// Only visible bindings in the current patch window are known. Remember
// changes per lexical block rather than copying every alias at each brace.
export function scopedImports() {
  const aliases = new Map<string, Binding>();
  const restore = new Map<number, Map<string, Binding | undefined>>();
  const pending = new Map<number, string[]>();
  let depth = 0,
    position = 0;
  function bind(name: string, kind?: Binding) {
    if (depth) {
      let saved = restore.get(depth);
      if (!saved) {
        saved = new Map();
        restore.set(depth, saved);
      }
      if (!saved.has(name)) saved.set(name, aliases.get(name));
    }
    if (kind) aliases.set(name, kind);
    else aliases.delete(name);
  }
  return (lines: ScriptLine[], row: number, i: number, computed?: string) => {
    const tokens = lines[row].tokens;
    const token = tokens[i],
      next = tokens[i + 1];
    position++;
    if (token === '{' || token.endsWith('${')) {
      depth++;
      for (const name of pending.get(position) ?? []) if (aliases.has(name)) bind(name);
      pending.delete(position);
    } else if (token === '}' && depth) {
      const saved = restore.get(depth);
      if (saved)
        for (const [name, kind] of saved) {
          if (kind) aliases.set(name, kind);
          else aliases.delete(name);
        }
      restore.delete(depth);
      depth--;
    } else if (token === 'import' || token === 'const') {
      if (token === 'const' && aliases.has(next)) bind(next);
      if (
        token === 'import' ||
        next === '{' ||
        !next ||
        (tokens[i + 2] === '=' && (!tokens[i + 3] || ['await', 'require'].includes(tokens[i + 3])))
      )
        nodeImports(ahead(lines, row, i), bind);
    } else if (aliases.size) {
      if (['let', 'class'].includes(token) && aliases.has(next)) bind(next);
      if (
        token === '(' &&
        (tokens[i - 1] === 'function' ||
          tokens[i - 2] === 'function' ||
          ['=', '=>'].includes(tokens[i - 1]))
      ) {
        const args = parameters(ahead(lines, row, i));
        if (args) pending.set(position + args.body, args.names);
      }
    }
    return aliases.size ? importedCall(aliases, tokens, i, computed) : undefined;
  };
}

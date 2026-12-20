import { parser } from '@lezer/python';
import type { Node } from './python-bindings.js';

export function bareYield(node: Node, text: string) {
  if (
    node.from !== node.to ||
    node.parent?.name !== 'YieldStatement' ||
    node.prevSibling?.name !== 'yield'
  )
    return false;
  if (!/^[ \t]*(?:#|\r?\n|$)/.test(text.slice(node.from))) return false;
  for (let n = node.parent.parent; n; n = n.parent) {
    if (n.name === 'ClassDefinition') return false;
    if (n.name === 'FunctionDefinition') return true;
  }
  return false;
}

// Lezer 1.1.22 expects one name after "with ... as". Retry once for
// a flat tuple of identifiers only at a parser error in that exact position.
// Preserve every source offset and all the bindings for scope checks.
export function parseModule(text: string): {
  tree: ReturnType<typeof parser.parse>;
  aliases: Map<number, string[]>;
} {
  const tree = parser.parse(text);
  const aliases = new Map<number, string[]>();
  if (!text.includes('with')) return { tree, aliases };
  const parts: string[] = [];
  let start = 0;
  tree.iterate({
    enter(ref) {
      if (!ref.type.isError || ref.from < start || text[ref.from] !== '(') return;
      const node = ref.node;
      if (node.parent?.name !== 'WithStatement' || node.prevSibling?.name !== 'as') return;
      const match = /^\(([^()\r\n]+)\)[ \t]*(?=:)/.exec(text.slice(ref.from, ref.from + 2048));
      if (!match) return;
      const names = match[1].split(',').map((name) => name.trim());
      if (
        names.length < 2 ||
        names.some((name) => !/^[_\p{ID_Start}][\p{ID_Continue}]*$/u.test(name))
      )
        return;
      aliases.set(node.from, names);
      parts.push(text.slice(start, node.from), '_', ' '.repeat(match[0].length - 1));
      start = node.from + match[0].length;
    },
  });
  if (!aliases.size) return { tree, aliases };
  parts.push(text.slice(start));
  return { tree: parser.parse(parts.join('')), aliases };
}

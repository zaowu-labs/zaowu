import type { parser } from '@lezer/python';
import type { signature } from './python-signature.js';

export type Node = ReturnType<typeof parser.parse>['topNode'];
export interface Imported {
  module: string;
  member?: string;
  at?: number;
}
export type Binding = { sig: ReturnType<typeof signature> } | Imported | null;
export function children(node: Node): Node[] {
  const result: Node[] = [];
  for (let n = node.firstChild; n; n = n.nextSibling) if (n.name !== 'Comment') result.push(n);
  return result;
}

export function imports(tokens: string[], declare: (name: string, binding: Imported) => void) {
  const index = tokens.indexOf('import');
  const from = index > 0 ? tokens.slice(1, index).join('') : '';
  const names = tokens
    .slice(index + 1)
    .filter((t) => t !== '(' && t !== ')')
    .map((t) => (t === 'as' ? ' as ' : t))
    .join('');
  for (const item of names.split(',')) {
    if (!item) continue;
    const [name, alias] = item.split(' as ');
    if (from) declare(alias ?? name, { module: from, member: name });
    else {
      const root = alias ? name : name.split('.')[0];
      declare(alias ?? root, { module: root });
    }
  }
}

type Declare = (name: string) => void;
export function targets(
  node: Node,
  value: (n: Node) => string,
  declare: Declare,
  aliases: Map<number, string[]>
) {
  function assign(n: Node, depth = 0) {
    if (n.name === 'VariableName') {
      for (const name of aliases.get(n.from) ?? [value(n)]) declare(name.normalize('NFKC'));
    } else if (
      depth < 32 &&
      ['TupleExpression', 'ArrayExpression', 'ParenthesizedExpression'].includes(n.name)
    ) {
      for (const child of children(n)) assign(child, depth + 1);
    }
  }
  const tokens = children(node);
  if (node.name === 'TryStatement' || node.name === 'WithStatement') {
    for (const [i, n] of tokens.entries())
      if (n.name === 'as' && tokens[i + 1]) assign(tokens[i + 1]);
    return;
  }
  if (node.name === 'ArgList' || node.name.endsWith('ComprehensionExpression')) {
    let target = false;
    for (const n of tokens) {
      if (n.name === 'for') target = true;
      else if (n.name === 'in') target = false;
      else if (target) assign(n);
    }
    return;
  }
  const last = tokens.map((t) => t.name).lastIndexOf('AssignOp');
  for (const n of last < 0 ? tokens : tokens.slice(0, last)) {
    if (['UpdateOp', 'in', ':=', 'TypeDef'].includes(n.name)) break;
    assign(n);
  }
}

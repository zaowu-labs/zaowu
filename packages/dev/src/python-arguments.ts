import { children, type Node } from './python-bindings.js';
import type { CallShape, Parameter } from './python-signature.js';

// Only top-level commas split the list. Nested tuples, default expressions,
// annotations and strings remain opaque. Lezer leaves '/' in a token gap.
function* groups(text: string, list: Node) {
  let group: Node[] = [];
  let start = list.from + 1;
  for (const n of children(list)) {
    if (['(', '[', '{'].includes(n.name)) continue;
    if (n.name !== ',' && ![')', ']', '}'].includes(n.name)) {
      group.push(n);
      continue;
    }
    if (group.length) yield group;
    else if (
      list.name === 'ParamList' &&
      text
        .slice(start, n.from)
        .replace(/#[^\n]*/g, '')
        .trim() === '/'
    )
      yield [];
    start = n.to;
    group = [];
  }
  // A lambda parameter list has no closing parenthesis.
  if (group.length) yield group;
}
export function parameters(text: string, list: Node) {
  const params: Parameter[] = [];
  let keyword = false;
  for (const group of groups(text, list)) {
    if (!group.length) {
      for (const p of params) p.mode = 'positional';
      continue;
    }
    const prefix = group[0].name;
    const star = prefix === '*' || prefix === '**';
    if (star) keyword = true;
    const name = group.find((n) => n.name === 'VariableName');
    if (!name) continue;
    params.push({
      name: text.slice(name.from, name.to).normalize('NFKC'),
      required: !star && !group.some((n) => n.name === 'AssignOp'),
      mode: star ? (prefix === '*' ? 'args' : 'kwargs') : keyword ? 'keyword' : 'both',
    });
  }
  return params;
}
// Inspect only the container and token kinds. A call or expression inside a
// literal takes one slot regardless of how many arguments it has itself.
function unwrap(node: Node) {
  for (let i = 0; i < 32 && node.name === 'ParenthesizedExpression'; i++) {
    const parts = children(node);
    if (parts.length !== 3) return node;
    node = parts[1];
  }
  return node;
}

function addPositions(text: string, node: Node, args: CallShape, depth = 0): void {
  const container = unwrap(node);
  if (depth > 32 || !['ArrayExpression', 'TupleExpression'].includes(container.name)) {
    args.openPositional = true;
    return;
  }
  for (const part of groups(text, container)) {
    if (part.length === 1) args.positional++;
    else if (part.length === 2 && part[0].name === '*') {
      addPositions(text, part[1], args, depth + 1);
    } else args.openPositional = true;
  }
}

// All known keys survive a dictionary merge, even if another value wins.
// The returned flag indicates whether additional keys are possible.
function keywordNames(text: string, node: Node, names: Set<string>, depth = 0): boolean {
  const container = unwrap(node);
  if (depth > 32 || container.name !== 'DictionaryExpression') return true;
  let open = false;
  for (const part of groups(text, container)) {
    if (part.length === 2 && part[0].name === '**') {
      if (keywordNames(text, part[1], names, depth + 1)) open = true;
      continue;
    }
    if (part.length !== 3 || part[1].name !== ':') {
      open = true;
      continue;
    }
    const key = unwrap(part[0]);
    const literal =
      key.name === 'String' && /^[ru]?(['"])([^'"\\\n\r]*)\1$/iu.exec(text.slice(key.from, key.to));
    if (literal) names.add(literal[2]);
    else open = true;
  }
  return open;
}

export function argumentsOf(text: string, list: Node): CallShape | undefined {
  // Top-level commas here separate loop variables in one generator argument.
  if (list.getChild('for')) return { positional: 1, keywords: [] };
  const args: CallShape = { positional: 0, keywords: [] };
  let keywordSources = 0;
  for (const group of groups(text, list)) {
    const [first, second] = group;
    if (!first) return;
    if (first.name === '*' || first.name === '**') {
      if (group.length !== 2) return;
      if (first.name === '*') addPositions(text, second, args);
      else {
        const names = new Set<string>();
        const open = keywordNames(text, second, names);
        if (open) args.openKeywords = true;
        if (open || names.size) keywordSources++;
        for (const name of names) args.keywords.push(name);
      }
    } else if (second?.name === 'AssignOp') {
      keywordSources++;
      // Python normalizes identifiers, but ** keys are literal strings.
      args.keywords.push(text.slice(first.from, first.to).normalize('NFKC'));
    } else args.positional++;
  }
  if (args.openKeywords && keywordSources > 1) args.possibleDuplicate = true;
  return args;
}

import { argumentsOf } from './python-arguments.js';
import { parseModule, bareYield } from './python-grammar.js';
import { pythonScopes } from './python-scopes.js';
import type { CallShape } from './python-signature.js';
import type { Binding, Imported, Node } from './python-bindings.js';
export interface PythonCall {
  path: string[];
  line: number;
  column: number;
  args?: CallShape;
  shadowed?: boolean;
  local?: Imported;
}
export interface PythonFile {
  bindings: Map<string, Binding>;
  calls: PythonCall[];
  dynamic: boolean;
  mainGuard: boolean;
}

// Only a direct comparison in a top-level if statement signals a script.
// Searching the raw source would also match docstrings and comments.
function isMainGuard(node: Node, text: string) {
  let condition = node.firstChild?.nextSibling;
  if (condition?.name === 'ParenthesizedExpression') condition = condition.firstChild?.nextSibling;
  if (condition?.name !== 'BinaryExpression' || condition.to - condition.from > 256) return false;
  const conditionText = text.slice(condition.from, condition.to);
  return /^(?:__name__\s*==\s*(?:'__main__'|"__main__")|(?:'__main__'|"__main__")\s*==\s*__name__)$/.test(
    conditionText
  );
}

export function parsePython(text: string, budget: { nodes: number }): PythonFile | undefined {
  if (text.length > 512 * 1024 || budget.nodes <= 0) return;
  const calls: PythonCall[] = [];
  let line = 1,
    start = 0,
    next = text.indexOf('\n');
  const { tree, aliases } = parseModule(text);
  const scopes = pythonScopes(text, aliases);
  const limit = new Error('Unsupported syntax or complexity');
  let depth = 0;
  let mainGuard = false;
  try {
    tree.iterate({
      enter(ref) {
        if (++depth > 256 || --budget.nodes < 0 || (ref.type.isError && !bareYield(ref.node, text)))
          throw limit;
        const node = ref.node;
        scopes.enter(node, depth);
        if (depth === 2 && node.name === 'IfStatement' && isMainGuard(node, text)) mainGuard = true;
        if (node.name === 'CallExpression') {
          const head = node.firstChild,
            list = node.getChild('ArgList');
          if (
            !head ||
            !list ||
            !['VariableName', 'MemberExpression'].includes(head.name) ||
            head.to - head.from > 512
          )
            return;
          const path = text
            .slice(head.from, head.to)
            .normalize('NFKC')
            .split('.')
            .map((s) => s.trim());
          if (!path.every((s) => /^[\p{ID_Start}_][\p{ID_Continue}]*$/u.test(s))) return;
          while (next !== -1 && next < node.from) {
            line++;
            start = next + 1;
            next = text.indexOf('\n', start);
          }
          const call: PythonCall = {
            path,
            line,
            column: node.from - start + 1,
            args: argumentsOf(text, list),
          };
          calls.push(call);
          scopes.reference(call, node.from);
        }
      },
      leave() {
        scopes.leave(depth);
        depth--;
      },
    });
  } catch (error) {
    if (error === limit) return;
    throw error;
  }
  const result = scopes.finish();
  for (const call of calls) if (call.shadowed) call.args = undefined;
  return { ...result, calls, mainGuard: mainGuard && !result.bindings.has('__name__') };
}

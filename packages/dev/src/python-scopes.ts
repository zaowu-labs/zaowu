import {
  children,
  imports,
  targets,
  type Binding,
  type Imported,
  type Node,
} from './python-bindings.js';
import { parameters } from './python-arguments.js';
import { signature } from './python-signature.js';

interface Scope {
  depth: number;
  locals: Map<string, Binding>;
  outer?: Scope;
  classBody?: boolean;
  comprehension: boolean;
  directives?: Map<string, 'global' | 'nonlocal'>;
}

interface Reference {
  path: string[];
  local?: Imported;
  shadowed?: boolean;
}
function add(table: Map<string, Binding>, name: string, binding: Binding) {
  const prior = table.get(name);
  if (
    binding &&
    'module' in binding &&
    prior &&
    'module' in prior &&
    binding.module === prior.module &&
    binding.member === prior.member
  )
    return;
  table.set(name, prior === undefined ? binding : null);
}

// Defer lookup until declarations later in the same body are known.
// A local import can only explain calls after the import statement.
export function pythonScopes(text: string, aliases: Map<number, string[]>) {
  const bindings = new Map<string, Binding>();
  const stack: Scope[] = [];
  const pending: { call: Reference; scope: Scope; at: number }[] = [];
  const writes: { name: string; outer?: Scope }[] = [];
  let dynamic = false;
  const value = (node: Node) => text.slice(node.from, node.to).normalize('NFKC');
  function define(scope: Scope | undefined, name: string, binding: Binding) {
    const directive = scope?.directives?.get(name);
    if (directive) writes.push({ name, outer: directive === 'global' ? undefined : scope?.outer });
    add(scope?.locals ?? bindings, name, binding);
  }
  const declare = (name: string, binding: Binding = null) => define(stack.at(-1), name, binding);
  function enter(node: Node, depth: number) {
    const parent = node.parent;
    const lambda = parent?.name === 'LambdaExpression' && node.prevSibling?.name === ':';
    const body =
      node.name === 'Body' &&
      (parent?.name === 'FunctionDefinition' || parent?.name === 'ClassDefinition');
    const comprehension =
      node.name.endsWith('ComprehensionExpression') ||
      (node.name === 'ArgList' && node.getChild('for'));
    if (body || lambda || comprehension) {
      // Defaults and bases are evaluated outside the new body. Class locals
      // are not captured by the functions defined in the class.
      const outer = stack.at(-1);
      stack.push({
        depth,
        outer: outer?.classBody ? outer.outer : outer,
        locals: new Map(),
        classBody: parent?.name === 'ClassDefinition',
        comprehension: Boolean(comprehension),
      });
      const list = (body || lambda) && parent?.getChild('ParamList');
      if (list) for (const p of parameters(text, list)) declare(p.name);
    }
    if (comprehension) {
      targets(node, value, declare, aliases);
      return;
    }
    switch (node.name) {
      case 'FunctionDefinition':
      case 'ClassDefinition': {
        const name = node.getChild('VariableName');
        const list = node.getChild('ParamList');
        if (name)
          declare(
            value(name),
            list && parent?.name === 'Script' ? { sig: signature(parameters(text, list)) } : null
          );
        break;
      }
      case 'ImportStatement': {
        const block = parent?.name === 'StatementGroup' ? parent.parent : parent;
        const local = block?.name === 'Body' && block.parent?.name === 'FunctionDefinition';
        imports(children(node).map(value), (name, binding) => {
          if (name === '*') dynamic = true;
          else
            declare(
              name,
              block?.name === 'Script' ? binding : local ? { ...binding, at: node.to } : null
            );
        });
        break;
      }
      case 'ScopeStatement': {
        const scope = stack.at(-1);
        if (!scope) break;
        scope.directives ??= new Map();
        for (const n of children(node))
          if (n.name === 'VariableName') {
            const name = value(n);
            scope.locals.set(name, null);
            scope.directives.set(name, node.firstChild?.name === 'global' ? 'global' : 'nonlocal');
          }
        break;
      }
      case 'CapturePattern':
      case 'AsPattern':
        for (const n of children(node)) if (n.name === 'VariableName') declare(value(n));
        break;
      case 'NamedExpression': {
        // A walrus inside a comprehension writes to its containing scope.
        let owner = stack.at(-1);
        while (owner?.comprehension) owner = owner.outer;
        targets(node, value, (name) => define(owner, name, null), aliases);
        break;
      }
      case 'AssignStatement':
      case 'UpdateStatement':
      case 'ForStatement':
      case 'WithStatement':
      case 'TryStatement':
      case 'DeleteStatement':
        targets(node, value, declare, aliases);
        break;
    }
  }
  function finish() {
    // A nested function can rebind a captured import. Wait for the full
    // declaration set before finding the nearest owning scope.
    for (const write of writes) {
      let scope = write.outer;
      while (scope && !scope.locals.has(write.name)) scope = scope.outer;
      (scope?.locals ?? bindings).set(write.name, null);
    }
    for (const { call, scope, at } of pending) {
      for (let s: Scope | undefined = scope; s; s = s.outer) {
        const binding = s.locals.get(call.path[0]);
        if (binding === undefined) continue;
        if (binding && 'module' in binding) call.local = binding;
        if (!call.local || (call.local.at ?? 0) > at) call.shadowed = true;
        break;
      }
    }
    return { bindings, dynamic };
  }
  return {
    enter,
    finish,
    leave(depth: number) {
      if (stack.at(-1)?.depth === depth) stack.pop();
    },
    reference(call: Reference, at: number) {
      const scope = stack.at(-1);
      if (scope) pending.push({ call, scope, at });
    },
  };
}

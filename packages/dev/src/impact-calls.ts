import type ts from 'typescript';
import { source, target, category, type Module } from './script-imports.js';

type Binding = { module: Module; name?: string };

function unwrap(compiler: typeof ts, expr: ts.Expression) {
  while (
    compiler.isNonNullExpression(expr) ||
    compiler.isParenthesizedExpression(expr) ||
    compiler.isAsExpression(expr) ||
    compiler.isTypeAssertionExpression(expr)
  )
    expr = expr.expression;
  return expr;
}

function loaded(compiler: typeof ts, checker: ts.TypeChecker, expr: ts.Expression) {
  const init = unwrap(compiler, expr);
  const dynamic = compiler.isAwaitExpression(init);
  const call = dynamic ? unwrap(compiler, init.expression) : init;
  if (!compiler.isCallExpression(call) || call.arguments.length !== 1) return;
  if (dynamic) {
    if (call.expression.kind !== compiler.SyntaxKind.ImportKeyword) return;
  } else {
    if (!compiler.isIdentifier(call.expression) || call.expression.text !== 'require') return;
    if (
      checker
        .getSymbolAtLocation(call.expression)
        ?.declarations?.some((d) => d.getSourceFile() === call.getSourceFile())
    )
      return;
  }
  return source(call.arguments[0].getText());
}

function imported(
  compiler: typeof ts,
  checker: ts.TypeChecker,
  declaration: ts.Declaration
): Binding | undefined {
  let node = declaration;
  let name: string | undefined;
  if (compiler.isImportSpecifier(node)) {
    if (node.isTypeOnly) return;
    name = (node.propertyName ?? node.name).text;
    node = node.parent.parent;
  }
  if (compiler.isNamespaceImport(node)) node = node.parent;
  if (compiler.isImportClause(node)) {
    if (node.isTypeOnly || !compiler.isImportDeclaration(node.parent)) return;
    const module = source(node.parent.moduleSpecifier.getText());
    if (module) return { module, name: name === 'default' ? undefined : name };
    return;
  }
  if (compiler.isBindingElement(node)) {
    if (
      !compiler.isObjectBindingPattern(node.parent) ||
      !compiler.isVariableDeclaration(node.parent.parent) ||
      node.dotDotDotToken ||
      node.initializer
    )
      return;
    const key = node.propertyName ?? node.name;
    if (!compiler.isIdentifier(key)) return;
    name = key.text;
    node = node.parent.parent;
  }
  if (!compiler.isVariableDeclaration(node) || !(node.parent.flags & compiler.NodeFlags.Const))
    return;
  const init = node.initializer;
  if (!init) return;
  const module = loaded(compiler, checker, init);
  if (module) return { module, name };
}

// Resolve the identifier at the use site, not by spelling. A parameter or
// local variable with the same name as an import has a different symbol.
export function resolveCallSite(compiler: typeof ts, checker: ts.TypeChecker, src: ts.SourceFile) {
  const cache = new Map<ts.Symbol, Binding | null>();
  function lookup(id: ts.Expression) {
    if (!compiler.isIdentifier(id)) return;
    const symbol = checker.getSymbolAtLocation(id);
    if (!symbol) return;
    if (!cache.has(symbol)) {
      const d = symbol.declarations?.length === 1 ? symbol.declarations[0] : undefined;
      const binding = d && d.getSourceFile() === src ? imported(compiler, checker, d) : undefined;
      cache.set(symbol, binding ?? null);
    }
    return cache.get(symbol);
  }
  return (call: ts.CallExpression) => {
    const expr = unwrap(compiler, call.expression);
    if (compiler.isIdentifier(expr)) {
      const binding = lookup(expr);
      const kind = binding?.name
        ? target(binding.module, binding.name)
        : category(expr.text, false);
      if (kind) return { at: expr, kind };
      return;
    }
    if (!compiler.isPropertyAccessExpression(expr) && !compiler.isElementAccessExpression(expr))
      return;
    const label = compiler.isPropertyAccessExpression(expr) ? expr.name : expr.argumentExpression;
    if (compiler.isElementAccessExpression(expr) && !compiler.isStringLiteralLike(label)) return;
    if (!compiler.isIdentifier(label) && !compiler.isStringLiteralLike(label)) return;
    const base = unwrap(compiler, expr.expression);
    const promises = compiler.isPropertyAccessExpression(base) && base.name.text === 'promises';
    const receiver = promises ? unwrap(compiler, base.expression) : base;
    const binding = lookup(receiver);
    const module = binding?.module ?? loaded(compiler, checker, receiver);
    const namedPromises = module === 'fs' && binding?.name === 'promises';
    const fromNode = (!binding?.name || namedPromises) && (!promises || module === 'fs');
    const kind = (fromNode ? target(module, label.text) : undefined) ?? category(label.text, true);
    if (kind) return { at: label, kind };
  };
}

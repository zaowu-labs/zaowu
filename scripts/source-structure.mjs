import path from 'node:path';
import ts from 'typescript';

function isTypeOnly(node) {
  if (ts.isExportDeclaration(node))
    return (
      node.isTypeOnly ||
      !!(
        node.exportClause &&
        ts.isNamedExports(node.exportClause) &&
        node.exportClause.elements.length &&
        node.exportClause.elements.every((e) => e.isTypeOnly)
      )
    );
  const clause = node.importClause;
  const named = clause?.namedBindings;
  return (
    clause?.isTypeOnly ||
    !!(
      !clause?.name &&
      named &&
      ts.isNamedImports(named) &&
      named.elements.length &&
      named.elements.every((e) => e.isTypeOnly)
    )
  );
}

// Inspect every literal path for ownership. Only eager imports and exports
// participate in module initialization, including mixed type/value lists.
function modulePaths(source, check) {
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const specifier = node.moduleSpecifier;
      if (specifier && ts.isStringLiteralLike(specifier)) check(specifier.text, !isTypeOnly(node));
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      const literal = node.argument.literal;
      if (ts.isStringLiteralLike(literal)) check(literal.text, false);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      const literal = node.moduleReference.expression;
      if (ts.isStringLiteralLike(literal)) check(literal.text, !node.isTypeOnly);
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
    ) {
      const literal = node.arguments[0];
      if (literal && ts.isStringLiteralLike(literal)) check(literal.text, false);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

function resolveLocal(files, file, specifier) {
  const target = path.posix.join(path.posix.dirname(file), specifier);
  if (target.endsWith('.js')) return target.slice(0, -3) + '.ts';
  if (target.endsWith('.ts')) return target;
  // Match TypeScript's file-before-directory lookup for extensionless paths.
  if (!target.endsWith('/') && files.has(target + '.ts')) return target + '.ts';
  return path.posix.join(target, 'index.ts');
}

// Keys use package/src/path.ts, including on Windows. Only static runtime
// edges participate in initialization cycles. Lazy imports do not.
export function checkStructure(files) {
  const graph = new Map(),
    errors = [];
  for (const [file, content] of files) {
    const source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, false);
    const pkg = file.split('/')[0];
    const entry = file === pkg + '/src/index.ts' && pkg !== 'cli';
    const edges = [];
    graph.set(file, edges);
    const lines = content.trimEnd().split(/\r?\n/).length;
    if (lines > 1000)
      errors.push(file + ' exceeds 1,000 lines. Separate independent responsibilities.');
    if (
      entry &&
      source.statements.some(
        (node) =>
          !ts.isExportDeclaration(node) ||
          !node.moduleSpecifier ||
          !ts.isStringLiteralLike(node.moduleSpecifier) ||
          !node.moduleSpecifier.text.startsWith('./')
      )
    )
      errors.push(file + ' must re-export local modules. Move implementation into a named module.');
    modulePaths(source, (specifier, eager) => {
      const relative = specifier.replaceAll('\\', '/');
      const own = relative === '@zaowu-labs/' + pkg;
      if (!own && !/^\.{1,2}(?:\/|$)/.test(relative)) return;
      const target = own ? pkg + '/src/index.ts' : resolveLocal(files, file, relative);
      if (!target.startsWith(pkg + '/src/'))
        errors.push(file + ' reaches outside its package via ' + specifier);
      else if (target === pkg + '/src/index.ts')
        errors.push(
          file + ' imports its own public entry point. Import the owning module directly.'
        );
      else if (files.has(target) && eager) edges.push(target);
    });
  }
  const stack = [],
    done = new Set();
  function visit(file) {
    if (done.has(file)) return;
    const at = stack.indexOf(file);
    if (at !== -1) {
      errors.push('Runtime import cycle in ' + [...stack.slice(at), file].join(' → '));
      return;
    }
    stack.push(file);
    for (const next of graph.get(file)) visit(next);
    stack.pop();
    done.add(file);
  }
  for (const file of graph.keys()) visit(file);
  return errors;
}

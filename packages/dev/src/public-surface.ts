import type ts from 'typescript';
import type { program } from './impact-compiler.js';

export type Snapshot = ReturnType<typeof program>;
export interface ApiLocation {
  filePath: string;
  line: number;
  column: number;
}

function position(declaration: ts.Declaration): ApiLocation {
  const source = declaration.getSourceFile();
  const { line, character } = source.getLineAndCharacterOfPosition(declaration.getStart(source));
  return {
    filePath: source.fileName.slice('/project/'.length),
    line: line + 1,
    column: character + 1,
  };
}

// A partial namespace cannot prove a deletion. Walk only explicit re-exports,
// and never try to load third-party packages to resolve a missing edge.
function complete(compiler: typeof ts, snapshot: Snapshot, entry: string) {
  const pending = new Set([entry]);
  for (const file of pending) {
    const source = snapshot.source(file);
    if (!source || snapshot.syntax.has(file)) return false;
    for (const statement of source.statements) {
      if (compiler.isExportAssignment(statement) && statement.isExportEquals) return false;
      if (!compiler.isExportDeclaration(statement) || !statement.moduleSpecifier) continue;
      if (!compiler.isStringLiteral(statement.moduleSpecifier)) return false;
      if (statement.isTypeOnly && !statement.exportClause) return false;
      const target = snapshot.imports.get(file + '\0' + statement.moduleSpecifier.text);
      if (!target) return false;
      pending.add(target);
    }
  }
  return true;
}

function member(compiler: typeof ts, checker: ts.TypeChecker, symbol: ts.Symbol, runtime: boolean) {
  const target =
    symbol.flags & compiler.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  const declaration = target.valueDeclaration ?? target.declarations?.[0];
  if (!declaration || !declaration.getSourceFile().fileName.startsWith('/project/')) return;
  const location = position(declaration);
  const value = runtime && !!(target.flags & compiler.SymbolFlags.Value);
  const type = !!(target.flags & compiler.SymbolFlags.Type);
  const resolved = value ? checker.getTypeOfSymbolAtLocation(target, declaration) : undefined;
  const declared =
    compiler.isTypeAliasDeclaration(declaration) ||
    compiler.isInterfaceDeclaration(declaration) ||
    compiler.isClassDeclaration(declaration)
      ? declaration
      : undefined;
  return { location, value, type, resolved, declared };
}

export type Surface = Map<string, ReturnType<typeof member>>;
export interface SurfacePair {
  from: string;
  to: string;
  old: Surface;
  updated: Surface;
}

export function surfaceReader(compiler: typeof ts, snapshot: Snapshot) {
  const checker = snapshot.checker();
  const cache = new Map<string, Surface | null>();
  return (file: string) => {
    if (cache.has(file)) return cache.get(file);
    cache.set(file, null);
    const source = snapshot.source(file);
    const module = source && checker.getSymbolAtLocation(source);
    if (!source || !module || !complete(compiler, snapshot, file)) return;
    const exports = checker.getExportsOfModule(module);
    if (exports.length > 10000) return;
    const runtime = new Set(
      checker
        .getTypeOfSymbolAtLocation(module, source)
        .getProperties()
        .map((s) => s.name)
    );
    const members: Surface = new Map();
    for (const symbol of exports) {
      if (symbol.name.length > 256 || !/^[$_\p{ID_Start}][$\p{ID_Continue}]*$/u.test(symbol.name))
        return;
      members.set(symbol.name, member(compiler, checker, symbol, runtime.has(symbol.name)));
    }
    cache.set(file, members);
    return members;
  };
}

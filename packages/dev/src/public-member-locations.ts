import type ts from 'typescript';
import type { ApiLocation } from './public-surface.js';
import type { PublicMemberDeclaration } from './public-report.js';

function coordinate(name: ts.Identifier, prefix: string): ApiLocation | undefined {
  const source = name.getSourceFile();
  if (!source.fileName.startsWith(prefix) || name.pos < 0) return;
  const { line, character } = source.getLineAndCharacterOfPosition(name.getStart(source));
  return { filePath: source.fileName.slice(prefix.length), line: line + 1, column: character + 1 };
}

// Use the virtual file's own snapshot. Parameter and return checks run
// in opposite directions, and an absent field has only one declaration.
function locate(
  compiler: typeof ts,
  checker: ts.TypeChecker,
  path: string[],
  fields: readonly ts.Symbol[]
) {
  if (!fields.length) return;
  const result: PublicMemberDeclaration = { path };
  for (const field of fields) {
    if (field.declarations?.length !== 1) return;
    const decl = field.declarations[0];
    if (
      !(compiler.isPropertySignature(decl) || compiler.isPropertyDeclaration(decl)) ||
      !compiler.isIdentifier(decl.name)
    )
      return;
    const side = decl.getSourceFile().fileName.startsWith('/before/') ? 'before' : 'after';
    const prefix = '/' + side + '/';
    const location = coordinate(decl.name, prefix);
    if (!location || result[side]) return;
    result[side] = location;
    // A directly referenced alias is a useful navigation target even
    // when several exports and wrappers expose the same field.
    const type = decl.type;
    if (!type || !compiler.isTypeReferenceNode(type) || type.typeArguments?.length) continue;
    let symbol = checker.getSymbolAtLocation(type.typeName);
    if (symbol && symbol.flags & compiler.SymbolFlags.Alias)
      symbol = checker.getAliasedSymbol(symbol);
    if (symbol?.declarations?.length !== 1) continue;
    const alias = symbol.declarations[0];
    if (!compiler.isTypeAliasDeclaration(alias) || alias.typeParameters?.length) continue;
    const target = coordinate(alias.name, prefix);
    if (target) result[side === 'before' ? 'beforeType' : 'afterType'] = target;
  }
  return result;
}

// Paths omit discriminator values. If different tagged branches give
// the same path conflicting coordinates, keep the path alone.
export function fieldExamples(compiler: typeof ts, checker: ts.TypeChecker) {
  const paths: string[][] = [];
  const locations = new Map<string, PublicMemberDeclaration | undefined>();
  function record(path: string[], fields: readonly ts.Symbol[] = []) {
    const key = JSON.stringify(path);
    if (locations.has(key)) {
      const first = locations.get(key);
      if (
        first &&
        JSON.stringify(first) !== JSON.stringify(locate(compiler, checker, path, fields))
      )
        locations.set(key, undefined);
      return;
    }
    paths.push(path);
    locations.set(key, locate(compiler, checker, path, fields));
  }
  function declarations(limit: number) {
    return [...locations.values()]
      .slice(0, limit)
      .filter((entry): entry is PublicMemberDeclaration => entry !== undefined);
  }
  return { paths, record, declarations };
}

import type ts from 'typescript';
import type { SurfacePair } from './public-surface.js';

export interface Variants {
  old: readonly ts.TypeParameterDeclaration[];
  next: readonly ts.TypeParameterDeclaration[];
  copy: readonly ts.TypeParameterDeclaration[];
  at(count: number): ts.Type[] | undefined;
}

export function parameters(compiler: typeof ts, symbol: ts.Symbol) {
  const node = symbol.declarations?.[0];
  if (!node) return;
  if (
    !compiler.isInterfaceDeclaration(node) &&
    !compiler.isTypeAliasDeclaration(node) &&
    !compiler.isClassDeclaration(node)
  )
    return [];
  if (node.typeParameters && symbol.declarations?.length !== 1) return;
  return node.typeParameters ?? [];
}

export function range(params: readonly ts.TypeParameterDeclaration[]) {
  const first = params.findIndex((p) => p.default);
  return { min: first < 0 ? params.length : first, max: params.length };
}

// Apply both revisions and an unchanged control to exactly the same type
// arguments, in the scope of the old constraints. The only extra imports
// exist inside this closed compiler and resolve to the selected entry pair.
export function typeProbes(compiler: typeof ts, names: Map<string, string>, pairs: SurfacePair[]) {
  const prefix = '__zwTypeProbe_';
  const imports = new Map<string, string>();
  const probes = new Map<string, { path: string; first: number; min: number }>();
  let remaining = 512 * 1024;
  const key = (from: string, to: string, name: string) => [from, to, name].join('\0');
  const eligible = new Map<ts.SourceFile, boolean>();
  for (const { from, to, old, updated } of pairs) {
    for (const [name, member] of old) {
      const node = member?.declared;
      if (!node || !updated.get(name)?.type || member.value) continue;
      if (!node.typeParameters && !updated.get(name)?.declared?.typeParameters) continue;
      const params = node.typeParameters ?? [];
      const id = key(from, to, name);
      if (
        params.length > 12 ||
        (node.typeParameters && node.typeParameters.end - node.typeParameters.pos > 2048) ||
        probes.has(id)
      )
        continue;
      const source = node.getSourceFile();
      const path = '/before/' + member.location.filePath;
      const text = names.get(path);
      if (!text || !remaining || source !== node.parent) continue;
      if (!eligible.has(source)) eligible.set(source, !source.text.includes(prefix));
      if (!eligible.get(source)) continue;
      const { min, max } = range(params);
      const first = probes.size;
      const label = prefix + first;
      let extra = '';
      for (let n = min; n <= max; n++) {
        const supplied = params.slice(0, n);
        const bound = supplied.map(
          (p) =>
            p.name.getText(source) +
            (p.constraint ? ' extends ' + p.constraint.getText(source) : '')
        );
        const args = supplied.map((p) => p.name.getText(source));
        const list = n ? '<' + args.join(',') + '>' : '';
        const type = n ? '<' + bound.join(',') + '>' : '';
        const tuple = ['before', 'after', 'control'].map(
          (side) => 'import("' + label + side + '").' + name + list
        );
        extra += '\ntype ' + label + '_' + n + type + ' = [' + tuple.join(',') + '];';
      }
      if (extra.length > remaining) {
        remaining = 0;
        continue;
      }
      remaining -= extra.length;
      names.set(path, text + extra);
      for (const side of ['before', 'after', 'control'])
        imports.set(path + '\0' + label + side, '/' + side + '/' + (side === 'after' ? to : from));
      probes.set(id, { path, first, min });
    }
  }
  const cache = new Map<string, Map<string, ts.TupleTypeNode>>();
  function find(program: ts.Program, from: string, to: string, name: string, n: number) {
    const probe = probes.get(key(from, to, name));
    if (!probe || n < probe.min) return;
    let aliases = cache.get(probe.path);
    if (!aliases) {
      aliases = new Map();
      for (const node of program.getSourceFile(probe.path)?.statements ?? [])
        if (
          compiler.isTypeAliasDeclaration(node) &&
          node.name.text.startsWith(prefix) &&
          compiler.isTupleTypeNode(node.type)
        )
          aliases.set(node.name.text, node.type);
      cache.set(probe.path, aliases);
    }
    const tuple = aliases.get(prefix + probe.first + '_' + n);
    if (tuple?.elements.length !== 3) return;
    return tuple.elements.map((item) => program.getTypeChecker().getTypeFromTypeNode(item));
  }
  return { imports, find };
}

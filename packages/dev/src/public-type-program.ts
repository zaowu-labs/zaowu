import type { TypeEnvironment } from './platform-declarations.js';
import type ts from 'typescript';
import type { Snapshot, SurfacePair } from './public-surface.js';
import { typeProbes, parameters, type Variants } from './public-type-probes.js';
import { virtualProgram } from './virtual-compiler.js';

// Only load modules reachable from a public entry. Ambient declarations
// could merge across revisions, so keep those graphs out of the comparison.
function modules(
  compiler: typeof ts,
  snapshot: Snapshot,
  environment: TypeEnvironment,
  roots: string[]
) {
  const sources = new Map<string, string>();
  const unsafe = new Set<string>();
  const parents = new Map<string, Set<string>>();
  const pending = new Set(roots);
  for (const file of pending) {
    const src = snapshot.source(file);
    if (
      !src ||
      !compiler.isExternalModule(src) ||
      snapshot.incomplete.has(file) ||
      src.hasNoDefaultLib ||
      src.referencedFiles.length ||
      src.libReferenceDirectives.some(
        (r) =>
          r.fileName.toLowerCase() !== 'es2022' &&
          (r.fileName.toLowerCase() !== 'dom' || !environment.includes('dom'))
      ) ||
      src.typeReferenceDirectives.some(
        (r) => r.fileName !== 'node' || !environment.includes('node20')
      ) ||
      src.statements.some(
        (s) =>
          compiler.isModuleDeclaration(s) &&
          (compiler.isStringLiteral(s.name) || !!(s.flags & compiler.NodeFlags.GlobalAugmentation))
      )
    ) {
      unsafe.add(file);
      continue;
    }
    sources.set(file, src.text);
    for (const dep of snapshot.dependencies.get(file) ?? []) {
      if (!snapshot.source(dep)) continue;
      pending.add(dep);
      const upstream = parents.get(dep) ?? new Set<string>();
      upstream.add(file);
      parents.set(dep, upstream);
    }
  }
  for (const file of unsafe) {
    sources.delete(file);
    for (const parent of parents.get(file) ?? []) unsafe.add(parent);
  }
  return sources;
}

// Types from separate TS programs cannot be compared. Put isolated copies
// in one program and replay each snapshot's own resolution decisions.
export function typeProgram(
  compiler: typeof ts,
  prior: Snapshot,
  current: Snapshot,
  pairs: SurfacePair[],
  environment: TypeEnvironment
) {
  const names = new Map<string, string>();
  for (const [file, text] of modules(
    compiler,
    prior,
    environment,
    pairs.map((p) => p.from)
  )) {
    names.set('/before/' + file, text);
    names.set('/control/' + file, text);
  }
  for (const [file, text] of modules(
    compiler,
    current,
    environment,
    pairs.map((p) => p.to)
  )) {
    names.set('/after/' + file, text);
  }
  const probes = typeProbes(compiler, names, pairs);
  const program = virtualProgram(
    compiler,
    names,
    (specifier, from) => {
      const probe = probes.imports.get(from + '\0' + specifier);
      if (probe) return { resolvedFileName: probe };
      const prefix = from.slice(0, from.indexOf('/', 1) + 1);
      const file = from.slice(prefix.length);
      const snapshot = prefix === '/after/' ? current : prior;
      const target = snapshot.imports.get(file + '\0' + specifier);
      return target ? { resolvedFileName: prefix + target } : undefined;
    },
    environment
  );
  const checker = program.getTypeChecker();
  const cache = new Map<string, Map<string, ts.Symbol>>();
  type Side = 'before' | 'after' | 'control';
  function exported(side: Side, file: string, name: string) {
    const path = '/' + side + '/' + file;
    let symbols = cache.get(path);
    if (!symbols) {
      const src = program.getSourceFile(path);
      const module = src && checker.getSymbolAtLocation(src);
      symbols = new Map(module ? checker.getExportsOfModule(module).map((s) => [s.name, s]) : []);
      cache.set(path, symbols);
    }
    const symbol = symbols.get(name);
    if (!symbol) return;
    return symbol.flags & compiler.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  }
  function declared(from: string, to: string, name: string): Variants | undefined {
    const before = exported('before', from, name),
      after = exported('after', to, name),
      control = exported('control', from, name);
    if (!before || !after || !control) return;
    const old = parameters(compiler, before),
      next = parameters(compiler, after),
      copy = parameters(compiler, control);
    if (!old || !next || !copy) return;
    const at = (n: number) =>
      old.length || next.length
        ? probes.find(program, from, to, name, n)
        : [before, after, control].map((symbol) => checker.getDeclaredTypeOfSymbol(symbol));
    return { old, next, copy, at };
  }
  function lookup(side: Side, file: string, name: string) {
    const target = exported(side, file, name);
    if (!target) return;
    const declaration = target.valueDeclaration ?? target.declarations?.[0];
    if (declaration) return checker.getTypeOfSymbolAtLocation(target, declaration);
  }
  return { checker, lookup, declared };
}

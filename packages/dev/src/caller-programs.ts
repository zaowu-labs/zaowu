import type ts from 'typescript';
import { reachable } from './impact-graph.js';
import {
  entryLibraries,
  environmentFor,
  type LibraryGraph,
  type TypeEnvironment,
} from './platform-declarations.js';
import { virtualProgram } from './virtual-compiler.js';

const prefix = '/project/';

// Reuse the graph's exact module decisions. Only callers sharing a library
// profile and their reachable dependencies enter a platform program.
// Keep each revision independent for subtraction of pre-existing diagnostics.
export function callerPrograms(
  compiler: typeof ts,
  base: ts.Program,
  names: Map<string, string>,
  imports: Map<string, string>,
  graph: LibraryGraph
) {
  const cache = new Map<TypeEnvironment, ts.Program>();
  const libraries = entryLibraries(graph);
  const profiles = new Map<string, TypeEnvironment>();
  const groups = new Map<TypeEnvironment, string[]>();
  for (const path of names.keys()) {
    if (!path.startsWith(prefix)) continue;
    const file = path.slice(prefix.length);
    const environment = environmentFor(libraries(file));
    profiles.set(file, environment);
    const group = groups.get(environment) ?? [];
    group.push(file);
    groups.set(environment, group);
  }
  // A single DOM reference can change all ambient types in the base program.
  // Reuse it only when every source uses the default environment.
  if (groups.size === 1 && groups.has('es2022')) return () => base;
  return (file: string) => {
    const environment = profiles.get(file);
    if (!environment) return base;
    const cached = cache.get(environment);
    if (cached) return cached;
    const roots = groups.get(environment) ?? [];
    const files = new Map<string, string>();
    for (const name of reachable(graph.dependencies, roots)) {
      const source = names.get(prefix + name);
      if (source !== undefined) files.set(prefix + name, source);
    }
    const program = virtualProgram(
      compiler,
      files,
      (specifier, from) => {
        const target = imports.get(from.slice(prefix.length) + '\0' + specifier);
        if (target) return { resolvedFileName: prefix + target };
      },
      environment
    );
    cache.set(environment, program);
    return program;
  };
}

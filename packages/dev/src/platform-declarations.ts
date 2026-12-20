import { reachable, reverseDependencies } from './impact-graph.js';
import type ts from 'typescript';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';

export type TypeEnvironment = 'es2022' | 'node20' | 'dom' | 'node20+dom';
export interface Libraries {
  node: boolean;
  dom: boolean;
}

export function environmentFor({ node, dom }: Libraries): TypeEnvironment {
  return node ? (dom ? 'node20+dom' : 'node20') : dom ? 'dom' : 'es2022';
}

// An edit to the environment cannot make declarations appear retroactively
// in a different revision. Keep only the libraries present on both sides.
export function sharedEnvironment(before: Libraries, after: Libraries): TypeEnvironment {
  return environmentFor({ node: before.node && after.node, dom: before.dom && after.dom });
}

export interface LibraryGraph {
  dependencies: Map<string, Set<string>>;
  references: Map<string, ts.SourceFile>;
  libraries(file: string): Libraries;
}
// Propagate explicit reference directives only to entries that actually
// import them. Cycles and multiple re-export paths are visited once.
export function entryLibraries(snapshot: LibraryGraph) {
  if (!snapshot.references.size) return snapshot.libraries;
  const reverse = reverseDependencies(snapshot.dependencies);
  const node: string[] = [],
    dom: string[] = [];
  for (const [file, source] of snapshot.references) {
    if (source.typeReferenceDirectives.some((r) => r.fileName === 'node')) node.push(file);
    if (source.libReferenceDirectives.some((r) => r.fileName.toLowerCase() === 'dom'))
      dom.push(file);
  }
  const nodeUsers = reachable(reverse, node),
    domUsers = reachable(reverse, dom);
  return (file: string) => {
    const base = snapshot.libraries(file);
    return { node: base.node || nodeUsers.has(file), dom: base.dom || domUsers.has(file) };
  };
}

let cached: ReadonlyMap<string, string> | undefined;

// Resolve only the CLI's fixed declaration dependencies. Git paths, module
// specifiers and tsconfig strings never become filesystem paths here.
export function nodeDeclarations() {
  if (cached) return cached;
  const manifest = createRequire(import.meta.url).resolve('@types/node/package.json');
  const undici = createRequire(manifest).resolve('undici-types/package.json');
  const sources = new Map<string, string>();
  function collect(directory: string, virtual: string) {
    for (const item of readdirSync(directory, { withFileTypes: true })) {
      if (item.isFile() && /^[a-z0-9_.-]+\.d\.ts$/i.test(item.name)) {
        sources.set(virtual + item.name, readFileSync(join(directory, item.name), 'utf8'));
      }
    }
  }
  const base = dirname(manifest);
  for (const path of [
    '',
    'assert/',
    'compatibility/',
    'dns/',
    'fs/',
    'readline/',
    'stream/',
    'timers/',
    'web-globals/',
  ]) {
    collect(join(base, path), '/lib/node/' + path);
  }
  collect(dirname(undici), '/lib/undici/');
  cached = sources;
  return sources;
}

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const packages = fileURLToPath(new URL('../../', import.meta.url));
const scope = '@zaowu-labs/';
const shared = new Set(['core', 'config', 'ai']);
const allowed = (from: string, to: string) =>
  from === to || from === 'cli' || (from !== 'core' && shared.has(to));

function imports(file: string, text: string) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  const found = new Set<string>();
  const add = (item?: ts.Node) => {
    if (item && ts.isStringLiteralLike(item)) found.add(item.text);
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) add(node.moduleSpecifier);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
      add(node.argument.literal);
    if (ts.isExternalModuleReference(node)) add(node.expression);
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
    )
      add(node.arguments[0]);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const targetPackage = (file: string, specifier: string) => {
  if (specifier.startsWith(scope)) return specifier.slice(scope.length).split('/')[0];
  if (!specifier.startsWith('.')) return;
  const target = path.resolve(path.dirname(file), specifier);
  const relative = path.relative(packages, target).split(path.sep);
  if (relative[0] !== '..') return relative[0];
};

const assertAcyclic = (
  graph: Map<string, Set<string>>,
  node: string,
  ancestors: string[] = []
): void => {
  if (ancestors.includes(node))
    throw new Error('Circular dependency ' + [...ancestors, node].join(' -> '));
  for (const dep of graph.get(node) ?? []) assertAcyclic(graph, dep, [...ancestors, node]);
};

describe('package boundary guard', () => {
  it('detects dynamic, type and relative imports, including a new domain', () => {
    const file = path.join(packages, 'data', 'src', 'file.ts');
    const found = imports(
      file,
      [
        "import type { X } from '@zaowu-labs/core';",
        "export * from '../../doc/src/index.js';",
        "const domain=import('@zaowu-labs/new-domain/domain');",
        "type T=import('@zaowu-labs/auto').T;",
        "// import '@zaowu-labs/cli';",
      ].join('\n')
    );
    expect([...found].map((x) => targetPackage(file, x))).toEqual([
      'core',
      'doc',
      'new-domain',
      'auto',
    ]);
    expect(allowed('data', 'new-domain')).toBe(false);
    expect(allowed('data', 'doc')).toBe(false);
    expect(() =>
      assertAcyclic(
        new Map([
          ['ai', new Set(['config'])],
          ['config', new Set(['ai'])],
        ]),
        'ai'
      )
    ).toThrow('Circular');
  });
  it('aligns imports, manifests and project references for every workspace package', async () => {
    const graph = new Map<string, Set<string>>();
    const folders = (await readdir(packages, { withFileTypes: true }))
      .filter(
        (entry) =>
          entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules'
      )
      .map((e) => e.name);
    for (const name of folders) {
      const folder = path.join(packages, name);
      const manifest = JSON.parse(await readFile(path.join(folder, 'package.json'), 'utf8'));
      expect(manifest.name).toBe(scope + name);
      const deps = (field: string) =>
        Object.keys(manifest[field] ?? {})
          .filter((k) => k.startsWith(scope))
          .map((k) => k.slice(scope.length));
      const declared = new Set([
        ...deps('dependencies'),
        ...deps('peerDependencies'),
        ...deps('optionalDependencies'),
      ]);
      const all = new Set([...declared, ...deps('devDependencies')]);
      for (const dep of all) {
        expect(folders, name).toContain(dep);
        expect(allowed(name, dep), name + ' -> ' + dep).toBe(true);
      }
      const runtime = new Set<string>();
      const src = path.join(folder, 'src');
      for (const rel of await readdir(src, { recursive: true })) {
        if (!/\.[cm]?tsx?$/.test(rel)) continue;
        const file = path.join(src, rel);
        for (const specifier of imports(file, await readFile(file, 'utf8'))) {
          const target = targetPackage(file, specifier);
          if (!target || target === name) continue;
          expect(specifier, file).toMatch(/^@zaowu-labs\//);
          expect(all.has(target), file + ' -> ' + specifier).toBe(true);
          if (!rel.endsWith('.test.ts')) runtime.add(target);
        }
      }
      const config = JSON.parse(await readFile(path.join(folder, 'tsconfig.json'), 'utf8'));
      const refs = new Set(
        (config.references ?? []).map((ref: { path: string }) => path.basename(ref.path))
      );
      expect(runtime, name + ' imports').toEqual(declared);
      expect(refs, name + ' project references').toEqual(declared);
      graph.set(name, declared);
    }
    for (const name of folders) assertAcyclic(graph, name);
  });
});

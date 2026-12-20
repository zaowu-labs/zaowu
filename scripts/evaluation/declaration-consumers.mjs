// Independent consumer build for two built ZaoWu checkouts. Read emitted
// declarations with the installed dependency types. Never import package JS.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import process from 'node:process';

const args = process.argv.slice(2);
const all = args.at(-1) === '--all';
if (all) args.pop();
assert(
  args.length === 1 || args.length === 2,
  'Usage: node scripts/evaluation/declaration-consumers.mjs <previous checkout> [current checkout] [--all]'
);
const slash = (file) => file.replaceAll('\\', '/');
function inventory(directory) {
  const root = slash(realpathSync(path.join(directory, 'packages'))) + '/';
  const entries = new Map();
  for (const dir of readdirSync(root, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const pkg = root + dir.name + '/';
    const {
      name,
      types,
      private: internal,
    } = JSON.parse(readFileSync(pkg + 'package.json', 'utf8'));
    if (internal) continue;
    assert.equal(types, './dist/index.d.ts', 'Expected ZaoWu root declarations');
    assert(name && !entries.has(name), 'Missing or duplicate package name');
    entries.set(name, slash(realpathSync(pkg + 'dist/index.d.ts')));
  }
  assert(entries.size, 'Build both checkouts before comparing them.');
  return { root, entries };
}
const previous = inventory(args[0]);
const current = inventory(args[1] ?? '.');
/** @type {import('typescript').CompilerOptions} */
const options = {
  strict: true,
  noEmit: true,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  target: ts.ScriptTarget.ES2022,
  lib: ['lib.es2022.d.ts'],
  types: ['node'],
};
const host = ts.createCompilerHost(options);
// Both snapshots can have the same package version. Resolve workspace
// imports to distinct absolute files so TS cannot unify the package IDs.
host.resolveModuleNames = (names, from) =>
  names.map((specifier) => {
    const side = slash(from).startsWith(previous.root) ? previous : current;
    const entry = side.entries.get(specifier);
    return entry
      ? { resolvedFileName: entry, extension: ts.Extension.Dts }
      : ts.resolveModuleName(specifier, from, options, host).resolvedModule;
  });
const old = ts.createProgram([...previous.entries.values()], options, host);
const checker = old.getTypeChecker();
const lines = [],
  sites = new Map();
for (const [entry, file] of previous.entries) {
  const next = current.entries.get(entry);
  assert(next, 'Missing package ' + entry);
  const src = old.getSourceFile(file);
  assert(src);
  const mod = checker.getSymbolAtLocation(src);
  assert(mod, 'Missing module ' + entry);
  const id = lines.length;
  const ref = (filename) => JSON.stringify(filename.replace(/\.d\.ts$/, '.js'));
  lines.push(`import * as p${id} from ${ref(file)};`, `import * as n${id} from ${ref(next)};`);
  const values = checker.getTypeOfSymbolAtLocation(mod, src).getProperties();
  for (const symbol of values) {
    const type = checker.getTypeOfSymbolAtLocation(symbol, src);
    const callable = !!(type.getCallSignatures().length || type.getConstructSignatures().length);
    if (!all && !callable) continue;
    const key = JSON.stringify(symbol.name);
    sites.set(lines.length, {
      entry,
      exportName: symbol.name,
      ...(all ? { kind: callable ? 'callable' : 'value-type' } : {}),
    });
    lines.push(`const use${lines.length}: (typeof p${id})[${key}] = n${id}[${key}];`);
  }
  if (!all) continue;
  const runtime = new Set(values.map((s) => s.name));
  for (const { name } of checker.getExportsOfModule(mod)) {
    if (runtime.has(name)) continue;
    // These real ZaoWu package declarations have concrete type names.
    // If a package introduces required type arguments or other syntax,
    // fail on the unexpected diagnostic instead of silently losing coverage.
    assert(/^[$_a-zA-Z][$\w]*$/.test(name));
    for (const [from, to, kind] of [
      ['p', 'n', 'type-input'],
      ['n', 'p', 'type-output'],
    ]) {
      sites.set(lines.length, { entry, exportName: name, kind });
      lines.push(`const use${lines.length}: ${to}${id}.${name} = {} as ${from}${id}.${name};`);
    }
  }
}
assert(sites.size, 'No exported declarations were found.');
const client = slash(path.resolve('declaration-consumer.ts'));
const source = ts.createSourceFile(
  client,
  lines.join('\n'),
  options.target ?? ts.ScriptTarget.ES2022,
  true
);
const original = host.getSourceFile;
host.getSourceFile = (name, version, error, fresh) =>
  name === client ? source : original(name, version, error, fresh);
const result = ts.createProgram([client], options, host);
const incompatible = [];
for (const diagnostic of ts.getPreEmitDiagnostics(result)) {
  const { file, start, code } = diagnostic;
  const site =
    file === source &&
    start !== undefined &&
    sites.get(source.getLineAndCharacterOfPosition(start).line);
  assert(
    site && [2322, 2419, 2339, 2739, 2740, 2741].includes(code),
    `Unexpected TS${code} in ${file?.fileName}`
  );
  incompatible.push({ ...site, code });
}
process.stdout.write(JSON.stringify({ assignments: sites.size, incompatible }) + '\n');

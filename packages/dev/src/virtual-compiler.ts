import { nodeDeclarations, type TypeEnvironment } from './platform-declarations.js';
import { dirname, join } from 'node:path';
import type ts from 'typescript';

type Resolve = (
  specifier: string,
  from: string,
  lookup: (name: string) => ts.ResolvedModuleFull | undefined
) => ts.ResolvedModule | undefined;

// Both caller analysis and cross-revision comparisons use this closed host.
// No project plugins or project-installed packages are loaded.
export function virtualProgram(
  compiler: typeof ts,
  names: Map<string, string>,
  resolve: Resolve,
  environment: TypeEnvironment = 'es2022'
) {
  const options: ts.CompilerOptions = {
    noEmit: true,
    strict: true,
    allowJs: true,
    checkJs: true,
    skipLibCheck: true,
    types: [],
    jsx: compiler.JsxEmit.Preserve,
    target: compiler.ScriptTarget.ES2022,
    module: compiler.ModuleKind.ESNext,
    moduleResolution: compiler.ModuleResolutionKind.Bundler,
  };
  if (environment === 'es2022')
    names.set('/lib/environment.d.ts', 'interface ImportMeta { readonly url: string }');
  const roots = [...names.keys()];
  if (environment === 'node20' || environment === 'node20+dom') {
    for (const [file, text] of nodeDeclarations()) names.set(file, text);
    roots.push('/lib/node/index.d.ts');
  }
  // lib.dom has a no-default-lib directive. Load ES2022 explicitly so
  // adding browser APIs cannot erase Array, Promise or Object.
  if (environment === 'dom' || environment === 'node20+dom')
    roots.push('/lib/lib.es2022.d.ts', '/lib/lib.dom.d.ts');
  // Only read standard declarations bundled with the CLI's own compiler.
  const library = dirname(compiler.getDefaultLibFilePath(options));
  const readSource = (file: string) =>
    names.get(file) ??
    (/^\/lib\/lib\.[a-z0-9.]+\.d\.ts$/.test(file)
      ? compiler.sys.readFile(join(library, file.slice(5)))
      : undefined);
  const host: ts.CompilerHost = {
    fileExists: (f) => names.has(f),
    readFile: readSource,
    getCurrentDirectory: () => '/project',
    getDefaultLibFileName: () => '/lib/lib.es2022.d.ts',
    getDefaultLibLocation: () => '/lib',
    useCaseSensitiveFileNames: () => true,
    getCanonicalFileName: (f) => f,
    getNewLine: () => '\n',
    writeFile: () => {},
    getSourceFile: (f, version) => {
      const text = readSource(f);
      return text === undefined ? undefined : compiler.createSourceFile(f, text, version, true);
    },
    resolveTypeReferenceDirectives: (references) =>
      references.map((reference) => {
        const name = typeof reference === 'string' ? reference : reference.fileName;
        if (name === 'node' && names.has('/lib/node/index.d.ts'))
          return { primary: true, resolvedFileName: '/lib/node/index.d.ts' };
        return undefined;
      }),
    resolveModuleNames: (modules, from) =>
      modules.map((specifier) => {
        const lookup = (name: string) =>
          compiler.resolveModuleName(name, from, options, host).resolvedModule;
        if (from.startsWith('/lib/')) {
          if (specifier === 'undici-types') return lookup('/lib/undici/index');
          if (specifier.startsWith('.')) return lookup(specifier);
          return;
        }
        return resolve(specifier, from, lookup);
      }),
  };
  return compiler.createProgram(roots, options, host);
}

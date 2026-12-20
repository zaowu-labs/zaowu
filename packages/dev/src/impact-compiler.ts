import { kindOf, diagnosticPositions } from './impact-diagnostics.js';
import { callerPrograms } from './caller-programs.js';
import { virtualProgram } from './virtual-compiler.js';
import type ts from 'typescript';
import type { ImpactIssue } from './impact.js';
import { isManifest, localPackages } from './impact-packages.js';
import { isConfig, projectLayout } from './impact-layout.js';

type Compiler = typeof ts;
type Check = ImpactIssue & { key: string };
const virtual = (file: string) => '/project/' + file;

// Resolution only sees the selected snapshot. No plugins,
// installed packages or generated JS are loaded or executed.
export function program(compiler: Compiler, files: Map<string, string>, changed: Set<string>) {
  const local = localPackages(files);
  const layout = projectLayout(compiler, files);
  const aliases = new Set<string>(),
    missingAliases = new Set<string>(),
    mappedOutputs = new Set<string>();
  const names = new Map<string, string>();
  for (const [file, text] of files)
    if (!isManifest(file) && !isConfig(file)) names.set(virtual(file), text);
  const workspace = new Set<string>(),
    missingWorkspace = new Set<string>();
  const dependencies = new Map<string, Set<string>>();
  const unresolved = new Set<string>();
  const incomplete = new Set<string>();
  const imports = new Map<string, string>();
  const checked = virtualProgram(compiler, names, (specifier, from, resolve) => {
    const relative = specifier.startsWith('./') || specifier.startsWith('../');
    const file = from.slice('/project/'.length),
      key = file + '\0' + specifier;
    let resolved = relative ? resolve(specifier) : undefined;
    const deps = dependencies.get(file) ?? new Set<string>();
    dependencies.set(file, deps);
    if (!resolved) {
      const mapping = relative ? layout.output(file, specifier) : layout.alias(file, specifier);
      if (mapping) {
        for (const target of mapping.targets) {
          resolved = resolve(virtual(target));
          if (resolved) break;
        }
        if (resolved || mapping.explicit) deps.add(mapping.config);
        if (resolved) (relative ? mappedOutputs : aliases).add(key);
      }
      if (!relative && !resolved) {
        const entry = local.resolve(specifier);
        if (entry) {
          deps.add(entry.manifest);
          resolved = entry.target ? resolve(virtual(entry.target)) : undefined;
          (resolved ? workspace : missingWorkspace).add(key);
        } else if (mapping?.explicit) missingAliases.add(key);
        else return undefined;
      }
    }
    if (resolved) {
      const target = resolved.resolvedFileName.slice('/project/'.length);
      imports.set(file + '\0' + specifier, target);
      deps.add(target);
    } else {
      if (relative) unresolved.add(file + '\0' + specifier);
      incomplete.add(file);
    }
    // A workspace specifier has no literal .ts suffix, even if its
    // resolved virtual source does. Preserve the original import syntax.
    return resolved && (!relative || mappedOutputs.has(key))
      ? { ...resolved, resolvedUsingTsExtension: false }
      : resolved;
  });
  // TypeScript may recover a partial tree from broken syntax. Callers
  // of that tree must not be reported as fully checked.
  const references = new Map<string, ts.SourceFile>();
  const syntax = new Map<string, readonly ts.Diagnostic[]>();
  for (const file of files.keys()) {
    const source = checked.getSourceFile(virtual(file));
    if (!source) continue;
    if (source.typeReferenceDirectives.length || source.libReferenceDirectives.length)
      references.set(file, source);
    const errors = checked.getSyntacticDiagnostics(source);
    if (errors.length) {
      syntax.set(file, errors);
      incomplete.add(file);
    }
  }
  const libraries = (file: string) => layout.libraries(file, local.nodeManifests);
  const callers = callerPrograms(compiler, checked, names, imports, {
    libraries,
    dependencies,
    references,
  });
  const diagnostics = (file: string, priorImports?: Map<string, string>) => {
    const program = callers(file);
    const source = program.getSourceFile(virtual(file));
    const result: Check[] = [];
    if (!source) return result;
    const position = diagnosticPositions(compiler, source, changed.has(file));
    const broken = syntax.get(file);
    for (const diagnostic of broken ?? program.getSemanticDiagnostics(source)) {
      const kind = broken ? 'syntax' : kindOf(diagnostic.code);
      if (!kind || diagnostic.start === undefined) continue;
      // Separate scripts can introduce ambient names that would never
      // share a runtime. Do not turn cross-file globals into local errors.
      if (
        kind === 'declaration' &&
        !compiler.isExternalModule(source) &&
        diagnostic.relatedInformation?.some((i) => i.file && i.file !== source)
      )
        continue;
      if (diagnostic.code === 2307) {
        const specifier = source.text.slice(
          diagnostic.start + 1,
          diagnostic.start + (diagnostic.length ?? 0) - 1
        );
        const key = file + '\0' + specifier;
        // Include a newly mistyped local specifier. Compare missing imports
        // in both snapshots, while excluding untracked third-party types.
        if (
          !priorImports?.has(key) &&
          !unresolved.has(key) &&
          !missingAliases.has(key) &&
          !missingWorkspace.has(key)
        )
          continue;
      }
      const { key, line, column } = position(diagnostic, diagnostic.start, kind);
      result.push({
        key,
        filePath: file,
        line,
        column,
        code: diagnostic.code,
        kind,
        sources: [],
      });
    }
    return result;
  };
  return {
    project: {
      configs: layout.configs,
      ignoredConfigs: layout.ignored,
      aliasImports: aliases.size,
      unresolvedAliases: missingAliases.size,
      mappedOutputs: mappedOutputs.size,
    },
    packages: local,
    references,
    libraries,
    source: (file: string) => checked.getSourceFile(virtual(file)),
    checker: () => checked.getTypeChecker(),
    dependencies,
    syntax,
    diagnostics,
    unresolved,
    imports,
    incomplete,
    workspace,
    missingWorkspace,
  };
}

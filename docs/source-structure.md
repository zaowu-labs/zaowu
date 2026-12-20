# Source structure

ZaoWu keeps public package entry points stable while moving cohesive responsibilities into focused modules.

## Module boundaries

- The library index.ts files only re-export their public API. Internal files import the owning module directly. The CLI index starts the process and delegates dispatch to run.ts.
- `contracts.ts` owns public request, response, provider, workflow, and result types.
- `domain.ts` owns command metadata and capability declarations.
- Policy and execution logic belong in named modules such as `shell-safety.ts` or `sync.ts`.
- CLI root dispatch, help rendering, option validation, diagnostics, initialization, and system command execution remain separate concerns.

Do not split files by arbitrary line ranges. Extract a module only when it has a clear responsibility, a small dependency surface, and tests that can preserve existing behavior.

## Size guard

Production TypeScript files under `packages/*/src` must not exceed 1,000 lines. Tests and declaration files are excluded. The limit is a backstop rather than a design target: new modules should normally be much smaller.

The structure check parses TypeScript under each package's src directory. It checks literal module paths in imports, re-exports, inline type queries, dynamic imports and `require` calls. A lazy module still belongs to its package. Import the owning module directly instead of routing through the package's own index or package name.

Runtime cycle checks include static imports, re-exports and external import assignments. They resolve relative `.js` paths to TypeScript sources and try extensionless files before directory indexes. Type-only references and function calls stay out of the initialization graph. Computed paths, custom aliases and calls through renamed loaders are outside this check. The independent package boundary test enforces allowed dependencies.

Run `pnpm verify:structure` locally. The full `pnpm verify` pipeline runs the same check.

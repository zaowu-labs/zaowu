# Platform declarations for public API checks

## What reproduced

The [previous review](2026-12-16-public-types.md) left 19 callable checks incomplete. The affected signatures included `NodeJS.ProcessEnv`, `Buffer`, `AbortSignal` and `Readable`. In a separate package with four exported functions, the strict client compiler rejected three replacements. The earlier review classified all four as gaps. An exported alias of `process.cwd` presented another failure mode. Changing it to a function requiring an argument produced a clean report because the original function had no resolved type.

`zw dev review --public-api` now resolves the relevant standard declarations before comparing call counts or callable types. A direct consumer can still use the old `Buffer` input after a function accepts any `Uint8Array`. In the result position, widening `Buffer` to `Uint8Array` can break that consumer.

## Selection and isolation

Each public entry uses the standard libraries shared by its two revisions. ES2022 is always available. The four possible environments are `es2022`, `node20`, `dom` and `node20+dom`. A direct `types: []` suppresses automatic Node selection from ancestor package dependencies. Standard references propagate through local import edges. The [experience spec](../experience/ZW_PUBLIC_API.md) describes the complete rules.

The compiler reads the CLI's pinned `@types/node@20.19.41` declarations, the corresponding `undici-types` files and TypeScript's standard libraries. It loads the Node declarations on demand. The workspace already used these packages during development. The dev package now declares its runtime requirement so that an installed CLI has the same definitions. The check uses no project dependency paths or package scripts.

The declaration tests compile the libraries themselves with library checking enabled. This caught a missing ES2022 base in the browser profile, a duplicate `ImportMeta.url` declaration and unresolved transitive Node references. The file access test supplies a fake project type package, type root, inherited configuration and plugin and watches for unexpected reads by the CLI.

## Evidence

| Check                                                                                 | Result                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [End-to-end workflows](../../scripts/evaluation/public-api.mjs)                       | Earlier build passed 45 of 48 checks. The new build passed all 48, including the Node regression, compatible repair and browser result change.                                                                                                                                                                |
| [Independent TypeScript clients](../../scripts/evaluation/public_types_check.py)      | 453 assignments matched the compiler. There were 316 incompatible and 137 compatible assignments. The 294 new comparisons span Node, browser and combined environments. Restoration passed in every group.                                                                                                    |
| [Repository package declarations](../../scripts/evaluation/declaration-consumers.mjs) | The working tree and the independent client both identified the same 11 incompatible replacements among 93 original callables. Complete source checks rose from 74 to 93. Same-build controls passed 93 previous and 123 current assignments.                                                                 |
| [Package history](../../scripts/evaluation/public_history.py)                         | 34 local comparisons against `27fd7807448f` covered 374 entry paths, including 99 removals across 11 distinct paths. Incomplete callable comparisons fell from 390 to zero across the overlapping snapshots. The history oracle verifies path changes. It does not grade the type of every historical export. |

The earlier migration notes for the 11 incompatible signatures still apply. No existing fingerprint checks, error codes, workflow receipt states or data formats were reverted to make strict review pass.

## Repeat locally

```sh
corepack pnpm build
node scripts/evaluate-workflows.mjs
python3 -B -S scripts/evaluation/public_types_check.py
python3 -B -S scripts/evaluation/public_history.py
node packages/cli/dist/index.js dev review --worktree --include-untracked --public-api --strict --json
```

For declaration replay, run `node scripts/evaluation/declaration-consumers.mjs /path/to/previous/zaowu` from the newer built checkout. Look for the same entry and export name in the source and declaration reports.

This is an offline approximation of the consumer's configuration. It omits custom packages, inherited configurations and version-specific runtime behavior. The ordinary `--impact` caller model still uses its original library set. Local generated examples and repository history do not establish a market ranking or results on private workloads.

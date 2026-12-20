# Public package compatibility checks

## Reproduction

A package exposes `score(x, unit = "ms")` and `label` through its index. The new package exports only `score(x, unit)`. Both versions compile locally. Removing the default breaks a one-argument consumer. Removing the name breaks a named import.

Before adding the option, the local worktree review returned zero warnings and zero caller diagnostics. With `--public-api --strict` the same change reported two public API breaks and exited 1. The new output includes the import path and source locations. An unresolved re-export is reported as a gap to investigate.

```sh
corepack pnpm build
node scripts/evaluate-workflows.mjs --json
python3 -B -S scripts/evaluation/public_api_check.py --stress
python3 -B -S scripts/evaluation/public_history.py
node packages/cli/dist/index.js dev review --base HEAD~1 --public-api --json
```

The first evaluation uses temporary Git fixtures. The Python check needs the standard library and the local compiler from the build. The last two commands inspect the local branch and need at least one parent commit. The history check uses this repository’s package layout.

## Evidence

| Check                                                               | Observation                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CLI tasks](../../scripts/evaluation/public-api.mjs)                | The earlier build passed 40 of 43 total checks. Its three failures were the new cases using the unsupported option. The updated build passed 43 of 43, covering a break, a compatible edit and a coverage gap.                                |
| [Downstream compiler](../../scripts/evaluation/public_api_check.py) | Two independent consumer builds with 486 call sites each covered 81 signature transitions. The smallest lost argument count agreed for 49 breaks. The other 32 transitions had no lost count. Restoring the old surface passed strict checks. |
| Bounds                                                              | 513 entries stopped at 512. A 201-entry fixture with 100 exports each stopped at 20,000 comparisons. The report included 50 issues and counted all 19,950 others. A namespace with 10,001 exports was marked incomplete.                      |
| Git scope                                                           | Divergent committed, staged and working copies produced different expected results. New untracked re-export targets were read only with explicit local inclusion.                                                                             |
| JavaScript                                                          | In a separate consumer check, TypeScript accepted an omitted untyped JavaScript argument and rejected an omitted required JSDoc argument. The analyzer now distinguishes both cases.                                                          |

## Repository replay

The [history check](../../scripts/evaluation/public_history.py) read committed manifests independently for 34 first-parent ancestors of `27fd7807448f`. Across 374 baseline entry paths, it confirmed 99 removed-path observations, all representing the same 11 distinct former `@zaowu/*` package names in nine older revisions. The remaining 275 entry paths were retained. The script verifies the previous entry sources and manifest paths, the retained sources at the committed head and the exact set of removed paths. It does not label every historical signature change.

The current working-tree review with explicit inclusion of new sources compared 194 public names across 11 prior package entries. It found no lost names or accepted argument counts and no public coverage gaps. Independent warning rules still failed strict review on the large working tree. The public checks leave that decision intact.

## Limits

The [experience spec](../experience/ZW_PUBLIC_API.md) defines the supported surface. The generated client uses arguments of type `never` to isolate count compatibility from argument types. The compiler is run independently of the CLI and uses the project's installed TypeScript version. This cannot establish compatibility for arbitrary consumer types, dynamic exports, runtime behavior or every conditional target. No private business data or published package is needed.

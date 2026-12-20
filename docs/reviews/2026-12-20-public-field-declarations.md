# From a failing consumer to the declaration to edit

## A change can affect two kinds of consumer

A generated package returned `Promise<{ rows: { id: number, note?: string }[] }>`. The next revision made `id` a string and removed `note`. The first run of `zw dev review --worktree --public-api --strict` found the return type change alone. Compiling an existing reader separately showed that `(await load()).rows[0].note` also fails. The [workflow](../../scripts/evaluation/public-shapes.mjs) now expects both failures and checks the repaired package.

A second fixture changed a structured return type to `unknown`. Removing nulls first caused the compiler to represent it as `{}`, which led to an extra missing-property report for `label`. Review now keeps the assignment failure and stops field inspection at `unknown`.

Use `memberDeclarations` on a finding to navigate to the field and its directly named type alias. The CLI counts affected exports by entry path and name in the findings shown. A shared field can be read twice in one finding. It counts once in the summary. A missing property points only to the snapshot where it existed. When several tagged branches give a path conflicting coordinates, inspect those branches from the export declaration.

The [independent compiler check](../../scripts/evaluation/public_shapes_check.py) agreed with the CLI on 212 uses of 140 exports, including 151 intentionally broken uses and 61 valid ones. It also checked 126 reads across six revisions of a paged result and 27 reads of tagged records. For removed properties it checked the spelling at the reported position in the old source.

## Upgrade from 1.4.0

The [declaration consumer](../../scripts/evaluation/declaration-consumers.mjs) compiled 281 assignments from revision `27fd780`. The initial development snapshot broke 28 assignments on 22 names. The verifier now accepts the older client's saved plan and error constructor. The new build breaks 27 assignments across 21 names. The worktree review reports the same assignments, with no unchecked public entries. Strict review exits 1. All 446 assignments from the development snapshot at the start of this change still compile.

| Affected uses | What a caller should check                                                                                                                                                                                          |
| ------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|            18 | Update operation plan types across core, workflows and repository sync. Obtain a fresh preview from the original input. A v1 plan can be passed to the verifier, but confirmation raises `OPERATION_PLAN_MISMATCH`. |
|             7 | Update error guards and exhaustive error code mappings to handle `OUTPUT_WRITE_FAILED`. Check for an existing output before retrying.                                                                               |
|             2 | Allow `DataTable.format` and the output of `loadDataTable` to report `jsonl` for JSON Lines input.                                                                                                                  |

The terminal locates 16 of the plan findings across 11 exports at [the same field](../../packages/core/src/capabilities.ts#L47) and links it to [the algorithm type](../../packages/core/src/capabilities.ts#L33). The other two uses refer to the type itself. The checks count assignments and property reads. They cannot measure the number of affected projects.

## Distinguishing spaces

Comparing two generated cells containing `AB 12` and the same text with a non-breaking space previously printed visually identical values. The new report shows `"AB 12" → "AB\u00a012"`. The [comparison check](../../scripts/evaluation/difference_check.py) verifies human output and round-trips 25 spacing and invisible characters through JSON and JSON Lines, for both text and tables. Document space folding still applies only to ordinary spaces and tabs.

## Reproduce locally

Run from a built workspace. For the last command, point `PREVIOUS_BUILD` to a separate built 1.4.0 checkout. The independent Python checks use the standard library, the local CLI and the workspace TypeScript compiler.

```sh
pnpm eval:workflows --json
python3 -B -S scripts/evaluation/public_shapes_check.py
python3 -B -S scripts/evaluation/difference_check.py
node packages/cli/dist/index.js dev review --worktree --include-untracked --public-api --strict --json
node scripts/evaluation/declaration-consumers.mjs "$PREVIOUS_BUILD" --all
```

Only local repository revisions and generated fixtures were used. These results do not establish production accuracy or comparative product rankings.

# Callable compatibility and downstream migration

## What changed

A package with no local callers kept five functions and their argument counts. A consumer stopped compiling after four edits. An identifier parameter lost its string alternative, a result became nullable, an optional payload field became required and an asynchronous array gained nullable elements. A fifth edit widened the input and narrowed the result compatibly.

The earlier CLI returned success with zero breaks. The new `zw dev review --public-api --strict` returns exit 1 for the four incompatible replacements and accepts the compatible edit in isolation. It also points to the public declaration locations. For nested types, a path such as `receipts[].status` identifies the relevant declared field.

## Evidence

| Comparison                                                                              | Observed result                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [End-to-end scenarios](../../scripts/evaluation/public-api.mjs)                         | The earlier build passed 43 of 45 checks. The current one passed 45 of 45 across review, documents and data.                                                                                                                                                                             |
| [Independent strict TypeScript clients](../../scripts/evaluation/public_types_check.py) | The CLI agreed on all 159 assignments. There were 84 incompatible and 75 compatible replacements. Restored declarations passed.                                                                                                                                                          |
| [Argument counts and types](../../scripts/evaluation/public_api_check.py)               | 486 calls per revision across 81 transitions. The compiler and CLI agreed on 49 lost call counts and 10 additional signature breaks.                                                                                                                                                     |
| [Built package declarations](../../scripts/evaluation/declaration-consumers.mjs)        | Compiling against declarations built from `27fd7807448f` and the working tree rejected 11 of 93 assignments. The same 11 public names appeared in the CLI report. Both same-build controls passed, with 93 and 123 assignments respectively.                                             |
| [Local package history](../../scripts/evaluation/public_history.py)                     | 34 comparisons to committed HEAD verified 374 entry checks, including 99 removals of 11 distinct paths. There were 390 incomplete type checks across these overlapping comparisons. The history oracle verifies entry paths only.                                                        |
| Typed overflow                                                                          | A shared declaration changed under 10,000 functions exposed through three paths. The first 20,000 comparisons produced 50 details and 19,950 omitted issues. The final path triggered one limit gap. One local Node 26 run took 1.44 seconds with about 496 MiB maximum resident memory. |

## Before upgrading a client

The 11 findings in this working tree come from four earlier contract changes. This review preserves the new behavior. A downstream client that binds the new export to the exact old type needs to account for the following changes.

| Changed contract  | Affected public values                                                                                                               | Migration                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Plan fingerprints | `createOperationPlan`, `assertOperationPlanFingerprint`, `planWorkflowContent`, `planWorkflowFile`, `runWorkflowPlan`, `syncDevRepo` | Update plan types to `sha256-v2`. Generate a fresh preview and confirm the resulting fingerprint. Never relabel an old approval. |
| Workflow receipts | `runWorkflowFile`                                                                                                                    | Handle `failed` and `not-run` in addition to `executed`, `skipped` and `blocked`.                                                |
| Error codes       | `ZaoWuError`, `isKnownZaoWuErrorCode`, `isZaoWuError`                                                                                | Add `OUTPUT_WRITE_FAILED` to exhaustive mappings. Discard incomplete output and verify any completed writes before retrying.     |
| Table format      | `loadDataTable`                                                                                                                      | Handle `jsonl` when dispatching on the table format, including files with the `.ndjson` suffix.                                  |

The offline CLI covered 11 entries and 194 previous names. It fully compared 74 callable values and reported 19 incomplete checks. One of those, `syncDevRepo`, also has a verifiable result change. Its runner parameter depends on Node declarations outside the closed compiler. The separate consumer build used installed declaration dependencies. Strict review remains nonzero on this working tree, including existing heuristic warnings.

## Repeat locally

```sh
corepack pnpm build
node scripts/evaluate-workflows.mjs
python3 -B -S scripts/evaluation/public_types_check.py
python3 -B -S scripts/evaluation/public_api_check.py --stress
python3 -B -S scripts/evaluation/public_history.py
node packages/cli/dist/index.js dev review --worktree --include-untracked --public-api --strict --json
```

For independent declaration validation, first build two trusted ZaoWu checkouts. From the newer checkout, run the following commands with the earlier checkout path substituted.

```sh
node scripts/evaluation/declaration-consumers.mjs .
node scripts/evaluation/declaration-consumers.mjs /path/to/earlier/zaowu
```

The script compiles a consumer in memory using the root `dist/index.d.ts` of each package. It returns `assignments` and an `incompatible` list containing public names and compiler codes. Compare those names with the source review. Checking the same build should return an empty list. A missing build or an unexpected diagnostic stops the evaluation.

These checks use local repository history and generated clients. They cannot establish runtime behavior, all type-only compatibility, a market ranking or performance on private workloads.

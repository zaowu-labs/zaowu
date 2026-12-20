# Public field reads and saved workflow plans

## An assignment can succeed while an old reader stops compiling

Consider the previous public declaration below.

```ts
export declare function load(): Promise<{
  rows: { id: number; unit?: string; note?: string }[];
  page?: number;
}>;
```

After the package drops `unit`, `note` and `page`, the new result still fits the original return type. However, code reading `(await load()).rows[0].unit` fails to compile. The earlier review missed this example. The current review reports one `lost-member` finding with `rows[].unit`, `rows[].note` and `page`. Restoring the fields clears it.

[Independent consumers](../../scripts/evaluation/public_shapes_check.py) compile 21 reads per revision on a public type, a value and a promise-returning function. Six revisions test the baseline, one, three, five and six removed properties, then a repair. The CLI agreed with TypeScript on all 126 accesses. The sixth loss set `memberPathsTruncated`. The other 205 checks over 137 exports still agreed on 144 failures and 61 successes. These are deliberately incompatible and compatible examples.

Paths are bounded examples. Check [the supported surface](../experience/ZW_PUBLIC_API.md) and run the package's own consumers, especially for overloads, generic calls, union types and runtime behavior.

## Reading a saved plan

A temporary working directory and two local builds reproduced the upgrade issue. The workflow contained a file creation and a message. Given the 1.4.0 plan and matching old approval, the earlier development build accepted the saved plan and wrote the file. The updated core check and the confirmed workflow both returned `OPERATION_PLAN_MISMATCH`. No output appeared. Planning again with the updated package then executed both steps.

A separate [regression test](../../packages/auto/src/saved-plan.test.ts) changes the second of two writes, reorders steps, changes policy, and edits the caller's object after starting the run. The executor checks the captured workflow before destination probes. A real mid-run failure can still leave earlier complete files in place. Check the [recovery procedure](../../packages/auto/README.md#recovering-from-an-interrupted-run).

## Upgrading from 1.4.0

The [declaration consumer](../../scripts/evaluation/declaration-consumers.mjs) found 28 incompatible uses across 22 names out of 281 assignments against `27fd780`. The previous snapshot had 29 across 23 names. The local working tree and a separate staged copy agreed with the compiler on entry point, name and comparison direction. Both had zero caller errors, incomplete consumers and API gaps. **Strict review still exits 1.** The following differences remain.

| Uses | Contract                                                                              | Required action                                                                                              |
| ---: | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
|   19 | Operation plans and types carrying them, including `plannedSteps` and repository sync | Use the current plan type and regenerate the preview from the original input. Never relabel an old approval. |
|    7 | Error codes and related types, values and guards                                      | Add `OUTPUT_WRITE_FAILED` to exhaustive mappings. Check whether a write completed before retrying.           |
|    2 | `DataTable` and `loadDataTable`                                                       | Handle `jsonl`, including the `.ndjson` extension.                                                           |

An independent client assigned a single receipt, a receipt array and the result of `runWorkflowFile` to the three states used by 1.4.0. All three uses compiled against 1.4.0 and the updated build. The prior development build failed all three. The remaining `runWorkflowFile` difference comes from `plannedSteps[].operationPlan.fingerprintAlgorithm`.

### From the unpublished development snapshot

Of 432 assignments from the earlier local snapshot, two input assignments require changes. That build permitted constructing an `AutomationExecutionReceipt` or `AutomationRunResult` with failure-only states. A resolved run can return `executed`, `skipped` or `blocked`. Use `WorkflowErrorReceipt` to process `WorkflowExecutionError.receipts`, which also permits `failed` and `not-run`. A client assigning error receipts directly to a successful result correctly failed compilation. All 434 current assignments passed against the same build.

## Verification on macOS

- Node 20.19.0, 22.14.0, 24.12.0 and 26.13.1 each passed 1,555 Vitest cases and 37 Node tests. Coverage on Node 22 was 96.2% of lines and 92% of branches.
- All 400 portable tasks passed, including the 80 held-out tasks. Another 300 history checks passed. The public API stress run reached 512 entries and 20,000 comparisons.
- One additional regression covered a report with 100 fields each referring to the same 100-field child type. Reserve checks for direct fields before descending so an unchanged subtree cannot hide the removal of the final top-level note.
- On Node 26, `corepack pnpm verify` passed including JSON contracts, the capability matrix, 11 public artifacts and a temporary pnpm installation. A separate temporary npm prefix ran the packaged CLI, including the additional field evidence check. The production audit used no exceptions.
- Strict whole-tree review still counted 366 warnings, including 281 large changes, 68 file operations, 15 process launches and two repository notices. The staged copy in a temporary clone had 374 warnings. The API findings above are independent of the warning count.

## Reproduce

Run from a built checkout. The last command reads declarations from a separate trusted build of 1.4.0.

```sh
corepack pnpm build
corepack pnpm eval:workflows --json
python3 -B -S scripts/evaluation/public_shapes_check.py
corepack pnpm exec vitest run packages/auto/src/saved-plan.test.ts packages/dev/src/public-shapes.test.ts
node scripts/evaluation/declaration-consumers.mjs /path/to/built-1.4.0 --all
```

The local evaluation uses generated repositories and workflows. The 74 workflow cases include 31 reviews, 16 document tasks and 27 data tasks. No private workload or market comparison is included.

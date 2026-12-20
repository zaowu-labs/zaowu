# Worksheet evidence and package boundaries

## What changes a result

| Reproduction                                                                      | Earlier result                                                                               | Current result                                                                                                     |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Three readings of 16, 20 and 24 at C5, C8 and C9, with a saved rectangle of C4:F8 | Commit `27fd780` counted two readings and returned 18                                        | `DATA_READ_FAILED` identifies `Results!C9`. With C4:F9 the count is three and the mean is 20.                      |
| A single-column sheet contains 1, an uncached formula at A3, 2 and 3              | The previous local build counted three records, two adjacent pairs and lag-one correlation 0 | Four records, one adjacent pair and `reason: "gaps"`. Record 2 points to A3.                                       |
| The [trial table](../../examples/docs/trials.html) starts at C4 in a worksheet    | The previous local trace identified row 9                                                    | The field trace points to F9. The group averages are 12 and 16. All four records match the HTML by series and run. |

The [worksheet reader](../../packages/data/src/workbook.ts) separates the sheet bounds, stored cell evidence, heading names and repeated labels. It keeps an unavailable reading even when there is no other value in its row. A genuinely empty spacer inside the same merged label stays out of the population. Stored formula results can be stale. No formula is executed. The range check covers cells exposed by the workbook parser and its parsed rectangle. It cannot recover cells that were never saved.

## Independent checks

The [heading check](../../scripts/evaluation/header_check.py) creates an offset XLSX workbook, a Word table and eight PDF tables. It checks all 16 records, then changes one reading at AD29 and locates the corresponding PDF value on page 9, row 4, column 4. It also shortens a worksheet dimension without deleting cells. The comparison emits no records and cleaning creates no destination. A separate [cell evidence check](../../scripts/evaluation/evidence_check.py) verifies an uncached result at AB6 and an error at AB8.

The [structure checker](../../scripts/source-structure.mjs) now catches a cycle through an extensionless import, a type reference back to a package entry point and a lazy import across a package boundary. The [regression cases](../../scripts/source-structure.test.mjs) include legal type-only and lazy edges. See the [resolution rules](../source-structure.md).

The [consumer build](../../scripts/evaluation/declaration-consumers.mjs) accepted all 430 assignments from the local snapshot before this pass. Against `27fd780`, 29 of 281 assignments remain incompatible across 23 names. These cover approvals, workflow receipts, error codes and JSON Lines. See the [migration notes](2026-12-16-public-types.md#before-upgrading-a-client). The full worktree is still a strict review failure.

## Local verification on macOS

| Check                                      | Observed result                                                                                                                                                                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Node 20.19.0, 22.14.0, 24.12.0 and 26.13.1 | 1,479 Vitest cases and 37 Node tests passed per version. Line coverage on Node 22 was 96.21%.                                                                                                                                  |
| Task sets                                  | 400 of 400 portable checks, including the 80 held-out checks. The independent history replay passed 300 of 300.                                                                                                                |
| Workflow cases                             | 26 review, 14 document and 25 data cases passed. In temporary copies, omitting a suite or duplicating a name failed the run.                                                                                                   |
| Scale checks                               | 2,048 source files and 2,047 callers, 500,000 text matches, 500,000 edit records and two reversed 250,000-row tables.                                                                                                          |
| Local packaging                            | The full `corepack pnpm verify` run passed on Node 26. All 11 public packages were checked. Both the pnpm installation and a temporary npm prefix ran the installed CLI. The production dependency audit needed no exceptions. |

Both the working-tree review and a separately staged copy reported the same 29 incompatible assignments as the compiler. Neither review reported a caller error or a gap in the API check. The working tree also produced 356 warnings, including 273 large changes, 66 file mutations, 15 process launches and two repository notices. The staged copy had 364 warnings. It included nine additional large changes in Swift and JSON files and had no untracked-file reminder. The worktree option read 366 eligible new sources and listed 73 other new paths by name.

## Reproduce

Run the first group from a complete checkout. The 80 held-out checks are a subset of the 400 task checks. The 300 history checks use the pinned project history. The 65 workflow checks cover 26 review, 14 document and 25 data scenarios. The runner rejects repeated names and missing checks.

```sh
corepack pnpm build
corepack pnpm eval:tasks
corepack pnpm eval:tasks --held-out
corepack pnpm eval:tasks --history
corepack pnpm eval:workflows --json
corepack pnpm eval:local
corepack pnpm verify:structure
node --test scripts/source-structure.test.mjs
```

For independent file producers and readers, use Python with openpyxl, python-docx, ReportLab and pdfplumber.

```sh
python3 -B scripts/evaluation/header_check.py
python3 -B scripts/evaluation/evidence_check.py
```

The examples use generated measurements and local repository history. These checks measure specific behaviors. They do not establish performance on private projects or a ranking against commercial products.

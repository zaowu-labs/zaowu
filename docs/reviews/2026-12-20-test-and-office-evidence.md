# Test changes and Office identifiers

The inputs here are temporary repositories and generated documents. No customer data, remote model or external repository is required. The starting point is the local snapshot after the [worksheet checks](2026-12-20-worksheet-integrity.md).

## Reproductions

| Task                                                                                     | Before                                                                                                                    | Current result                                                                                                                              |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Change a package's implementation and delete its only assertion or the whole test        | Strict review passed                                                                                                      | Review flags missing test changes. Updating the assertion instead clears both warnings in this example.                                     |
| Disable a test and leave the file in place                                               | The path counted toward matching tests                                                                                    | A static skip in JS/TS test code points to the added line. Quoted examples and calls on another object stay out of this finding.            |
| Read a generated Word table and Excel sheet containing the same non-ASCII identifier     | UTF-16 Word reads failed and a UTF-16BE sheet could appear empty                                                          | All nine combinations of UTF-8 and byte-order-marked UTF-16LE and UTF-16BE matched one unchanged row. A valid literal U+FFFD was preserved. |
| Compare two tables whose keys contain different illegal bytes, `61 ff 62` and `61 fe 62` | Both identifiers became `a�b`. Word-to-Word and Excel-to-Excel strict comparisons reported `identical: true` with exit 0. | Both comparisons exit 1 with empty standard output. Reading a valid left side and a damaged right side also fails before the first record.  |

The [test checks](../../packages/dev/src/test-evidence.test.ts) initially failed 9 of 13 cases. A second set of examples exposed four further cases involving reflow, partial deletion, a remaining semicolon and split test calls. [CLI tests](../../packages/cli/src/branch-review.test.ts) also exercise a branch comparison, the working tree, the index and a commit preview. The scanner uses local edit context. Aliases, conditional skips and runtime execution still need the project's own tests.

The [independent reader check](../../scripts/evaluation/office_check.py) uses python-docx and openpyxl to create source files. It rewrites one XML part at a time and checks the bytes with Python's ElementTree before invoking the built CLI. It checks six damaged variants per format, both sides of a streaming comparison, source preservation and refusal to create a CSV even with `--yes`. For failed comparisons it also checks which input and standard XML part the error identifies. The [workbook tests](../../packages/data/src/real-inputs.test.ts) check that an arbitrary internal entry name stays private. The check covers text integrity. It does not validate the full Office schema or recalculate formulas. Workbook encoding checks include XML in unselected sheets.

## Reproduce

Run from a complete checkout with the workspace dependencies installed. The last command additionally needs Python with python-docx and openpyxl.

```sh
corepack pnpm build
corepack pnpm eval:workflows --json
corepack pnpm exec vitest run test-evidence.test.ts branch-review.test.ts office-xml.test.ts real-inputs.test.ts rich-inputs.test.ts
python3 -B scripts/evaluation/office_check.py --stress
```

The optional `--stress` case compares all 30,000 rows of an independently generated workbook with its UTF-16BE equivalent. A second copy loses its final byte. A third adds an XML comment that fits the input budget as UTF-16 but exceeds 64 MiB as UTF-8. Both damaged and oversized inputs must fail even when requesting just one row.

The [workflow suite](../../scripts/evaluate-workflows.mjs) now checks 29 review tasks, 16 document tasks and 27 data tasks. The [seven additional scenarios](../../scripts/evaluation/input-integrity.mjs) run the built CLI with a temporary Git index and generated Office archives. These results cover the named cases. They do not measure market ranking or performance on private projects.

## Verification on macOS

- Node 20.19.0, 22.14.0, 24.12.0 and 26.13.1 each passed 1,534 Vitest cases and 37 Node tests. Node 22 line coverage was 96.27%.
- The 400 portable tasks include 80 held-out cases. The 300 history checks use pinned local commits. These groups are separate from the 72 workflow checks.
- The Node 26 run passed `corepack pnpm verify` including schema checks, the 44-command capability matrix, package contents, all 11 publish artifacts and a temporary pnpm installation. A temporary npm prefix also ran the packaged CLI. The production dependency audit required no exceptions.

## Compatibility

The [declaration check](../../scripts/evaluation/declaration-consumers.mjs) accepts all 431 assignments from the starting snapshot. Against `27fd780`, 29 of 281 assignments across 23 names still require migration. The [existing migration notes](2026-12-17-public-contracts-and-streams.md#upgrading-from-commit-27fd780) explain changes to operation approvals, workflow receipts, error codes and JSON Lines. Strict review of the full worktree remains a failure.

A separate copy with the changes staged and the local working tree reported the same incompatible assignments as the downstream compiler, with zero API gaps, caller errors or incomplete consumers. The working tree produced 362 warnings, including 278 large hunks, 67 file operations, 15 process launches and two repository notices. The staged copy had nine more large hunks and no untracked-file notice. The production process launch is the opt-in Vision scan. The production file operations are the exclusive output writer and confirmed plugin changes. The remaining file and process findings are in tests and scripts. No warning was waived.

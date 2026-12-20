# Review new local modules and compare two tables

## Users and tasks

A developer checking a refactor needs to include new local modules before staging them. A reader checking a revised document or export needs to identify changes by a stable row identifier even if rows or columns moved. Both workflows must run offline.

## Review the working tree

```sh
zw dev review --worktree --impact --include-untracked
zw dev review --worktree --impact --include-untracked --strict --json
```

Use `zw help dev --search 审查新文件` or `zw help dev --search=--include-untracked` for the full working-tree example. A search only displays commands. The plain review example stays staged.

By default untracked paths are listed only. Explicit inclusion reads eligible JS, TS and Python sources, package manifests and tsconfig files from Git's untracked, nonignored list at the repository root. Treat these as added files for local patch findings, line counts and the current caller graph. Keep index-only edits out of the comparison. Use the same aggregate size and file caps as tracked analysis. Reject links, special files, unsafe paths, binary content, changed file identities and incomplete snapshots. Do not run project code, write Git objects or change the index. Do not allow inclusion with AI review, branch review or automatic scope selection.

The JSON report identifies which paths were included and how many were listed only. Preserve the warning to stage intended files before committing. A strict check retains the report when it exits 1. If input is unsafe or too large, identify the reason and suggest omitting the option or staging an appropriate subset manually.

## Review a project split into many files

Keep the same commands and source selection. Allow up to 2,048 eligible regular files and 8 MiB of UTF-8 content on **each** side, including an unchanged index. Count each path once even when many paths refer to one Git object. Keep Git framing outside the content budget. Reject an over-limit index, baseline, committed tree or worktree as a whole and suggest a patch-only review. Omit `--include-untracked` to list new paths without loading them.

A changed contract may reach thousands of consumers. Keep the full issue count even when only 50 diagnostics fit in the report. Trace their sources separately in each revision. Imports from different revisions must never combine into a caller path. A cycle back to the edited file alone adds no second caller. Keep direct checks and standalone checks distinct.

## Compare two tables by key

```sh
zw data compare old.csv new.csv --key id
zw data compare before.pdf after.xlsx --table 2-4 --against-sheet April --key id --json
zw data compare draft.docx final.docx --table 1 --against-table 2 --key id --strict
```

The first path is the baseline. The second is the revision. Each accepts CSV, TSV, JSON, XLSX or an explicit document table. Select worksheets with `--sheet` and `--against-sheet`, document tables with `--table` and `--against-table`. Apply `--borderless` to selected PDFs only. Use the same underlying readers, size limits and source positions as data analysis. Never auto-match rows by position.

Require two paths, one or more key headers present in both inputs and unique combinations of nonblank key values after parsing. See [composite keys](ZW_COMPOSITE_KEYS.md) and [header levels](ZW_TABLE_HEADERS.md). Treat identifiers and cells as text after the existing readers' whitespace and cell conversions. Preserve leading zeros. Reject ambiguous source headers. A duplicate or missing key should identify the input and record numbers and suggest a unique column. Do not silently pick a winner.

Report schema changes, records added, removed, changed and unchanged, plus changed cells in common columns. Column additions and removals are schema changes only. Reordering leaves results unchanged. Show bounded examples with both source coordinates, original and revised values, and counts of omitted examples. Avoid printing entire rows. Truncate long examples explicitly. Make missing and empty values understandable. With `--strict`, exit 1 for any difference and preserve the report on stdout. Invalid input uses the standard error envelope on stderr. Default output is readable, `--json` returns only the report. No writes, AI, network or confirmation are needed.

When a changed cell is truncated, keep the original prefix fields and include a [difference span](ZW_DOC_COMPARE.md#find-a-small-edit-on-a-long-line) for distinct text. Show the span in the readable report even when both prefixes look identical. A formula changing into literal text with the same spelling has no text span. JSON Lines keeps full source values.

## Check JSON fields before changing a reader

A developer reviewing a new export needs to catch a numeric identifier changing into a string, a missing property becoming an explicit null and a boolean becoming text. A document table or CSV cannot express those distinctions. Preserve the existing cross-format text comparison by default. When comparing two JSON inputs, explain how to check types in the readable report.

```sh
zw data compare previous.json current.jsonl --key id --json-types --strict
zw data compare previous.ndjson current.json --key id --map-column id=run --json-types --jsonl
```

- Allow `--json-types` only for two JSON, JSON Lines or NDJSON files. Use the same read-only, offline limits, input validation, row mapping, locations, example limits, stream behavior and strict exit codes. Reject formula mode, missing or unsupported inputs and ambiguous keys before any streaming output. Do not include data values in errors.
- Keep absent, null, boolean, string, number, array and object values distinct. Decode string escapes, retaining all string whitespace. Retain number tokens exactly, including negative zero, exponent spelling and large identifiers. Compare objects independent of member order, arrays in order, with the same string and number policy at every level. Ignore whitespace outside strings. Reject duplicate object members after decoding, even in nested objects. Keep nested cells within 128 levels and explain excess depth without a raw exception.
- Reject surrounding spaces on top-level field names in this mode so names cannot silently collapse under header normalization. Use literal field names and explicit column mappings. Match each component of a key by type and value. Accept booleans, numbers and nonblank strings. A key changing from `7` to `"7"` is a removal and an addition, while a different type in another column is a changed cell.
- Indicate `jsonTypes: true` in the report and stream header. Preserve text fields for automation. Attach `keyTypes` in component order to each row example and event. For each changed cell include `beforeType` and `afterType`. A missing value has empty text, null has text `null`, strings carry decoded text, arrays and objects carry normalized JSON. Streamed added and removed rows include `valueTypes` aligned to the row's layout. Keep type information when truncating previews.
- In the terminal label type changes, including visibly identical values, and show both locations. A type-only change counts once with no fabricated text difference. JSON Lines carries the complete values. Verify successful repairs and failures against independent generated records and installed commands.

## Acceptance and limits

Verify with actual CLI runs, independent synthetic comparisons, invalid and conflicting options, reordered and multiline rows, workbook offsets, document page transitions, ambiguous keys, bounded output, schema checks and installed tarballs. Check Git index identity, ignored and unsupported paths, untracked importers and imported modules, and unsafe inputs. Document command examples and limitations. Input data must be generated or public non-business material.

### Visually similar text

In a readable comparison, `"A B"` and `"A\u00a0B"` distinguish an ordinary space from a non-breaking space. Literal backslashes are doubled inside quotes. JSON and JSON Lines preserve the original characters on parsing. A document comparison with `--ignore-space-change` continues to fold only ordinary spaces and tabs.

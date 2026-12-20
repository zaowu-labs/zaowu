# Reviewing Python callers and tracing paged PDF tables

## Goals and golden paths

A developer changing a Python helper needs to see which local calls require edits before merging. A reader checking an analysis needs to identify the original page, row and cell even after repeated headers are removed.

- Change a positional parameter to keyword-only. Run `zw dev review --worktree --impact --strict`. Show the caller location, the defining file and a specific reason. Accept a fixed caller. Keep the same scope rules for staged changes and branch reviews.
- Inspect `zw doc tables report.pdf`, then preview `zw doc tables report.pdf --table 1-3`. Use `--raw` for a single CSV with one header.
- Run `zw data analyze report.pdf --table 1-3 --metric amount --trace --json`. Preserve separate table numbers, page numbers and offsets, and trace examples to the original rows.

## Input, safety and output

Existing help, error envelopes and JSON contracts apply. Selection is explicit. All work is local and read-only. Review uses the existing bounded Git snapshots and never imports project Python, runs scripts or contacts a provider. Load the grammar only for Python impact checks. Keep JS/TS results stable. Report Python checks separately in `impact.python`, counting new caller failures and incomplete parsing in strict mode. Skip dynamic dispatch, decorated functions and ambiguous expansions. Check [fixed and partially known argument shapes](ZW_PYTHON_ARGUMENTS.md) and list bounded skip locations. Include no argument values.

A single table index retains existing behavior. Ranges require increasing positive indices through 200, PDF tables on consecutive pages, exact, nonempty, distinct column names in the same order and at least one record per table. Keep fill operations local to each page. Retain the combined size and row limits. Do not guess continuations. Reject unsafe selections with a suggestion to inspect the list or choose a single table.

## Acceptance

Test compatible and breaking calls, imports, aliases, existing errors, shadowing, syntax recovery, skipped cases, strict status and privacy. Test repeated headers, incompatible pages, invalid selections, trace locations, CSV parity and unchanged single-table behavior. Verify actual CLI JSON and installed packages, plus synthetic independent reference checks. Update command help, schemas, examples and the evaluation report.

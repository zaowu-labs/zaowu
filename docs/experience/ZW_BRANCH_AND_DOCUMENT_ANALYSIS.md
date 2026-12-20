# Branch and document analysis

## Summary

Review a committed feature from a clean checkout and investigate invalid measurements directly in a document.

## Target user

Developers running local or CI reviews, and analysts checking reports with embedded tables.

## Core job

Keep inputs explicit, avoid intermediate writes and locate every reported example in the source the user supplied.

## Golden path

```sh
zw dev review --base origin/main --impact --strict --json
zw doc tables calibration.pdf
zw data analyze calibration.pdf --table 1 --fill-merged series --metric value --group-by series --trend day --trace
```

## Command design and input rules

Choose exactly one review scope. `--base` compares the unique common ancestor of a local revision and HEAD to the committed HEAD. Resolve both endpoints before reading patches. Ignore staged, working and untracked files in this mode. Read Git objects without checkout, fetch, project execution or index writes. Permit a local branch, tag, remote-tracking reference, commit ID or parent suffix. Reject ranges and Git options. Surface missing history and ambiguous merge bases. Retain explicit AI preview and approval semantics.

Inspect one or more ruled tables with embedded text in PDF. Reconstruct closed, aligned rectangular cells using visible grid lines and preserve page numbers and merged regions. Do not extrapolate a grid from prose or scan pixels. Attach page and table numbers to results. Refuse ambiguous structures when alignment would be lost.

In data analysis use `--table N` for a one-based document selection. The existing raw CSV pipeline stays valid. Use `--fill-merged` only for a uniquely named group label. Keep original cells distinct from analysis data. Never fill ordinary blanks. Do not silently choose among repeated headers. Refuse pipe, workbook-only or format options on a document input.

## Output and failure rules

Include the resolved base, common ancestor and HEAD in committed review results. Supply evidence, coverage and strict exit codes consistent with other reviews. A completed empty comparison is a success with an empty finding set. An unavailable revision is an actionable error.

Analysis should report the file, table, format and optional PDF page. Trace examples to one-based document table rows, including the header in row numbering. Cite physical source lines for Markdown, and the column of an invalid cell when known. Exclude source values from trace metadata. Direct table analysis and its CSV equivalent must agree on statistics.

## Safety and AI behavior

Bound byte counts, page work, vector geometry and table expansion. No network calls, model or OCR for table analysis. Only an explicitly selected AI review follows provider approval rules. Bind the confirmed input to the actual committed comparison.

## Verification

Exercise diverged histories, detached HEAD, staged contamination, nested working directories, empty and unavailable comparisons, omitted history and strict status. Use independently generated document fixtures, including ruled, merged and borderless tables. Compare cells and statistics against source values and verify both readable and JSON output.

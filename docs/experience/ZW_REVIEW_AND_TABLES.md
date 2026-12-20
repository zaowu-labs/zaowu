# Review checks and document tables

## 1. Summary

Use a local review in continuous integration. Inspect a table embedded in a document, select it for a pipeline, and trace statistical exceptions to the input.

## 2. Target user

Developers, analysts and technical authors using a shell or CI runner.

## 3. Core job

Give a deterministic exit decision with a readable reason, preserve table structure and locate the original data behind unexpected results.

## 4. Golden path

```sh
zw dev review --staged --impact --strict --json
zw doc tables notes.md
zw doc tables notes.md --table 2 --raw | zw data analyze --stdin --metric value --trend day --trace
```

## 5. Command design

Use the existing strict diagnostic convention for local review. Table inspection lists numbered tables before selection. Analysis accepts a file or explicitly piped CSV, TSV or JSON. Trace output is opt-in.

## 6. Input rules

Use tracked sources for impact review. Read direct path aliases and explicit rootDir/outDir pairs from tracked tsconfig.json files. Exclude inherited settings, compiler plugins and on-disk build outputs. Distinguish separate call sites even when TypeScript diagnostic messages match. Parse structural Markdown pipe tables outside code, HTML tables and DOCX body tables. Preserve merged regions with one value at the anchor and empty continuation cells. In CSV only, --fill-merged allows explicit repetition of vertical merges in one uniquely named column. Blank unmerged cells remain blank. Do not infer a grid from OCR. The first table row is treated as a header. Retain repeated and missing headers in the document result. Use the existing data reader's deterministic header normalization for statistics.

## 7. Output rules

Keep reports on stdout even on a strict rejection. A local warning, a new supported compiler issue or incomplete analysis of an affected caller rejects strict review. Include coverage and reasons. Show a bounded table preview by default, structured rows in JSON, and a single CSV table with raw output. Trace parsed record numbers back to physical line ranges, sheet rows or JSON array positions. Numbers in a pipe refer to the emitted CSV.

### Code in Markdown tables

Manuals often put JSON literals and field names in inline code. Keep the matching backtick runs, pipes and backslashes of an inline example, including the two backslashes in a JSON path. Decode one table-level escape before a pipe. A backslash-escaped backtick outside a span is literal punctuation. It must not combine adjacent columns. Preserve the spelling of the escaped backtick, consistent with retaining inline Markdown. Keep preview, CSV and downstream data comparison in agreement. Malformed or unmatched code markers must not consume subsequent rows.

## 8. Safety rules

No source evaluation, external document requests, new files or implicit stdin reads. Keep values out of trace metadata. Reject excessive expansion of merged cells before allocation. Raw CSV is a data interchange format and may contain formulas as text. Inspect before opening in a spreadsheet application.

## 9. AI behavior

The strict review decision is local. Request an AI opinion separately. Table recognition and numerical evaluation use deterministic parsers.

## 10. Error cases

Reject ambiguous raw output, nonexistent selections, malformed structures, unsupported formats, conflicting inputs and invalid encodings. Never emit partial CSV on failure. Explain how to retry.

## 11. Help text

Include a pipeline example, supported formats, limitations and exit behavior in action help.

## 12. Tests

Exercise a real temporary Git index, good and broken callers, raw CSV round trips, multibyte stdin chunks, spans, quoted fields, duplicate headers, multiline records, malformed input and bounds. Validate built and packed CLI behavior and JSON schemas.

## 13. Documentation

Keep command catalog, capability matrix, architecture, CLI recipes, JSON contracts and changelog current.

## 14. Acceptance criteria

Rerun controlled tasks, historical replay, synthetic analysis and the full repository gate. Preserve prior public exports. Verify selected document values against independently computed totals.

## 15. Open questions

Scanned grid reconstruction and provider-based decisions remain outside these deterministic commands.

## Piped table integrity

The public data reader accepts bytes and strings. A valid row must produce the same selection and statistics for every split of its text into chunks. Preserve a split Unicode pair across empty reads. Reject an unpaired surrogate or invalid chunk with `DATA_READ_FAILED`. Enforce the byte limit before allocating the UTF-8 representation of a large string. A failed read stops iteration without returning partial results.

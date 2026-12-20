# Read a table with more than one header row

## User task

A report has a shared heading above several measurements. A user needs an unambiguous column name for each measurement and the original source coordinates when checking a change or a rejected reading.

```sh
zw doc tables examples/docs/trials.html --header-rows 2
zw doc tables examples/docs/trials.html --header-rows 2 --raw --fill-merged series
zw data analyze examples/docs/trials.html --table 1 --header-rows 2 --metric "phase / end" --group-by series --fill-merged series --trace
zw data compare before.csv examples/docs/trials.html --against-table 1 --against-header-rows 2 --key series --key run --fill-merged series
```

## Behavior

- Keep the first row as the default. Allow an explicit positive header depth for a single document table, a selected consecutive PDF range, or an XLSX worksheet. Choose the baseline and revision depths independently. CSV, JSON, TSV and piped input retain their own header rules.
- Join nonempty labels from top to bottom with `/`. Spread a heading across its actual horizontal span only. A vertical heading contributes once. Never guess the owner of a blank cell. Require unique, nonempty projected names. Identify a blank combined name by its physical column. When two names match, report both physical columns. Reject spans crossing into the data, excessive depth, unmatched PDF header grids and a missing table selection where ambiguous.
- Keep the original header rows in `headerGrid` and retain physical span coordinates when projecting multiple rows. `headers` supplies the column selectors. The row count and rows exclude all requested headers. CSV exports a single header. Mark projected sources in comparison and analysis with `headerRows`.
- Physical row numbers include all original header rows. Markdown lines also include its separator. Reset offsets for each selected PDF table. Repeat an explicitly chosen vertical body label only within its span. Never change the file or execute a formula.
- Point a worksheet trace for an individual field at its physical cell. For example, a rejected measurement in the fourth column of a range starting at AA on row 29 reads `AD29` and supplies `row: 29, column: 30`. Filters, duplicate rows and comparison records describe the whole row. Keep their locations free of a column.
- Verify through JSON, JSON Lines, readable output, CSV export, analysis, comparison and errors. Generate Word and PDF files independently and check the source coordinates.

## Grouped worksheet headings

Use `zw data inspect trials.xlsx --header-rows 2 --json` to verify original heading rows in `headerGrid` and names in `columns`. The first row is the start of the sheet's used range. Use the same depth in `sample`, `schema`, `analyze`, `compare` or `clean`. For example, `zw data compare trials.xlsx trials.html --header-rows 2 --against-table 1 --against-header-rows 2 --key run` compares a workbook with a document.

- When using the one-row default, show the first merged range touching that heading as `mergedHeader`. Suggest checking the depth before using the first data row. Do not infer the number of levels.
- With multiple heading rows, report `headerRows` on each worksheet source. Exclude all heading rows from values, missing counts and empty-row counts. Preserve physical positions for merged labels, calendar dates, formula cells, comparison changes and traces. Keep the original one-row behavior when omitted.
- Require literal headings for grouped worksheets. Reject conflicting cells, overlaps, out-of-range heading spans, an ambiguous combined name or a heading extending into the records. A plain blank cannot inherit its left neighbor. Keep the shared two-million-character label budget.
- Cleaning exports the combined names and makes no implicit change to body labels. Keep the selected depth in the confirmation and approval fingerprint. Invalid selection or changed authorization must leave the destination untouched.

Report selection errors with the flag accepted for that input. For a revision document, use `--against-table` and `--against-header-rows`. Never suggest document flags on commands that accept only data files. Validate both selections before emitting the first JSON Lines record.

## Worksheet range integrity

A saved used range can be stale. Inspect only the selected worksheet's cells. If the parsed range excludes a literal, formula or error, fail before returning any records. Identify the sheet and cell and suggest saving a fresh copy. Ignore empty formatting stubs outside the range. Never extend the selection automatically or export a partial table.

Measure input size against the height and width of the used rectangle. Gaps inside it count. The 250,000 data-row limit excludes all requested headings. The two-million-cell limit includes headings. Keep physical coordinates even for sheets that begin far from A1. Listing sheet names does not require projecting cells.

## Single-row imports with duplicate or missing names

A generated name must not take an existing field. Reserve every distinct trimmed source name before naming blank or duplicate columns. When several fields trim to the same name, prefer the first exact spelling, then the first occurrence. A source such as `id,ms,ms,ms_2` therefore exposes `id,ms,ms_3,ms_2`. Selecting `--metric ms_2` must read the fourth column. The same rule applies to named filters, groups, dates, weights and correlation inputs.

For CSV, TSV, JSON, JSON Lines and single-row worksheets, show automatic assignments in inspect, schema, sample, analyze and clean. Include optional `headerAdjustments` in JSON. Each item identifies the one-based column, its effective name and whether the input was blank or repeated. For a repeated header identify the original name and the column that kept it. Use physical worksheet columns, delimited field numbers and first-seen field order for JSON. Keep ordinary reports unchanged. Keep raw CSV and TSV free of annotations. Re-reading a cleaned header should need no further adjustments.

Keep strict comparison, selected document tables and grouped headings unambiguous. Do not repair their repeated or missing names. Identify the affected comparison side and columns without printing cell contents. A malformed quoted CSV field must report the source, physical line or span and field number, even after a long valid prefix. Reject the entire read before any comparison event or file creation.

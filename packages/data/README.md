# @zaowu-labs/data

Data workflow package for ZaoWu.

This package reads CSV, TSV, JSON, JSON Lines and XLSX inputs for inspection, lightweight
analysis, schema inference, and sampling. Cleaning accepts CSV, TSV, and XLSX.
XLSX support uses the official SheetJS `0.20.3` distribution because the npm
registry package is no longer the current upstream release channel.

Call `inferDataSchema("sales.xlsx")` in Node.js to read the first worksheet, or
run `zw data schema sales.xlsx --json` with the [ZaoWu CLI](https://www.npmjs.com/package/@zaowu-labs/cli). If npm 12
reports `EALLOWREMOTE`, review the pinned SheetJS dependency and the
[installation instructions](https://github.com/zaowu-labs/zaowu/blob/main/docs/GETTING_STARTED.md#install).

Schema inference recognizes numbers, booleans, ISO or `MM/DD/YYYY` calendar
dates, percentages, common currency values, strings, empty columns, and mixed
columns without changing the source values.
JSON column names are normalized for display while values are read from their
original keys, so whitespace and duplicate normalized names do not lose data.
Absent fields remain empty even when their names match JavaScript prototype keys.

Safety:

- Cleaning previews by default when an output path is supplied.
- `zw data clean sales.tsv --output sales.csv` emits CSV. Select `.tsv` for
  plain TSV. Standard output, `.txt`, and extensionless destinations keep the
  input delimiter, with CSV as the XLSX default. For cells containing tabs or
  line breaks, or a record consisting of one empty cell, choose CSV.
- Confirmed writes refuse to overwrite the input file or an existing output.
- XLSX support requires explicit sheet selection when the first sheet is not the
  intended input.
- `--sheet` accepts the exact names returned by `zw data sheets`, including
  surrounding spaces. XLSX cleanup counts trimmed cells in the header and body.

## Real-input limits and analysis

All inputs are bounded to 20 MiB. Tables allow 250,000 data rows, 1,024 columns,
and two million rectangular cells including the header. XLSX is checked against
an actual 64 MiB inflated-byte budget and 2,000 archive entries before SheetJS
parsing. Oversized worksheet ranges fail before sparse cells are enumerated.
No data is silently truncated to fit a limit.

For the selected sheet, a streaming XML reader (`saxes`) checks the cells against the workbook relationship and SheetJS output. This preserves saved decimal values before sampling, comparison, cleaning and analysis. For example, `9007199254740993` stays distinct from `9007199254740992`. When conversion would change a number, stored mode keeps its original decimal spelling, including a saved formula result. Ordinary values such as `2.0` still read as `2`. Use `--display-values` only when rounded or formatted output is intended. Digits already lost before the file was saved cannot be recovered.

A malformed numeric entry such as `12kg` in a numeric cell, duplicate addresses, ambiguous embedded worksheet markup or an unresolved worksheet relationship can cause `DATA_READ_FAILED`. Check the named worksheet and address where available. Store labels as text or save a fresh copy. An input error stops comparison before the first JSON Lines event and stops cleaning before a file is created.

Numeric `count`, `min`, `max`, and `average` use finite numeric cells only;
`missingCount` and `nonNumericCount` explain excluded cells. Leading-zero IDs,
units such as `20kg`, and numeric overflow remain non-numeric source values.
Analysis accepts grouped quantities such as `1,000` and `-2,500.50`. Currency
and percentages retain separate types. Statistics require a decimal round trip through the JSON number
representation. Values emitted as fixed-point integers must also match the
exact binary integer, regardless of input spelling. Extreme scientific
measurements use finite floating-point statistics. Underflow and overflow
are excluded. When any are
excluded, `precisionExcludedByColumn` gives counts even for columns with
no usable numbers. Accepted decimal coefficients and scaled integer sums preserve small variations at large offsets when calculating means and sample deviations.

### Check column names before selecting a metric

Use `zw data inspect data.csv --json` to see the column names and any `headerAdjustments`. With a header of `id,ms,ms,ms_2`, the second `ms` becomes `ms_3`. For the original fourth column use `zw data analyze data.csv --metric ms_2`. A blank column at position 1 uses `column_1` or, if already reserved, `column_1_2`. The first exact spelling has priority over padded spellings. Otherwise the first occurrence keeps the trimmed name.

Inspect, schema, sample, analyze and clean report the assigned name and one-based column. A duplicate also names the original header and the column that kept it. Excel uses physical sheet columns, including any offset. JSON uses the order in which fields were first encountered across the full input, even for a one-row sample. This corrects earlier versions that assigned names in a single pass. Check selectors in saved scripts for colliding inputs. Recreate the preview before confirming an export. Column names and positions are unchanged when no conflict exists.

Strict matching and direct analysis of a document table require unambiguous source headers. Inspect the indicated columns and fix the names in the source. For a damaged CSV, check the reported physical line range and one-based field. Newlines inside quoted values count toward the line range. A malformed record stops sampling, comparison and cleaning even when it follows the requested preview.

### JSON and JSON Lines

Use `.jsonl` or `.ndjson` for UTF-8 objects separated by LF or CRLF. The reader accepts one initial byte-order mark, ignores blank lines and preserves physical lines for `--trace` and comparisons. Sampled rows use the first-seen order of keys across the whole input, including keys after the sample. Damaged trailing records fail the entire read. Both JSON formats reject duplicate top-level fields within a record after decoding key escapes. Nested values are opaque JSON cell text. Neither format is a cleaning input.

`zw data analyze examples/data/calibration.jsonl --metric elapsed --group-by rig --trace` reports two usable measurements for A, one for B and a nonnumeric entry on line 4. Pipe the same input to `zw data analyze --stdin --format jsonl --metric elapsed --trace`. The CLI reads the complete input under the existing size and table limits. `--jsonl` selects output on comparison, independently of the input extension.

JSON accepts UTF-8 objects or arrays of objects, preserves nested values as JSON
cell text, retains original numeric tokens even inside nested values, and rejects primitive/mixed arrays. CSV and TSV accept UTF-8 and
BOM-marked UTF-16 in either byte order, including tab-delimited Unicode text
exported from spreadsheets. Invalid byte sequences, embedded NULs, and
unclosed or misplaced CSV quotes produce a read error.
Doubled literal quotes, multiline CSV fields, and whitespace around
quoted fields are supported. Sheet listing verifies CSV/TSV/JSON/JSONL files are readable;
`--sheet` is only valid for XLSX. XLSX formulas are not executed: results use stored cell values,
which may need recalculation in a spreadsheet editor before export.

To bind a library write to a preview, pass the preview's `content` to
`cleanData` as `expectedContent` when confirming with `yes: true`.
If the cleaned text has changed, the write fails with `OPERATION_PLAN_MISMATCH`.

## Investigate an export

```bash
zw data analyze deliveries.csv --metric freight --group-by region --trend day --correlate units
```

The default report includes median, quartiles, repeated rows and example record numbers.
A selected metric restricts the numeric summary. Each comparison can be used alone with `--metric`.
Run `zw data schema deliveries.csv` to check names. Use ISO calendar days for `--trend`.
For stored XLSX values, the trend also accepts calendar-formatted serials in
1900 and 1904 workbooks. Time fractions contribute to the same calendar day.
Bare numbers, time-only cells and the fictitious 1900 leap day are excluded.
Formulas use cached values only. Formatted display mode requires ISO date text.
The original stored values remain available to grouping and correlation.

Each comparison counts missing and invalid metrics first, then missing and
invalid keys. Check the first ten excluded record numbers against the parsed
table. A missing metric and key in the same row count once for that comparison.

Groups follow first appearance. A maximum of 200 groups and 3,660 observed days is supported.
The chart shows up to the last 48 observed days. Direction compares the first and last daily means.
With `--correlate`, Pearson's linear coefficient (`coefficient`) and Spearman's rank coefficient (`rankCoefficient`) use the same complete pairs. Ties receive their average rank. Both are null for fewer than three pairs or a constant series. Check reported exclusions before interpreting either statistic. The calculations use accepted decimal quantities for centered products, linearly interpolated quartiles and the 1.5 IQR fences. A value exactly on a fence is included. JSON numbers still have finite precision.

## Read current and saved analysis results

`analyzeData`, `analyzePipedData` and `analyzeDocumentTable` return `DataAnalysisReport` (after awaiting asynchronous calls). Every current report includes `quality` and `distributions`. Use `DataAnalyzeResult` for earlier schema-v1 objects. Check for those fields before using them on a saved result. Missing statistics do not imply zero missing values or an empty distribution.

## Analyze a pipe and locate exceptions

`analyzePipedData` accepts an async iterable of strings or bytes. A character split across strings keeps its original value for grouping and exact selection. Invalid chunks or unpaired surrogates produce `DATA_READ_FAILED`. Send the original bytes when the source is a file.

```sh
zw doc tables readings.html --table 1 --raw | zw data analyze --stdin --metric value --trace
zw data analyze --stdin --format json --trace < readings.json
zw data analyze readings.xlsx --sheet Feb --metric value --trend day --trace --json
```

Use one file or `--stdin`. Pipe formats are CSV by default, TSV, JSON or JSON Lines (`--format jsonl`). The shared input bound is 20 MiB. For workbooks supply a file and use `--sheet`. A missing pipe or truncated quoted CSV record raises a read error. Retry with the complete input in the selected format.

`--trace` links examples to physical CSV, TSV or JSON Lines source lines, Excel rows and cells, zero-based JSON array positions or the JSON root. Locations are relative to the bytes received. Parsed records start at one after the header and exclude skipped blank rows. For example, a CSV record with a quoted newline can cover lines 2–3. The next record starts on line 4. The trace carries reasons and column names without copying cell contents. The analysis itself can contain group labels and statistics. Use aggregate counts for totals. Up to ten examples per category and column feed the trace, which shows up to 50 examples.

## Check workbook text before comparing identifiers

If `zw data sample readings.xlsx --json` reports `DATA_READ_FAILED` for workbook text, save a fresh XLSX copy or export the required sheet as UTF-8 CSV. Excel XML parts must use UTF-8 or UTF-16 with a byte order mark. An invalid byte sequence can turn two different identifiers into the same text.

Archive checks cover all `.xml` and `.rels` parts, including those outside the selected sheet, before listing or reading worksheets. The reader counts binary attachments toward the same size limit. UTF-16 conversion happens in memory and leaves the source unchanged. A decoding failure stops comparisons before the first JSON Lines record and cleaning before file creation.

## Multiple worksheet header rows

Use `zw data inspect trials.xlsx --sheet Trials --header-rows 2 --json` to see `headerGrid` and `columns`. If you start with one row, `mergedHeader` flags a possible shared heading. Verify the layout yourself. Use a positive `headerRows` in a file reader or on each XLSX input to `compareData`. The CLI uses `--against-header-rows` for the revision.

```ts
const file = 'trials.xlsx';
const selection = { sheet: 'Trials', headerRows: 2 };
const report = await analyzeData(file, {
  ...selection,
  metric: 'phase / end',
  groupBy: 'series',
  fillMerged: 'series',
  trace: true,
});
for (const item of report.trace?.items ?? []) {
  console.log(item.reason, formatSourceLocation(item.location));
}
```

Import `analyzeData` and `formatSourceLocation` from `@zaowu-labs/data`. A field trace identifies its physical cell even after blank rows and filters. Whole-record examples keep just the row. `cellAddress(row, column)` converts positive one-based coordinates to A1 notation.

Use literal labels for multi-row headings. Overlapping spans, covered values and a span crossing into the data prevent a projection. Cleaning exports one header row and preserves blank body cells. The 250,000-row limit counts the physical data height. The two-million-cell limit includes headers and internal gaps. A value, error or formula outside the parsed rectangle triggers `DATA_READ_FAILED`. Save a new copy with all records present and inspect it before retrying.

## Shared cells in worksheets and documents

```sh
zw data analyze trials.xlsx --metric score --group-by team --fill-merged team --trace
zw data compare prior.csv trials.xlsx --key team --key run --fill-merged team --strict
```

By default unweighted grouping reads the original cells. Check `mergedCells.unfilledGroup` if blank labels exclude observations. After verifying the source, choose one vertical group or filter label with `--fill-merged` and specify a separate metric. For a workbook in the library, pass `fillMerged` in analysis options or on the corresponding comparison input. For a document, give `analysisColumns(options)` to `projectTables` before calling `analyzeDocumentTable` on its projected grid. A flat grid alone cannot reconstruct the shared cells.

The report counts source data merges before filtering and shows the first position and the number of labels copied. Blank worksheet rows stay out of the records. A worksheet projection can add up to 2,000,000 characters. Split larger inputs at group boundaries or use shorter labels. An explicit metric, trend date, weight or correlation column needs an independent value per record. Resolve any merged measurements in a separate copy. A broad profile without an explicit metric describes stored cells and reports shared regions.

## Document tables

List numbered tables with `zw doc tables readings.pdf`, then run `zw data analyze readings.pdf --table 1 --metric value --group-by series --fill-merged series --trace`. The CLI can also read DOCX, HTML and Markdown tables. The library accepts a rectangular string grid and source coordinates via `analyzeDocumentTable`. Table rows include the header. Trace locations identify a column when available and a page in PDFs or a physical line in Markdown. Duplicate or empty headers require correction. The optional fill applies only to one vertically merged group or filter label. Ordinary blanks stay blank. Worksheet options and `--stdin` conflict with `--table`.

## Average batches of different sizes

```sh
zw data analyze batches.csv --metric score --weight samples --trend day --group-by bench --trace
```

For rows with a batch mean and a sample count, supply the count that contributed to each mean. A score of 80 over five samples and 10 over one gives a weighted mean of 68.33 and a row mean of 45. Positive decimal weights also work. With the package API, set `{ metric: 'score', weight: 'samples' }`. Use `--json` to retain both averages, the weight sum and exclusion counts.

Filters apply first. A row contributes when its metric is usable and its weight is positive. Missing, invalid, precision-losing, zero and negative weights have separate counts. Group and day keys are checked next. Use `--trace` to inspect locations. If no eligible pair remains, check the filter and the stored values. For Excel or document tables, use separate cells for weights and ensure worksheet formulas have cached values. Only an explicitly selected document label can be filled across a vertical merge.

Weights apply to means, daily changes, group shares and reversal checks. Counts always refer to input records. The ordinary numeric summary, standard deviation, quantiles and outliers still describe the selected input rows. Batch means alone cannot recover individual observations or their distribution. Run sequence and correlation analyses separately without weights.

## Compare endpoints and sequences

```sh
zw data analyze readings.csv --metric score --group-by bench --trend day
zw data analyze readings.csv --metric score --sequence --trace --json
zw data analyze readings.pdf --table 1 --borderless --metric score --trace
```

The first command compares the same two dates for every group. When both days have complete labels and matching groups, the report can reweight last-day group means with first-day observation shares. A reversal requires strictly opposed directions in all groups and in the aggregate. Missing labels or groups suppress the estimate. Counts show which groups contributed. These are descriptive comparisons.

With two or more observed days, `trend.change` measures the difference in daily means and the percentage from a positive starting mean. It also gives the elapsed calendar days, missing days within that interval and dates of the first high and low. Missing days are excluded. Days need at least one usable observation. Changes and ranks of daily means use decimal totals before rounding, so two displayed means may look equal even when one is higher. The CLI flags cases where subtracting the displayed endpoint means can give a different change, including for visible groups.

In a complete comparison, `trend.byGroup.effects.withinGroups` is the last-day mean at first-day group shares minus the first-day mean. `mix` is the actual last-day mean minus that reweighted mean. The two changes add to the overall difference before rounding. Different reference shares can yield different allocations. This breakdown describes observations and does not identify causes.

Sample standard deviation uses n−1. A single observation or an out-of-range result gives null. The optional lag-one autocorrelation uses adjacent values in parsed input order, centered by the whole-series mean and normalized by the total sum of squared deviations. Supply at least three varying observations. Gaps prevent a coefficient. Check `--trace` before repairing the source. Combining `--trend` and `--sequence` does not sort the input for autocorrelation.

For aligned text PDFs check `zw doc tables readings.pdf --borderless` first, then keep the same extraction options. `documentTable.inferred` marks an estimated grid. Validate it against the original page.

### Analyze a PDF across pages

Use `zw doc tables report.pdf` to verify which table numbers refer to the same series and units. Then run `zw data analyze report.pdf --table 2-4 --metric value --trace --json`. Selected tables must occupy consecutive pages and have the same unique nonempty headers. Use a single number if the range is rejected. `documentTable.segments` identifies the first record and row count from each page. Trace positions refer to original table coordinates, with the header in row one.

## Compare two versions

```sh
zw data compare before.csv after.csv --key id
zw data compare before.pdf readings.xlsx --table 2-4 --against-sheet April --key id --json
zw data compare draft.docx final.docx --table 1 --against-table 2 --key id --strict
```

Match records by a shared unique identifier or combination of columns. Inputs can be CSV, TSV, JSON, JSON Lines, XLSX, or tables from Markdown, HTML, DOCX and PDF. The first input uses `--sheet` or `--table`. The second uses `--against-sheet` or `--against-table`. For selected PDFs, `--borderless` enables alignment inference. Verify inferred cells before relying on differences.

Use `zw data compare old.json new.ndjson --key id --json-types --strict` to catch type changes in two JSON sources. This option distinguishes missing properties, nulls, empty strings, booleans, numbers, arrays and objects. It preserves numeric spelling and string whitespace. Object field order is ignored and array order matters. A numeric `7` and a string `"7"` are distinct keys. Use nonblank strings, numbers or booleans as keys. Duplicate object members and surrounding whitespace on top-level names cause an error before streaming. Omit `--json-types` for the default text comparison or to compare against other formats.

For a renamed identifier or measurement, pass `--map-column old=new` once per pair. For example, `zw data compare old.csv new.jsonl --key sample_id --map-column sample_id=run_id --map-column elapsed_ms=duration_ms`. Choose baseline names for keys and merged labels. The report includes both names in `columns.mapped`. Only the explicitly paired names and exact shared names match. Confirm that units and meanings agree. A mapped rename alone passes strict comparison.

Each side must have unique headers. An explicit mapping cannot displace a shared name left unmapped. To swap fields, state both pairs. If a pair fails, inspect both header lists and check the pair number in the error. The CLI requires one equals sign per pair. Library callers can use `{mapColumns: [{before: 'a=b', after: 'value'}]}` even for headers containing equals signs.

Repeat `--key` once per column. Every component must be present in every row. A comma is part of the header name. On duplicate identities the error points to both records without disclosing their values. Use `--fill-merged series` to project one explicitly merged vertical worksheet or document label in a composite key. Ordinary blanks stay blank. This option applies to each worksheet or document side, using the mapped name on the revision.

```sh
zw data compare examples/data/measurements-before.csv examples/docs/measurements.html --against-table 1 --key series --key day --fill-merged series
zw data analyze examples/docs/trials.html --table 1 --header-rows 2 --metric "phase / end" --group-by series --fill-merged series --trace
```

For multi-level document headings use `--header-rows 2` with `--table` on the baseline and `--against-header-rows 2` with `--against-table` on the revision. Choose the levels independently. Analysis uses `--header-rows`. Header names include the path from parent to leaf, such as `phase / end`. Physical row numbers include all header rows.

Library callers can pass a string or an ordered string array as the third argument to `compareData` and `comparisonRecords`. Single-column keys remain strings. With multiple keys the report and stream carry arrays of names or values in the requested order. Each preview component has its own 160-unit limit.

Comparison uses parsed text, including leading zeros and case. A change from `1` to `1.0` counts. Existing readers trim surrounding whitespace and map missing fields, blank cells and JSON nulls to empty text. Worksheet input uses stored values. A numeric cell formatted as `001` may only store `1`. Column and row order do not affect equality. Added and removed columns are reported separately. Only shared non-key columns contribute to the number of changed records and cells. Changing a key gives a removal and an addition.

Long changed cells can have identical preview prefixes. For `zw data compare old.csv new.csv --key id` look for the first changed character and the two differing excerpts. In JSON the optional `difference` field on a truncated cell has one-based `start`, `count` and up to 64 code points of original `text` per side. A span can include unchanged text between edits. Use `--jsonl` to read full cell values.

Choose unique, nonempty headers no longer than 256 UTF-16 units. On a blank or repeated key, inspect the reported source and record numbers. Examples include up to 10 records per category and five changed cells per record, with explicit flags when key or value excerpts exceed 160 UTF-16 units. Totals cover the complete supported inputs. `--strict` exits 1 on differences, with the report on stdout. Invalid input uses stderr. The command writes no files.

## Saved calculations and formula text

`zw data inspect readings.xlsx` reports the selected sheet's formula count, uncached formulas and saved errors, with up to three sample addresses per condition. Inspection, schema, analysis and sampling treat unavailable results as missing. A row containing only an error or uncached formula still counts as a record. The missing reading breaks adjacency for `--sequence`. Fully blank spacer rows are skipped. Evidence describes the whole selected sheet, even for a short sample. Recalculate and save to refresh stale cached values. Cleaning and ordinary comparison refuse to replace errors or missing results with empty strings.

```sh
zw data compare before.xlsx after.xlsx --sheet Run --against-sheet Run --key id --formulas
```

Use literal, unique keys and literal headers. This mode compares parsed formula expressions and treats their saved values as irrelevant. It can inspect a changed expression before recalculation. Literal cells still compare by stored text. A numeric zero is a valid result. A literal `=2+1` differs from a formula with the same characters. Formula ranges without an independent expression and nonformula errors are rejected. Moving a formula can change relative references and count as an edit. No expression is evaluated or checked for algebraic equivalence. Examples can reveal formula text. Check the report before sharing it.

## Inspect every difference

`zw data compare before.csv after.csv --key id --jsonl` yields full identifiers, every changed common cell and all parsed values of added and removed rows. Read the header order from `layout` on the first line and verify `counts` on the last. Both sources and all keys are validated first. A duplicate at the end fails before output. Formula mode can reveal expressions. Library callers can iterate `await comparisonRecords(left, right, key, options)`. The CLI adds version, command, status and strict results.

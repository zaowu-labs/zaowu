# Direct caller review and grouped document trends

## Target users and jobs

- A developer changes a call to an existing API. Find new compiler diagnostics even if the library stayed unchanged.
- An analyst needs a specific measurement table in a text PDF with no drawn cell borders. Let them check the inferred columns before accepting statistics.
- A reader sees a change in the overall daily mean. Show whether every comparable group moved the other way, which groups appeared or disappeared and whether the mix of observations changed.

## Golden path

```sh
zw dev review --worktree --impact --strict
zw doc tables checks.pdf --borderless --json
zw data analyze checks.pdf --borderless --table 1 --metric score --group-by bench --trend day --trace
```

## Behavior and scope

Impact review checks changed callers of local modules in addition to dependents of edited sources. Use the two pinned graphs and preserve the existing diagnostic subtraction, strict exit, evidence cap and missing-type safeguards. Distinguish a local caller edit from an upstream source in the human report. Exclude untouched legacy errors. Do not emit source literals, load application code or fetch types.

In PDF tables the default remains a closed grid. The explicit `--borderless` option enables a second pass on unassigned text, with a conservative preference for aligned left, right or center columns. Require repeated alignment, header and numeric support. Preserve table order by page and position, keep cell gaps empty, flag inferred tables, and keep page and table coordinates in direct analysis. Keep pages separate unless the reader explicitly selects a compatible range as described in [paged table selection](ZW_PYTHON_AND_PAGED_TABLES.md). Do not infer prose-only tables, cover pages or uncertain column boundaries. Reject this option on other formats and without `--table` for analysis.

With a metric, group and trend together, compare the first and last observed daily means. Include a separate breakdown by group for the same two days. Report observation counts and means, endpoint records without a group and groups present on only one day. Show a fixed-mix comparison at the first day's proportions for complete comparable endpoints, with no imputation. Flag a strict reversal only when at least two groups are present on both days with complete group information and every group moves opposite to the overall mean. Report descriptive evidence only. Preserve existing metrics, exclusions and source numbering. A single day is insufficient.

## Limits and validation

No new network access, writes, AI or OCR. Keep snapshot, grid, day and group budgets. Compare callers to a separate compiler run, document cells to source values, and trends to grouped calculations. Include controls for stable APIs, incomplete inputs, titles, body columns, missing cells, ties, uneven samples, sparse dates, malformed inputs and strict JSON output.

## Precision and ordered observations

Report sample standard deviation with the numeric distribution. A single observation or an unrepresentable result gets a null value. Keep the accepted decimal values through the moment calculations, with rounding to JS numbers at output. Use `zw data analyze checks.csv --metric score --sequence` only when parsed record order is meaningful. This opt-in report computes lag-one autocorrelation using the whole-series mean and sum of squared deviations. Count adjacent usable pairs. Do not sort, bridge excluded records, treat a date as an ordering instruction, or compute a coefficient for constant data or fewer than three records. Use the four constructed NIST NumAcc cases as independent references.

## Standard declarations in caller checks

For `--impact` and `--public-api` use each caller's declared standard libraries when comparing local diagnostics. Honor direct Node and DOM settings and supported reference directives. Resolve dependencies only within the selected snapshot and the CLI's bundled standard declarations. Preserve old diagnostic subtraction. A valid Node type guard should narrow an unknown value without a false assignment error. A change from `Buffer` to `Uint8Array` should identify a caller that relies on a Buffer method.

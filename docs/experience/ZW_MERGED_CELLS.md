# Reading shared cells in measurements and comparisons

## User and job

A maintainer receives grouped measurements in a document or an XLSX worksheet. They need the group average and want to match runs against a flat reference without editing either file.

## Golden path

```sh
zw data analyze trials.xlsx --metric score --group-by team --fill-merged team --trace
zw data compare prior.csv trials.xlsx --key team --key run --fill-merged team --strict
```

For two records with scores 10 and 30 and a shared team A, the explicit projection reports A with two records and mean 20. Keep ordinary blanks missing. A source with an empty physical worksheet row must keep that row out of the data and preserve subsequent sheet coordinates.

## Input and output

- Keep unweighted grouping on original cells by default. Explain when a shared group label may leave records out. Show the number of merged regions, the first source position and how many labels were actually repeated in human and structured output. Count regions before filtering. No values in merge evidence.
- Allow one explicit, uniquely named vertical label selected by `--where` or `--group-by` with a different explicit metric. A composite comparison key may project one of its components. Resolve renamed columns separately on both inputs. CSV and JSON sides stay unchanged.
- Keep inspection and raw extraction faithful to the original cells. Only an explicit projection repeats labels. Never expand measurements, dates, correlation columns or weights. Require separate values in those selected columns, even without weighting. Require unambiguous keys, filter columns and weighted group labels. Preserve the existing behavior of saved formula results.

## Errors and safety

Reject ambiguous horizontal selections, header merges extending into records, overlaps or hidden conflicting values in projected worksheet ranges. Include a source position and recovery action. Keep stdout empty on invalid requests including JSON Lines comparisons. No workbook writes, formula execution, network access or implicit workbook selection on pipes. Bound expansion before copying labels.

## Verification

Use temporary synthetic HTML, DOCX and XLSX inputs, offset worksheets, ordinary blanks, grouped headings, multi-key comparison, renamed columns and error paths. Verify against independently computed group totals, original coordinates, human output, JSON and JSON Lines contracts.

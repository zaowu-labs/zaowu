# Product Experience Spec for local review, reading and analysis

## 1. Summary

Make local decisions inspectable from a change, a passage or a data record.

## 2. Target user

Developers reviewing a patch and small teams reading reports or investigating exports.

## 3. Core job

Find behavior changes worth testing, locate the basis for a conclusion and identify the records behind unusual statistics.

## 4. Golden path

```sh
zw dev review --worktree
zw doc summary report.md --focus 交付 --points 3
zw doc search report.md 交付 --context 2
zw data analyze sales.csv --metric amount --group-by region
zw data analyze orders.csv --metric amount --trend date --correlate units
```

## 5. Command design

Keep existing verbs and output flags. Review needs no extra options. Focus filters excerpts by literal phrase. Points selects 1–10 excerpts, default 3. Context requests 1–5 adjacent extracted lines. Analysis uses exact column names. Grouping, chronological daily means and Pearson correlation can share one selected numeric metric.

## 6. Input rules

Use the existing bounded file readers, worksheet selection and Git scope. Pair edits within contiguous replacements. Exclude ambiguous pairs. Use valid ISO calendar days for time analysis and pairwise complete numeric values for correlation.

## 7. Output rules

Show what changed, a test to run and a line reference. Keep summary excerpts in reading order with extracted line numbers and sections when known. Return no excerpts on a focus miss. Show missing values, repeated records, median, quartiles, potential outlier records and sample counts. Use one-based data records after parsing, excluding the header and skipped rows. Retain existing JSON keys and version.

## 8. Safety rules

Read-only. Never execute the reviewed code or follow document links. No implicit writes. Avoid echoing changed source literals. Do not silently truncate groups or imply statistical significance.

## 9. AI behavior

Local analysis requires no provider, credentials or model calls. Existing optional review assistance retains its preview.

## 10. Error cases

Reject unknown headers, missing or nonnumeric metrics and invalid limits with a corrective example. Explain insufficient samples and constant series. Show excluded counts.

## 11. Help text

Expose each option and a practical example in command help.

## 12. Tests

Measure CLI JSON in isolated workspaces, including negative controls, ambiguous inputs, multilingual and binary formats, malformed options and extreme values. Verify human reports separately.

## 13. Documentation

Update command guides, schemas, changelog and a reproducible evaluation report.

## 14. Acceptance criteria

Run a frozen baseline, check localized findings and evidence against labeled expectations, report regressions by task ID and run the full repository gate. Keep timing informational.

## 15. Open questions

Track external field validation separately from repository tasks and controlled variations.

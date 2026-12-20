# Weighting batch measurements

## User task

A test report contains one average per batch and a column of sample counts. A maintainer needs to recover the mean per sample, check how it changed and find omitted inputs. Every row in [the batch example](../../examples/data/bench-batches.csv) summarizes records in [the detail file](../../examples/data/bench-series.csv).

```sh
zw data analyze examples/data/bench-batches.csv --metric score --weight samples --group-by bench --trend day --trace
```

The equally weighted batch averages rise from 45 to 55. The sample averages fall from 68⅓ to 31⅔. Show both directions. Both benches improve by 10. Report the change in their weight shares and the last-day estimate at first-day shares.

## Input and safety

- Use `--weight <column>` to select positive decimal weights. As with `--metric`, the last value wins if repeated. Require `--metric` and distinct weight, measurement and key roles. A count is appropriate when a row represents that many measurements with the reported mean. Never infer the weighting rule from a header.
- Support the existing local file, pipe, worksheet and document table paths. Apply `--where` first and retain original record coordinates. Refuse merged weight cells and unavailable worksheet weight values. Never expand a metric or weight via `--fill-merged`.
- Reject an unknown column or an empty eligible population with an actionable error. Keep autocorrelation and pair correlation as separate unweighted analyses. Reject combining `--sequence` or `--correlate` with weights. No code, network requests, model use or writes are needed.

## Results

- Keep ordinary statistics, distributions and quality on the selected rows. Clearly label their population. Add `weighted` with the metric, weight column, contributing record count, weight sum, weighted mean, equal-row mean on the same records, exclusions and up to ten original record numbers.
- Exclude each row once. Check missing and invalid metrics first. Distinguish missing, invalid, precision-losing, zero and negative weights before checking a group or day. `--trace` locates excluded weights without revealing cell contents.
- With weights, group and daily averages, changes, directions, share comparisons and reversal checks all use positive weights. Label each selection with its weight column. Keep counts in rows. Include an equal-row average, weight sum and daily endpoint direction for comparison. Exclude missing group labels from group means and suppress fixed-share estimates when endpoints cannot be matched.
- Compute products, totals, shares and comparisons before rounding. Avoid expanding rows or multiplying binary floating-point approximations. A weight total outside the numeric output range is null. If a nonzero weighted mean cannot be represented, ask for a rescaled input. Never silently replace unusable weights with one.
- Without `--weight` keep existing behavior and JSON keys. See [the JSON contract](../JSON_CONTRACTS.md).

## Acceptance

Compare the report with the expanded detail records, independent rational arithmetic and real CLI output. Exercise pipes, filtered groups, stored calendar dates, document tables, bad weights, precision extremes, label merges, empty inputs, human output, JSON and an installed build.

# Follow a status change through a release

## Task

A maintainer renames a literal status from `active` to `ready`. An unchanged consumer can silently skip an entire branch. A reader needs to find the old term in the guide without confusing it with `inactive`. An analyst needs to inspect the affected measurements and cite the same source rows. All steps use local files, read-only commands and no model.

```sh
zw dev review --worktree --impact --strict
zw doc search examples/docs/status.md active --whole-word --context 1
zw doc summary examples/docs/status.md --focus active --whole-word
zw data analyze examples/data/status.csv --where phase=active --metric ms --trace
```

## Review

Report new TypeScript comparisons between disjoint types and incompatible switch cases as `comparison` issues. Include the compiler code and one-based location, avoid source literals and prefer an actionable check of the allowed values. Keep existing diagnostics out of the new findings even when another member of the union changes. Exercise strict rejection, a repaired caller and a prior unreachable branch.

## Guide

`--whole-word` matches a literal term or phrase with no adjacent Unicode letter, mark, number, connector punctuation or join control. Keep case-insensitive normalization. Treat punctuation as a separator and underscores as part of a word. This is a character boundary rule. It does not segment continuous CJK prose. Apply it to wrapped phrases too. Keep the original text and line numbers. On summaries require `--focus`. Disclose the mode in human output and as `wholeWord: true` in JSON and the search stream header. Preserve the default substring behavior.

## Measurements

- Add repeatable `--where column=value` to `data analyze`. Split at the first equals sign. Compare trimmed, case-sensitive parsed text without number conversion. `--where phase=` selects missing values. Multiple values for one column are alternatives. Different columns must all match. Accept named headers from files, pipes and projected document tables.
- Validate the entire input before analysis, including excluded rows. Reject malformed conditions, unknown columns, unavailable XLSX filter values and empty selections with structured guidance. Never evaluate code or formulas. Display mode uses the displayed cell text. Accept up to 1,024 conditions. Headers containing an equals sign require the package API. Successful reports include the supplied values. Keep secrets out of command arguments.
- A filter on a vertically merged document label requires `--fill-merged` for that column and a separate `--metric`. This works without grouping. Reject ambiguous horizontal data spans. Apply the same opt-in to [vertical worksheet labels](ZW_MERGED_CELLS.md). Preserve ordinary blanks. With `examples/docs/trials.html --table 1 --header-rows 2 --metric "phase / end" --where series=A --fill-merged series` the expected average is 12 over rows 3 and 4.
- Return `filter` only for filtered reports. Include conditions, full and selected record counts and up to ten original record examples. With `--trace`, include their physical locations. Label full-sheet formula and error metadata separately. Compute quality, distributions, precision exclusions, comparisons and correlations on the selected population. Keep original record numbers and original day mappings everywhere. Do not bridge gaps in sequential analyses.
- The example selects four rows. Three numeric measurements average 12 ms. The rejected value belongs to source record 4 on physical line 5. A typo must produce advice without dumping data values.

## Acceptance

Exercise all three steps together in a disposable Git index. Verify the compiler locations, word matches, arithmetic and source coordinates independently. Include default behavior, zero results, invalid options, JSON, JSON Lines, repeated conditions, large input, different formats and installed packages. Do not read customer files.

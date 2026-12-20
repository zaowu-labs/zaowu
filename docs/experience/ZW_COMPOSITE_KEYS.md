# Match repeated entities across revisions

## User task

A maintainer comparing runs needs to pair each device with the same run across two reports. Neither field is unique on its own. Reports may reorder columns and records, carry labels in vertically merged document cells, or change the formulas behind saved spreadsheet results.

```sh
zw data compare examples/data/measurements-before.csv examples/docs/measurements.html --against-table 1 --key series --key day --fill-merged series
zw data compare before.xlsx after.xlsx --key device --key run --formulas --jsonl
```

## Contract

- Repeat `--key` to select an ordered list of distinct column names. The two flag syntaxes can be mixed. Commas and spaces inside a name are literal. The same names must exist on both sides. Every component must be nonempty and the tuple must be unique on each side. A change of identity is a removal and an addition.
- Compare exact parsed text. Preserve leading zeroes. Never join parts with an unescaped delimiter. Exclude every identity column when counting changed cells and retain source positions for both records. In formula mode every key component and header must be literal.
- A document table or worksheet may supply one explicitly chosen vertical label in a compound key via `--fill-merged`. Resolve the named key in each document and worksheet, honoring explicit column mappings. Never propagate values through ordinary blank cells or across tables. Disclose the projection in the source description. No implicit fill, formula execution, writes or remote processing.
- Show named pairs in human output. A single key keeps its string in all formats. For repeated keys, `key` is an ordered array of headers at the top level or stream start and an ordered array of values on examples and row records. Keep up to 160 UTF-16 units per example component without splitting surrogate pairs. Mark truncated keys and emit complete values in JSON Lines.
- Invalid input produces actionable structured errors with no partial stream. For collisions point to both physical records without including the data. For blank or missing components give the position in the key. Strict mode still reports valid differences on stdout and returns 1. Single-valued options elsewhere retain their existing behavior.

## Verification

Compare a reordered table with an independently indexed reference. Include embedded punctuation and line breaks, leading zeros, projection of vertical spans, ordinary blanks, duplicate and missing components, changed keys, expression-only changes, strict decisions, full streams, bounded previews and a packed installation.

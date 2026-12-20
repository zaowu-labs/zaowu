# Check a field migration

A maintainer changes a field name, publishes a Word guide and checks that an exported log still carries the same readings. Work locally, with a generated guide and two small files. All commands below are read-only.

## Review callers

Run `zw dev review --worktree --impact --strict --json` after changing a TypeScript interface. A broken indexed read such as `row['sample_id']` should identify the consumer, position, source and compiler diagnostic in `impact.issues`. Suppress unchanged baseline errors and repaired reads. Preserve the existing strict exit and diagnostic cap. Do not print source snippets or execute the project.

## Read the guide

`zw doc search guide.docx sample_id --context 1` and `zw doc summary guide.docx --focus sample_id` operate on the same visible text as `zw doc convert guide.docx --format text --raw`. Cite extracted text line numbers. Preserve literal punctuation, including underscores and brackets. Derive headings and hyperlinks from Word structure. Exclude deleted and moved-from content. Ignore link destinations for search while retaining accepted targets in `doc extract`. A Markdown export can escape punctuation and add table delimiters. Keep those additions out of the evidence.

## Compare the observations

`zw data compare old.csv new.jsonl --key sample_id --map-column sample_id=run_id --map-column elapsed_ms=duration_ms --strict --json`

- Repeat `--map-column OLD=NEW` once per approved correspondence. The CLI trims names and requires one equals sign. Use baseline names for `--key` and `--fill-merged`. Resolve all pairs simultaneously, including each part of a compound key. Do not guess names or convert units.
- Each source and target must exist on its indicated side, differ and occur in at most one pair per side. Reject a mapping that takes an otherwise shared header away from an unmapped column. Allow an explicit swap. Fail before emitting any records, without echoing row values.
- Pair remaining names exactly. Only unmatched headers are added or removed. A mapped rename alone is equivalent under this comparison. A changed measurement, a missing row or an unmatched column still fails `--strict` with exit 1 and a complete report.
- Show the correspondence in default output and in `columns.mapped` on the JSON report and JSON Lines start record. Use `before` and `after` for the original headers. Changed cells retain the baseline column name and both physical column numbers. Preserve both original layouts in JSON Lines. Keep previous output for calls without mappings.
- Missing primary keys, repeated keys, untrusted worksheet results and unconfirmed label projections retain existing errors. For a failed match, inspect both headers and correct the mapping.

## Acceptance

Run `corepack pnpm eval:workflows` after building. Check changed and repaired callers, literal Word text and a reordered log with one changed value. Use separate tests for rejected mappings, retained headers, formulas, composite identifiers, physical coordinates and both output modes.

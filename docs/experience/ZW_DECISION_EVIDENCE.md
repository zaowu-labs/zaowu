# Evidence for decisions in local workflows

## Who and why

A maintainer needs to notice when a previously required value can now be absent. A reader needs to recover the same wrapped phrase in a focused summary as in search. An analyst needs to know the size of a change and whether a shift in group shares explains the aggregate movement. All three workflows run locally on selected inputs with the existing size and access limits.

## Examples

```sh
zw dev review --worktree --impact --strict
zw doc summary examples/docs/wrapped.md --focus 发布日期
zw data analyze readings.csv --metric result --trend day --group-by source
```

## Expected behavior

- Report new TypeScript diagnostics for access and calls on possibly absent values, and missing returns in explicitly typed functions or getters. Include one-based positions, the diagnostic number, related changed files and a suggested check. Keep prior problems, incomplete imports, redaction, omitted counts and strict decisions consistent with other supported diagnostics.
- A focused summary should find a phrase crossing soft line breaks in Markdown, text and text-layer PDFs. Reuse the boundary rules of `doc search --join-lines`, including CJK joins. Preserve the original line breaks and inclusive range. Respect page breaks, headings, code, list starts and hard breaks. Keep ranking bounded, preserve single-line hits and avoid duplicate citations. A missing phrase remains an empty result. Other formats retain their current behavior.
- For `data analyze --trend` with two or more usable days, report change in metric units, percentage relative to a positive starting mean, calendar span, missing days and earliest peak and low dates. Use exact decimal sums and counts before rounding. Mark unrepresentable changes unavailable and give an explicit reason when a percentage is unavailable. Never fill missing days. Do not assert a change with only one day.
- With `--group-by`, use the same endpoints for all groups. Show group changes. When both endpoint populations are fully labelled and have the same groups, hold the first day's shares fixed to separate change within groups from the change due to shares. Compute the terms before rounding. Keep the existing reversal criterion and avoid causal claims.
- Keep existing commands, flags, keys and structured errors. New JSON evidence must be additive. Do not log input source code, invoke project plugins, execute formulas, write files, call a model or access business systems.

## Verification

Compare against tsc, independently extracted PDF text and rational arithmetic on generated inputs. Include changed and repaired contracts, missing labels, shifts in composition, near ties, large offsets, cancellation, extreme scales, calendar gaps, Unicode and structural controls. Run the command contracts, packaged CLI and ordinary workspace verification.

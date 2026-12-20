# Finding the change in a guard, a long paragraph and a table cell

## What the earlier build missed

Given one tracked TypeScript file, `zw dev review --worktree --strict --json` returned `strictPassed: true` with zero warnings for this replacement.

```diff
-export const allow = (x: number) => x >= 20 && x < 50;
+export const allow = (x: number) => x > 25 && x <= 49;
```

The updated review returns exit 1. The first location shows both kinds of change. Details count two boundary edits and two numeric limit edits. The machine report keeps separate findings at the same line. The [expression check](../../packages/dev/src/condition-changes.ts) only explains a uniquely paired expression when it understands every changed token. The [bounds check](../../packages/dev/src/comparison-limits.ts) skips an exact swap of two simple bounds on one name. Reordered function calls can have different effects and remain reviewable. This is a lexical check. Multiline expressions, variable renames, overloaded comparisons and runtime coercion still require code review.

Long table values originally showed identical prefixes with a truncation label. A real CLI run with the generated strings `0.59` and `0.95` embedded after a long shared prefix now shows `char 274 · "59" → "95"` in both the data and document reports. The excerpts describe only the differing characters. Check the full values to interpret the number or unit.

## How to read the evidence

The [shared comparison](../../packages/core/src/text-difference.ts) scans from both ends without making a character array. A single span can include unchanged text between edits. Offsets count Unicode code points. A displayed glyph can contain several code points. The [document reader](../../packages/doc/src/comparison-hunks.ts) adds evidence to an isolated long replacement while retaining the original complete lines. The [table preview](../../packages/data/src/compare.ts) preserves existing prefix fields. Use `zw data compare before.csv after.csv --key id --jsonl` for every changed cell in full.

## Reproduce

```sh
corepack pnpm build
corepack pnpm eval:workflows --json
python3 -B -S scripts/evaluation/difference_check.py
corepack pnpm verify
```

Four of the six new workflow checks failed on the earlier build. All six passed after the changes. The [independent check](../../scripts/evaluation/difference_check.py) uses only the Python standard library, Git and the built CLI. It derives expected rule sets from combinations of operators and source positions from separate token maps.

- Matched 1,716 line and rule pairs across 768 guards plus controls for unrelated edits, reordering, calls and incomplete expressions.
- Replayed 512 Unicode replacements with and without whitespace folding. JSON Lines and the collected reports agreed.
- Compared 50 truncated cell previews with complete multiline values from rows in reverse order.
- A separate local run on Node 26.13.1 with a 112 MiB V8 old-space setting located a single changed character at 950,001 in a 1,900,001-character line and at 4,200,001 in an 8,400,001-character cell. The setting covers part of the JavaScript heap. Total process memory can be larger.

All examples are local generated fixtures. These checks do not estimate production accuracy.

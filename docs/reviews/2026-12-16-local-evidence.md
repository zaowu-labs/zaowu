# Evidence for standalone edits, wrapped phrases and workbook calculations

The [experience spec](../experience/ZW_LOCAL_EVIDENCE.md) defines the behaviors. Inputs were generated files, repository changes and local language/runtime sources. No business files, external AI requests or customer repositories were used.

## Before and after

| Reproduction                                                         | Earlier result                                                                             | Verified result                                                                                             |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Assign a string to an exported number in a standalone TS file        | Zero consumers, no issues, strict passed                                                   | TS2322 with source location, zero consumers, standalone file counted separately, strict failed              |
| Search for `release window` across two lines in a Markdown paragraph | Zero matching lines                                                                        | `--join-lines` locates both lines and preserves the section and line breaks                                 |
| Compare `=2+1` and `=2-1` in worksheets without saved results        | Reported identical, strict passed                                                          | Ordinary comparison stops at the missing result. `--formulas` reports one cell change with both expressions |
| Inspect a worksheet containing `#NULL!` and `#REF!`                  | The first error became the string `null` and the second disappeared into the missing count | Both are identified by address, counted as errors and treated as unavailable for summaries                  |

The first three workflows were reproduced with the built CLI before editing. Nine new tests initially failed as expected. Review of the project itself then exposed a missing tuple annotation in the numerical reference cases. Lint caught a duplicated block in a new installation check. The compiler confirmed TS2451 at both declarations. The review now includes that diagnostic and a control for unrelated script globals. The duplicate was removed.

## Independent checks

- `scripts/evaluation/evidence_check.py` compares the built CLI with the TypeScript compiler on six source edits. Five diagnostics matched exactly by filename, line, column and code. A shifted prior error and a valid change produced no new issues.
- The same script uses ReportLab to write eight pages and pdfplumber to read each page independently. Eight three-line spans matched with and without surrounding context. Seven page boundaries were excluded. An additional local differential run compared 3,000 generated English and Chinese cases to an exhaustive substring check, matching 2,488 cross-line positions.
- Two openpyxl workbooks contained 32 uncached formulas, blank rows, reordered keys and shifted columns. The first run exposed shortened SheetJS arrays when the final column lacked a cache. The reader now uses the checked worksheet rectangle. Eight expression changes and all 16 physical row positions matched after the fix. A regression test writes a real empty numeric cache into worksheet XML.
- The separate comparison suite matched 36 directed format combinations, 576 positions and 252 changed cells. The stress set passed 64 seeded directed comparisons and two reversed tables of 250,000 rows. Row 250,001 was rejected.

## Verification scope

- The clean offline copy installed from the frozen lockfile and compiled from scratch. Its V8 run passed 1,046 Vitest cases across 87 files, with 95.26% line, 90.14% branch and 96.65% function coverage. The production audit reported zero exceptions.
- Node 20.19.0, 22.14.0 and 24.12.0 each passed all 1,046 Vitest cases, 15 Node tests, local evaluations, rich fixtures, the new independent evidence checks, 400 controlled cases and 300 repository history cases. The separately replayed 80 held-out cases belong to the controlled set.
- On Node 26.13.1 with pnpm 10.34.9, `corepack pnpm verify` passed. It covered 228 production TypeScript files, 43 command capability entries, contracts, 1,046 Vitest and 23 Node tests, lint, formatting, release checks and installation from local tarballs with pnpm.
- Node 22.14.0 and 26.13.1 each passed a fresh global-prefix installation and installed CLI checks for all 11 local tarballs using npm 11.20.0. Each run used a fresh temporary cache and prefix with process-local IPv4 preference, four npm sockets and a shorter retry delay. An earlier iteration timed out on Node 26. The latest cold installation succeeded without a proxy or machine-wide changes.
- A strict review of 353 accumulated changes covered 348 JS/TS sources, 298 consumers and 26 additional standalone checks, plus 33 Python calls with three skipped. Both the local and separately staged snapshots had zero new diagnostics and zero incomplete consumers.
- The working tree admitted 205 untracked sources or project files and listed 31 other paths by name. It returned exit 1 for 215 warnings, comprising 161 large hunks, one dependency reminder, one untracked-files reminder and 52 execution or mutation warnings. The staged copy returned 219 warnings including 166 large hunks and no untracked reminder. Among the 52 operation warnings, 49 were tests or verification scripts. The three runtime locations were the create-only file publisher, local Swift recognition and confirmed plugin removal. The project index was not changed.

## Reproduce

```sh
corepack pnpm verify
corepack pnpm audit:prod
corepack pnpm --silent zw doc search examples/docs/wrapped.md 发布日期 --join-lines --context 1
corepack pnpm --silent zw dev review --worktree --impact --include-untracked --strict --json
node scripts/evaluate-tasks.mjs --history
python3 -B scripts/evaluation/evidence_check.py
python3 -B scripts/evaluation/comparison_check.py --stress
```

The Python runs used 3.12 with python-docx, openpyxl, pdfplumber, ReportLab, NumPy and pandas. These scripts import the reference helpers. They are separate from the default CLI runtime and verification command. Impact review needs local changes. It can return 1 with a completed report on stdout.

## Limits

The checks compare selected diagnostics, physical spans and parsed expressions. They cannot prove arbitrary program behavior, infer every PDF reading order, refresh stale cached values or establish formula equivalence. The CLI never recalculates formulas. Expression comparison requires literal headers and keys. Array formulas without independent expressions are rejected. Sharing a formula-mode report can disclose expression text. Repeated test runs do not establish production accuracy or a market ranking.

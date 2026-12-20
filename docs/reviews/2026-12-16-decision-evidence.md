# Checking caller errors, document citations and trends

This round used generated files and local repository history. No customer material, business systems or hosted model calls were involved. All measurements below are for this checkout on macOS.

## Reproductions and checks

- Changing a required label to nullable and a function to optional previously passed strict review despite TS18047 and TS2722. The new impact checks also cover missing returns. The independent tsc run matched seven new positions, four guarded expressions, a shifted existing diagnostic and a clean repair. The report excludes the source identifier.
- A search for 发布日期 in `examples/docs/wrapped.md` found a phrase that focused summary missed. Both now cite lines 3–4 with the original newline. On an eight-page generated PDF, both matched the three-line spans from pdfplumber on every page and excluded all seven joins across pages. Summary still ranks excerpts. Search returns all matches within its documented bounds.
- A daily mean increasing by 0.5 near 2^53 used to appear flat. Reweighting rounded group means could also lose a residual of 0.25. Changes, ordering and group effects now use integer ratios. An additional case just above a binary midpoint showed that 40 decimal guard digits could still misround the displayed mean. The shared conversion now checks the exact remainder and resolves ties to even. A follow-up terminal check also exposed a displayed gap of 1 for a change of 0.5. The CLI explains the rounding when the discrepancy is visible in either the aggregate or a displayed group.
- Python Fraction agreed on all 58 trend cases with 532 groups. The conversion check compared 14,336 binary64 results bit for bit. On all four runtimes the combined stress case checks 250,000 rows, every one of 3,660 days and all 200 groups, then verifies the two separate limit errors. The fixed-share breakdown is descriptive. It cannot establish why a group changed.

## Regression coverage

- Node 26.13.1 with pnpm 10.34.9 passed `corepack pnpm verify`, including the 233-file production structure check, 43 command capability checks, JSON contracts, 1,091 Vitest cases, 23 Node tests and installation of the local tarballs. The production dependency audit passed without exceptions.
- A temporary copy installed from the frozen lockfile offline and passed a forced TypeScript build. Node 20.19.0, 22.14.0 and 24.12.0 each passed all 1,091 Vitest cases, 15 Node tests, the local evaluation, rich fixtures and independent evidence checks. Coverage on Node 22 reached 95.36% of lines and 90.41% of branches. Temporary npm 11.20.0 prefixes on Node 22 and 26 installed and exercised all 11 tarballs.
- All four runtimes passed 400 controlled tasks and 300 history cases. The 80 separately checked held-out cases belong to the 400. The controlled review task counts are location checks within 20 calls. These measurements do not establish market rank or performance on unseen projects.
- Additional local checks compared 34 Git changes with 7,199 file observations, 192 Python calls, 36 ordered format pairs, 64 generated CSV/JSON pairs in both directions and 12 ripgrep queries with context. The stream check verified every change in two reversed 250,000-record tables and 500,000 hits under a 96 MiB V8 old-space limit.

## Review of the accumulated changes

Strict review returned exit 1 for both 370-path snapshots. The working tree had 224 warnings. A matching copy staged only in a temporary clone had 230. Neither reported new supported caller diagnostics or incomplete consumers across 354 JS/TS files, 308 consumers and 26 standalone checks. Python analysis checked 50 calls and skipped eight. The working tree analysis included 213 untracked files and listed another 37 by name.

| Scope                 | Large hunks | File operations | Processes | Dependency metadata | Untracked |
| --------------------- | ----------: | --------------: | --------: | ------------------: | --------: |
| Working tree          |         169 |              41 |        12 |                   1 |         1 |
| Temporary staged copy |         176 |              41 |        12 |                   1 |         0 |

No warning was disabled. The three production operation warnings point to create-only file publication, confirmed local OCR and confirmed plugin manifest removal. The remaining write and process reminders are in tests and verification scripts.

## Reproduce

Run from the repository root after installing workspace dependencies. The decision checks use Python's standard library, Git, the built CLI and the workspace TypeScript compiler. CI schedules them on Ubuntu with Node 24. The hosted job has not been run as part of this local review. The PDF, document and workbook comparisons also use python-docx, openpyxl, ReportLab, pdfplumber, NumPy and pandas. The stream check needs ripgrep.

```sh
corepack pnpm verify
corepack pnpm audit:prod
node scripts/evaluate-tasks.mjs --held-out
node scripts/evaluate-tasks.mjs --history
python3 -B scripts/evaluation/decision_check.py --stress
python3 -B scripts/evaluation/evidence_check.py
python3 -B scripts/evaluation/reference_check.py
python3 -B scripts/evaluation/comparison_check.py --stress
python3 -B scripts/evaluation/stream_check.py --stress
node packages/cli/dist/index.js dev review --worktree --include-untracked --impact --strict --json
```

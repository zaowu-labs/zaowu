# Branch review and document analysis checks, 2026-12-16

## What changed

This local development snapshot builds on the [earlier comparison](2026-12-16-workflow-comparison.md). It uses generated data and the repository's own Git history. No business records, production provider calls or release were involved.

- A clean checkout previously supplied no staged patch. The new `--base` mode pins a common ancestor and committed HEAD and uses the same IDs for the patch and caller analysis. The comparison follows Git's [three-dot diff semantics](https://git-scm.com/docs/git-diff) and uses [revision verification](https://git-scm.com/docs/git-rev-parse). An ambiguous branch or tag requires a qualified name. An unavailable ancestor produces an actionable failure.
- In a merged PDF fixture a continuation row could lose its first cell and shift its date into the group column. The grid reader keeps a rectangular span before assigning text. The selected PDF.js version already existed in the lockfile. The document package now declares it directly and isolates its drawing operators from the grid algorithm.
- A CSV line number refers to the generated stream. Direct table analysis preserves the original page or Markdown line and row and column when known. On the HTML example the exception at CSV line 6 maps to table 1, row 5, column 3. A quoted newline accounts for the difference.
- A Git command written as a sample patch inside a test assertion triggered a high-priority warning. The rule now distinguishes a literal diff example from an executable call. Regression tests include both kinds in the same hunk.

## Results

| Check                        | Evidence                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository history           | Compared 34 first-parent ancestors to `27fd7807`. Every file list and each pair of aggregate line counts matched a separate zero-delimited Git numstat read. There were 7,199 file observations across overlapping comparisons.                                                                                                                                                                           |
| Clean and dirty scopes       | The 12 incompatible and 12 compatible caller cases produced matching results in worktree and committed review, including eight workspace imports. All 12 expected issues appeared with no extra issues. A second fixture checked a diverged history, detached HEAD and unrelated changes.                                                                                                                 |
| Tables                       | Markdown, HTML, DOCX and PDF reported the same group average 5 for two observations and located the invalid third record. The PDF example is on page 2 after a borderless cover.                                                                                                                                                                                                                          |
| Independent document readers | ReportLab generated two tables per page at four scales. All 96 cells matched both input values and [pdfplumber](https://github.com/jsvine/pdfplumber). Eight merge spans matched the generator. A separate filled-rule PDF added four source-checked cells. Python-generated HTML and DOCX contributed 40 cells. Direct and piped results matched for quality, groups, distributions and numeric columns. |
| Numerical and OCR checks     | 128 generated workbooks passed the local checks. Separate openpyxl, NumPy and pandas comparisons covered 288 rows, 50 means, two correlations and the Excel date systems. The local macOS Vision task read two generated pages.                                                                                                                                                                           |
| Evaluation suites            | 400 controlled tasks including 80 held-out tasks, plus 300 history replay tasks. Every assertion passed. The replay cases share repository inputs and the held-out subset is included in the 400.                                                                                                                                                                                                         |
| Architecture and tests       | The source check covered 202 production TypeScript files. 927 Vitest tests passed in 79 files along with 23 Node tests. V8 measured 95.14% lines, 89.79% branches and 96.59% functions. Line coverage reached 96.25% in dev, 92.70% in doc and 98.24% in data.                                                                                                                                            |
| Node compatibility           | Node 20.19.0, 22.14.0 and 24.12.0 each passed 927 Vitest and 23 Node tests, both CLI evaluation suites, local history replay and rich fixtures. Each also produced the same cell trace with an offline production-only install that skipped optional dependencies.                                                                                                                                        |
| Packages                     | The full verification suite passed on macOS arm64, Node 26.13.1 and pnpm 10.34.9. A separate offline frozen install, forced rebuild and temporary npm 11.20.0 prefix installation passed. The production audit policy accepted zero exceptions.                                                                                                                                                           |

## Whole working snapshot

The existing working tree contains new, untracked modules. A separate local copy staged all nonignored sources for a consistent full check. The original index remained empty. The snapshot contained 311 JS/TS files, 12 manifests and 12 project configurations. The analysis checked 264 affected files with no new supported caller errors and no incomplete consumers.

Strict review still exited 1. It flagged 137 large hunks, 30 file mutation signals, nine subprocess signals and one dependency metadata change. These are review prompts across the accumulated working tree. The test-literal Git warning was gone. The size and operation checks remain enabled. Counts refer to the implementation before adding this report.

## Reproduction

```sh
corepack pnpm verify
corepack pnpm test:coverage
corepack pnpm verify:pack-install:npm
corepack pnpm audit:prod
node scripts/evaluate-tasks.mjs --held-out
node scripts/evaluate-tasks.mjs --history
python3 scripts/evaluation/reference_check.py
corepack pnpm --silent zw dev review --base HEAD~1 --impact --json
corepack pnpm --silent zw data analyze examples/docs/measurements.html --table 1 --metric value --group-by series --fill-merged series --trace
```

The optional Python reference run needs python-docx, openpyxl, pandas, NumPy, lxml, ReportLab and pdfplumber. History checks require local commits. Numbered document tables require unique named headers for direct analysis. Borderless, scanned, skewed or fragmented tables require inspection. No cross-page stitching is attempted. The caller check is bounded to 400 eligible files and 8 MiB per snapshot. These checks measure reproducibility on scoped inputs. They do not establish a market ranking or production accuracy.

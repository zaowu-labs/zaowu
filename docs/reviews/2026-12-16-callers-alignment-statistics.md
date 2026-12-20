# Edited callers, aligned tables and measurement statistics

## Scope

Local development work after the [branch and document checks](2026-12-16-branch-document-checks.md). The checks use local Git history, generated projects, generated measurements and public constructed statistics references. No business data, provider calls or publication. The [experience specification](../experience/ZW_CALLERS_AND_GROUP_TRENDS.md) defines the behaviors and failure cases.

## Reproduced failures

- Changing a call from a number to a string while leaving the callee untouched returned success under `--worktree --impact --strict` with zero checked consumers. The updated review returned 1 with TS2345 at `user.ts:2:31` and kept the report on stdout. A separate TypeScript [no-emit](https://www.typescriptlang.org/tsconfig/noEmit.html) run confirmed locations for both caller-only and API-only changes. Both checks use TypeScript. They validate selection and subtraction of earlier diagnostics.
- A syntax error in the baseline initially made a clean repair fail strict review. Clean repairs now clear that restriction. A remaining type diagnostic whose prior status is unverifiable still prevents a clean result. Newly mistyped local import paths are distinguished from existing errors and external type packages.
- A ruled-only reader returned zero tables for a PDF containing 12 aligned measurements. Opt-in alignment uses remaining text runs after allocating ruled grids. It validates headings, stable left, right or center positions and numerical support before assigning a table number. The [pdfplumber extraction strategies](https://github.com/jsvine/pdfplumber) informed the comparison. Borderless expected cells came from the generating rows.
- In the [bench example](../../examples/data/bench-series.csv), each group's mean rose by 10 and the aggregate fell from 68.33 to 31.67. The first day's group shares imply a last-day mean of 78.33. This is a hypothetical reweighting. It is shown separately from the observed means. A [pandas grouped calculation](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.groupby.html) and NumPy weighted average independently reproduced the comparison on complete endpoint data.
- Two constructed datasets initially produced means of 1000000.2000000001 and 10000000.200000001. Decimal accumulation now retains the original input coefficients before converting results to numbers.

## Public numerical reference

The four generated [NIST StRD univariate cases](https://www.itl.nist.gov/div898/strd/univ/backgroundinfo.html) contain 3,006 observations. The first run used the numeric columns of the official files. The [offline check](../../scripts/evaluation/numacc.mjs) independently reconstructs those columns, verifies SHA-256 of the whitespace-normalized observations, invokes the built CLI and compares each JSON number with its reference by equality.

| Reference                                                             | Count |       Mean | Sample SD | Lag-one autocorrelation | Matched |
| --------------------------------------------------------------------- | ----: | ---------: | --------: | ----------------------: | ------: |
| [NumAcc1](https://www.itl.nist.gov/div898/strd/univ/data/NumAcc1.dat) |     3 |   10000002 |         1 |                    −0.5 |     3/3 |
| [NumAcc2](https://www.itl.nist.gov/div898/strd/univ/data/NumAcc2.dat) |  1001 |        1.2 |       0.1 |                  −0.999 |     3/3 |
| [NumAcc3](https://www.itl.nist.gov/div898/strd/univ/data/NumAcc3.dat) |  1001 |  1000000.2 |       0.1 |                  −0.999 |     3/3 |
| [NumAcc4](https://www.itl.nist.gov/div898/strd/univ/data/NumAcc4.dat) |  1001 | 10000000.2 |       0.1 |                  −0.999 |     3/3 |

The additional Python check used 100-digit Decimal arithmetic for 24 signed sequences with offsets and powers from −250 to 200. Mean and sample deviation were compared at relative tolerance 1e−15. The lag-one check also allowed absolute error 1e−16. All passed. These references test the three reported statistics within their stated input domain.

## Additional evidence

- Independent ReportLab generation yielded 576 matching cells across nine inferred PDF tables at three scales and three alignments. A two-column prose page yielded no table. The fixture includes missing keys, missing values, an invalid numeric observation and a trace to page 5. The ruled grids, DOCX, HTML and workbook checks also passed.
- The same 24 upstream caller cases matched in worktree and committed review. A separate 34-ancestor Git comparison checked 7,199 file observations. The controlled tasks passed 400/400 including the 80 held-out cases. Repository history replay passed 300/300. Overlapping inputs are counted only within each suite.
- The 250,000-row CSV probe used 25 dates, 80 labels and a repeating decimal pattern. On one macOS arm64 Node 26.13.1 run, the combined sequence, grouping, trend and trace command took 1.19 s wall time with 306,872,320 bytes maximum resident set as reported by `/usr/bin/time -l`. This is an observation for a single input.
- A frozen offline installation and forced build passed. V8 measured 95.10% lines, 89.89% branches and 96.57% functions in the isolated checkout. The packaged CLI passed a temporary npm 11.20.0 prefix installation. Node 20.19.0, 22.14.0 and 24.12.0 each passed 942 Vitest and 23 Node tests, local checks, task evaluation, history replay and rich fixtures.
- The first Node 26 full verification overlapped coverage and the version matrix. Two first-run tests and an XLSX test timed out at five seconds. All 200 tests in those three files passed on a focused retry. Timeout thresholds were unchanged. The separate full `corepack pnpm verify` rerun passed on Node 26.13.1 with pnpm 10.34.9. All 942 Vitest tests in 81 files, 23 Node tests and the pnpm package installation passed. The production dependency audit accepted zero exceptions.

## Whole-tree review

The structure check covered 207 production TypeScript files. A temporary isolated copy included untracked work without changing the original index. For the accumulated changes since `27fd780`, the impact check covered 319 source files, 12 manifests, 12 project configurations and 271 affected files, including two direct checks. No supported new caller diagnostics or incomplete callers were reported. Strict review exited 1 with 184 warnings. These comprise 143 large hunks, 31 file mutation signals, nine subprocess signals and one dependency metadata change. The warnings are retained for review.

## Reproduce

```sh
corepack pnpm verify
corepack pnpm test:coverage
corepack pnpm verify:pack-install:npm
corepack pnpm audit:prod
node scripts/evaluate-tasks.mjs --held-out
node scripts/evaluate-tasks.mjs --history
python3 scripts/evaluation/reference_check.py
corepack pnpm --silent zw data analyze examples/data/bench-series.csv --metric score --group-by bench --trend day
```

The optional Python checks need ReportLab, pdfplumber, python-docx, openpyxl, pandas, lxml and NumPy. The reference code does not download datasets at runtime. Multi-line unruled cells, ambiguous column boundaries and scanned pages require manual inspection. External types and inherited project settings remain outside the bounded review. No cross-product ranking, live deployment, Windows or Linux run is established by these checks.

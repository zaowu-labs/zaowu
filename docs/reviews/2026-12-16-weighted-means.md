# Reviewing a change in batch averages

## Decision

Are scores rising or falling across individual samples? The [four batches](../../examples/data/bench-batches.csv) summarize [twelve observations](../../examples/data/bench-series.csv). The first day has five fast samples and one slow sample. The last day has one fast sample and five slow samples.

| Population                            | First day | Last day | Difference |
| ------------------------------------- | --------: | -------: | ---------: |
| One vote per batch                    |        45 |       55 |        +10 |
| Weighted by sample count              |     68.33 |    31.67 |     −36.67 |
| Original observations                 |     68.33 |    31.67 |     −36.67 |
| First-day sample shares held constant |     68.33 |    78.33 |        +10 |

Each group gained ten points. The shift in sample shares accounts for −46.67 points using the first day as reference. Differences use the full precision of the inputs. This comparison describes the samples and cannot explain what caused the change.

## Reproduction

```sh
corepack pnpm build
node packages/cli/dist/index.js data analyze examples/data/bench-series.csv --metric score --group-by bench --trend day
node packages/cli/dist/index.js data analyze examples/data/bench-batches.csv --metric score --weight samples --group-by bench --trend day
node scripts/evaluate-workflows.mjs
python3 -B scripts/evaluation/weighted_check.py --stress
python3 -B scripts/evaluation/weighted_documents.py
```

The final command uses an optional environment with openpyxl, python-docx, ReportLab and pdfplumber. The numerical cross-check uses only the Python standard library.

## Evidence

- The expanded CLI workflow suite passed 35 of 38 checks on the earlier build and 38 of 38 after implementation. The earlier build lacked the weight option. The added tasks cover ordinary means, recovering the individual mean, tracing an excluded weight after filtering and rejecting an unusable population. The ordinary mean check passed on both builds.
- [The independent reference](../../scripts/evaluation/weighted_check.py) checked 36 generated cases against exact fractions across CSV, TSV, JSON and JSON Lines. Integer weights also allowed direct comparison with 1,361 expanded observations. A stress case checked 250,000 rows, 3,660 daily results and first-day shares for 200 groups.
- [Generated document tests](../../scripts/evaluation/weighted_documents.py) exercised both Excel date systems on a second sheet starting at C4. The excluded weight was on row 10. The Word table pointed to row 7, column 4. In the two-page PDF, the excluded weight was on page 2 in table 2, row 4, column 4. A merged weight was rejected in both Excel and Word.
- In a separate trace regression, ten zero weights exhausted the comparison's record examples and hid the following missing group and date. Independent sampling keeps both key failures, subject to the report's overall 50-example limit. The same check covers precision losses following invalid metrics.

## What the evaluator exposed in code review

Moving the shared helper into [cli_runner.py](../../scripts/evaluation/cli_runner.py) lets the numerical tests run with only the standard library. Document checks can run without pandas or NumPy. It also exposed a missed call. A script invoked from a subdirectory imported its neighbor by name. Adding a required keyword to that neighbor incorrectly passed strict review.

With that failure and its repair added to the workflow suite, the build with weighted means passed 39 of 40 checks. The [script lookup change](../../packages/dev/src/python-modules.ts) brought it to 40 of 40. [The Python reference](../../scripts/evaluation/forwarding_check.py) independently checked four same-name imports with Python's file finder in isolated script directories. Both staged and worktree reviews found the three broken calls and accepted the control. The reviewed Python modules were never executed. See [the lookup scope](../experience/ZW_PYTHON_ARGUMENTS.md#standalone-scripts).

These tests use local, reproducible inputs. They do not measure accuracy on private business records or establish a competitive ranking. The [experience specification](../experience/ZW_WEIGHTED_MEANS.md) defines the supported population and boundaries.

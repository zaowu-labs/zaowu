# Review priorities and complete results, 2026-12-16

Tested locally on macOS arm64 against the working tree based on `27fd780`. Inputs came from this repository, its Git history and generated fixtures. No customer data or live model calls were used.

## Findings

| Task                                      | Reproduction                                                                                                                       | Verified outcome                                                                                                                                                                                                                                                                          |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Locate runtime changes in a large review  | Replay the same 353-path snapshot before and after the presentation change with `--worktree --impact --include-untracked --strict` | The Swift invocation moved from line 46 to 11 and the file publisher from 59 to 12. Plugin removal appeared on line 13 after being absent from the bounded output. The 215-warning count moved from line 136 to 9. Both strict JSON reports were identical byte for byte (171,557 bytes). |
| Follow a match near the end of a document | Search the 215-line Chinese guide for `表格` with five context lines                                                               | Independent checking exposed a spurious line 216. Summary and search now agree on 215. LF, CR and CRLF tests include no terminator, one terminator and a genuine final blank line.                                                                                                        |
| Reconcile more than ten changes           | Reverse 250,000 identifiers, reorder the columns and change each value                                                             | Every JSON Lines identifier, value, column, row, physical location and the final totals matched the independent calculation. The body alone was 72,611,170 bytes. Ordinary JSON still contains ten examples.                                                                              |
| Consume a large search safely             | Read 500,000 matches with a 96 MiB V8 old-space limit, then close a second pipe after its header                                   | All 500,000 records passed in order. The second process exited 1 without a stack trace. A separate local check limiting only the child process's output file to 2,048 bytes yielded `OUTPUT_WRITE_FAILED` without a summary.                                                              |

The first comparison used an archived working tree in a temporary local clone. The exact uncommitted snapshot is not a fixture. The repeatable Git tests in `workflow-pipeline.test.ts` mix test changes with application changes, include a real TS2322 and check a changed Python boundary. An initial priority filter hid conditions along with generic size reminders. The corrected overview selects warnings with an actual line location.

## Independent checks

- `stream_check.py --stress` checked 12 query and window pairs against ripgrep 16.0.0 on four repository documents. The final inputs gave 156 hits and 799 lines including context, counted across windows. The comparison covers literal queries common to both tools. It does not equate their Unicode normalization or wrapping semantics.
- `evidence_check.py` compared diagnostics with tsc and page spans with pdfplumber. It used openpyxl to check uncached expressions and added and removed formula rows in offset worksheets.
- `comparison_check.py --stress` checked 36 ordered CSV, TSV, JSON, XLSX, DOCX and PDF pairs through both reporting paths, including 576 positions and 252 changed cells. It also exercised 64 seeded ordinary comparisons and the 250,001-row rejection.
- `reference_check.py` covered 34 local Git comparisons with 7,199 file observations, 192 Python call bindings, generated document tables, worksheet dates, decimal statistics and correlations.
- A one-off comparison against the pre-change build used 500 generated searches with 3,020 hits and 200 generated table pairs. Only the spurious final context line differed, in 128 searches. All ordinary table reports matched.

## Verification

On Node 26.13.1 and pnpm 10.34.9 the full verification passed, including 231 production TypeScript files, 43 capability entries, 1,072 Vitest cases and 23 Node tests. A frozen offline installation and a forced TypeScript build passed in a temporary copy. Coverage there reached 95.28% of lines and 90.21% of branches. The production dependency audit passed without exceptions.

Node 20.19.0, 22.14.0 and 24.12.0 each passed the 1,072 Vitest cases, 15 Node tests, local evaluations, rich fixtures and stream checks. An earlier Node 20 pass exposed the trailing line difference after editing the guide. A subsequent test caught the stale expected count of four for a three-line sample. Both were corrected before the final runs. All four versions passed 400 controlled tasks and 300 repository-history tasks. The 80 held-out cases belong to the 400. Temporary npm 11.20.0 prefixes on Node 22 and 26 installed and exercised all 11 local tarballs.

## Self-review of the accumulated work

The 365-path worktree and a matching snapshot staged only in a temporary clone both returned exit 1. No warning was waived. The local checks covered 352 JS/TS sources, 305 consumers, 27 standalone checks and 35 Python calls with three calls skipped. There were zero new supported diagnostics and zero incomplete consumers.

| Scope                                      | Large hunks | Write or process warnings | Dependency reminder | Untracked reminder | Total |
| ------------------------------------------ | ----------: | ------------------------: | ------------------: | -----------------: | ----: |
| Working tree with eligible untracked files |         167 |                        53 |                   1 |                  1 |   222 |
| Temporary staged copy                      |         174 |                        53 |                   1 |                  0 |   228 |

The worktree review read 210 untracked sources or project files and listed 35 paths by name. Of the 53 operation warnings, 26 were in tests, 24 in checks or evaluations and three in runtime code. The runtime sites were the create-only publisher in `core/fs`, the confirmed local Swift invocation in `doc/scan` and the confirmed manifest removal in `plugin/remove`. These warnings still require judgment. No project files were staged by this check.

## Reproduce

```sh
corepack pnpm verify
corepack pnpm audit:prod
corepack pnpm test:coverage
node scripts/evaluate-tasks.mjs --held-out
node scripts/evaluate-tasks.mjs --history
python3 -B scripts/evaluation/stream_check.py --stress
python3 -B scripts/evaluation/evidence_check.py
python3 -B scripts/evaluation/comparison_check.py --stress
python3 -B scripts/evaluation/reference_check.py
```

Run from a full checkout with a built CLI. The stream check uses Python and ripgrep. The other independent scripts also use python-docx, openpyxl, ReportLab, pdfplumber, NumPy and pandas. No extra runtime dependency was added.

Source limits and in-memory parsing still apply. A single wide record can exceed a normal batch. The old-space limit is not a total memory measurement. See the [stream contract](../JSON_CONTRACTS.md#json-lines) for consumer checks. Local verification does not establish production accuracy or a market ranking.

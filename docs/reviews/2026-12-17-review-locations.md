# Local review of repeated operations

## Fixed comparison

The input was a local copy of 554 changed files against `27fd780`, with 52,501 additions and 13,778 deletions staged before the review changes. Both CLIs read the same index. The baseline is the previous working build. This measures evidence retained by the report on one source tree. It cannot establish precision or recall on other projects.

| Check                            | Previous build | Updated build | Updated with `--public-api` |
| -------------------------------- | -------------: | ------------: | --------------------------: |
| Lines reporting a process call   |             15 |            30 |                          30 |
| Lines reporting a file operation |             59 |           389 |                         396 |
| Strict warnings                  |            346 |           349 |                         351 |

Every old line was retained. There were no omissions at the 50-line limit. The seven locations added by inspecting imports outside the patch were one link, four temporary directories and two directory creations. The largest group of matching lines was in tests and fixtures (292), followed by scripts and workflows (128) and other paths (6). A line can count for two rules. The tests and scripts remain in the strict count.

With `--public-api` the human report went from 192 to 173 lines. It groups 29 compatibility findings by guidance and identifies 23 distinct entry and export pairs. The [migration notes](2026-12-17-public-contracts-and-streams.md#upgrading-from-commit-27fd780) still apply. The comparison found no new caller errors or incomplete callers. The strict exit code was 1 in both builds.

## Reproducible checks

Run `corepack pnpm build` followed by `corepack pnpm eval:workflows --json`. The [call site scenarios](../../scripts/evaluation/call-sites.mjs) use a temporary repository. The previous build missed four of five operations in one new check and both distant aliases in another. It passed 58 of 60 checks. The updated build passed 60 of 60, including 26 development, 14 document and 20 data checks. These are controlled cases using generated inputs.

In a separate tracked file with imports outside the patch, `zw dev review --worktree --impact --strict --json` changed from exit 0 with no warnings to exit 1 with the expected operations on lines 22 and 23. Plain reviews retain the patch boundary. A stale or malformed snapshot falls back to patch checks. Verify wrappers, dynamically constructed method names and custom APIs manually.

For a comparison of two built trees, run `node scripts/evaluation/declaration-consumers.mjs <previous-checkout> --all`. All 428 assignments from the previous working build remained compatible. These assignments cover the immediate change, independently of the older committed baseline.

In a separate control, appending only a blank line and a plain comment to a package entry produced two warnings for missing tests. Checking statement boundaries in both revisions cleared both warnings. A change to text inside a template literal and a change to a compiler directive both retained the reminders. A test comment alone did not clear the reminders for an executable change.

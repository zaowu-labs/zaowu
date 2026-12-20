# Local review of report delivery and contract verification

This run used the repository, its Git history and generated inputs on an Apple Silicon Mac. No customer data or external model requests were used. The baseline was the working tree at the start of this pass, including the existing uncommitted work.

## Reproduced failures and changes

- A malformed global config stopped contract verification after 42 CLI invocations. The same fixture broke 23 of 46 tests in three selected Vitest files and two operation integrity checks. Temporary homes now isolate preferences and provider overrides. The tests cover restoring the environment and removing fixtures on an early exception.
- A simulated full stdout destination exposed Node stacks in review, search and analysis. The executable now awaits delivery, reports `OUTPUT_WRITE_FAILED` on stderr and preserves files already saved. Tests inject the failure inside a child process and verify output channels, the error code and the saved answer.
- The review flagged two membership checks on a planned Git command as executions. Both are now informational. A second example in the same patch adds a direct multiline call and checks the warning points to that call. These inputs are read as source and never executed.
- The earlier stream checks accepted structurally valid records without reconciling the body. The verifier now rejects missing changes, duplicate boundaries and keys, invalid order, inconsistent totals and incorrect strict decisions. The regression tests mutate real output after validating it.
- A source-wide regular expression mistook a system error type for a product code. The registry check now uses the TypeScript syntax tree to read property assignments, including quoted keys, conditional branches and type assertions.

## Search memory and compatibility

A generated 220,562-byte Markdown file had a 186-character Chinese heading, 110,000 lines containing `x` and a trailing blank line. The command used `doc search` with `--context 1`. The heading is repeated in the context citations. Peak resident memory was measured with macOS `/usr/bin/time -l` on Node 26.13.1, using separately built copies and the same SHA-256 pipe. Values are medians of three runs per build and mode. The hashes matched on every run.

| Mode       | Before (MiB) | After (MiB) |
| ---------- | -----------: | ----------: |
| JSON       |       397.22 |       83.45 |
| Human      |       140.86 |       83.94 |
| JSON Lines |        81.25 |       81.25 |

A separate Python generator checked all 68,529,122 bytes of a similar JSON report under a 96 MiB V8 old-space limit. It also verified 500,000 JSON Lines hits and early reader closure. Another 78 paired executions matched the baseline byte for byte on stdout, stderr and exit status across search windows, wrapped phrases, empty results, strict comparison and missing input.

The source text and line metadata remain in memory. A large record can exceed a batch, and replay can cost a second traversal. Captured programmatic output still requires space for the complete string. RSS and V8 old-space measure different things. These numbers apply to this fixture and environment.

## Verification design

The JSON contract entry point went from 1,771 to 54 lines. Schema loading, process checks, cross-record validation and domain cases now live in [scripts/contracts](../../scripts/contracts). The installed-package entry point went from 674 to 264 lines, with workflows under [scripts/installed](../../scripts/installed). The counts describe separation of responsibilities. Total test code grew.

An invocation trace under a clean home recorded 142 baseline CLI calls. The final trace under the malformed home retained all 142 argument and exit-code pairs after normalizing paths and fingerprints. Six more calls exercised strict reports, the missing document error and the two Git examples. All 32 shared schema references remain checked. The full run also requires each command schema to validate a positive example.

## Verification results

- The full workspace gate on Node 26.13.1 passed 1,221 Vitest cases, 28 Node tests and the 253-file source structure check. All 11 public archives passed artifact checks. The pnpm installation and a separate npm 11.20.0 temporary global-prefix installation passed. Production audit policy reported zero exceptions.
- An isolated checkout with a malformed global config and injected provider defaults passed the contract suites, workflow, task and local evaluations, history replay, Vitest and Node tests on Node 20.19.0, 22.14.0 and 24.12.0. Node 22 measured 95.78% line coverage, 91.29% branch coverage and 97.12% function coverage.
- The controlled suite passed 400 checks including an 80-check held-out subset. History replay passed 300 checks separately. The 19 composed tasks covered four review, seven document and eight data cases.
- Eight independent Python checks passed. Git agreed on 936 ranges and 7,199 file observations across 34 history comparisons. The compiler check covered 2,047 callers. Document checks included twelve Word headings, 84 hits and eight context windows. Data checks included 81 migration format pairs, 486 changed cells, three streams of 250,000 reversed records and a separate 250,001-row rejection.
- Strict self-review of all 450 accumulated paths returned exit 1. The working tree had 277 warnings, including 206 large hunks, 54 file mutations, 15 shell execution notices, an untracked-file notice and a dependency metadata change. A staged copy in a disposable checkout had 283 warnings and matched all 802 Git hunk headers in order. Both runs reported zero caller errors, incomplete consumers or unresolved local imports. Python binding checked 88 calls and skipped nine dynamic calls. The checks do not prove arbitrary program behavior, customer outcomes or market ranking.

## Repeat

```sh
corepack pnpm verify
corepack pnpm verify:json-contracts dev doc data
node scripts/evaluate-tasks.mjs --held-out
node scripts/evaluate-tasks.mjs --history
python3 -B scripts/evaluation/stream_check.py --stress
node packages/cli/dist/index.js dev review --worktree --impact --include-untracked --strict --json
```

The stream check needs a built CLI, Python 3 and ripgrep. A strict rejection returns a completed report on stdout with exit 1. The temporary npm installation also needs registry access. No release or push was performed.

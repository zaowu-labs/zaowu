# Review priorities and complete local results

## Users and tasks

A maintainer wants to see the most actionable findings on the first screen of a large review. A reader following search citations or reconciling two long tables needs every hit or change in a form that can be consumed incrementally.

## Examples

```sh
zw dev review --worktree --impact --include-untracked --strict
zw doc search examples/docs/wrapped.md 发布日期 --join-lines --context 1 --jsonl
zw data compare examples/data/readings-before.csv examples/docs/readings-after.md --against-table 1 --key id --jsonl
```

## Human review

Summarize counts and show the first actionable locations ahead of long path lists. Prioritize caller errors, incomplete checks and high-priority findings. Prefer non-test paths within a group, keep every high-priority location, label omitted repetitions and retain all JSON findings. Continue to apply strict checks to the entire result. Use one calculation for human, JSON and exit decisions. Do not infer that tests or automation are harmless.

## Output contract

- Ordinary text and `--json` retain their existing formats and bounded examples. The explicit `--jsonl` switch overrides configured output and conflicts with other explicit output modes. Both supported commands are read-only. No AI, network, shell or file writes are needed.
- Each line is a UTF-8 JSON object terminated by LF. A versioned `start` record identifies the command and inputs. The last `summary` record has status and totals. Consumers must check for this record. Invalid input emits a structured error on stderr before any stdout. A broken pipe or write failure can interrupt a stream. Never append a success record after an interrupted write.
- Search emits full `match` records, including any wrapped end lines, then or alongside `context` lines when requested. Order each sequence by physical line. A physical context line is emitted at most once. Preserve quoted text, controls and original line positions after decoding. Do not require a separate in-memory object for every hit.
- Comparison validates both sources and all identifiers before output. Send ordered headers, column origins, document metadata and schema changes once. Send `removed` and `changed` in baseline order, then `added` in revision order. Include full identifiers, one-based positions, all changed common cells with both values and physical columns, and the complete parsed values of added/removed records in header order. Keep formula indicators. Schema-only changes remain separate. Omit unchanged records. Preserve strict exit 1 and the completed report on differences.
- Honor backpressure. Keep the existing per-source limits. The streaming path must not build the whole serialized report or a second full list of result objects. Support an awaited programmatic sink and a bounded capture fallback. Document that full records can reveal local values and formula text.

## Large reports and destination failures

A pipeline that expects one JSON object must keep receiving that same object, even if search returns hundreds of thousands of matches. Render ordinary search output incrementally from one snapshot. Preserve the match count at the top of human output, citation order, exact context, Unicode controls and the final newline. The programmatic API still returns a string when a caller requests a captured response.

Await delivery to stdout for completed commands, including strict reports. If a destination runs out of space, return exit 1 and a concise `OUTPUT_WRITE_FAILED` on stderr using the effective output mode. Advise readers to discard the partial report and check any confirmed file before retrying. Never repeat an operation to recreate the output. Early reader closure stays quiet and preserves the exit status for human and raw text. Incomplete JSON and JSON Lines delivery must return a nonzero exit.

## Verification

Run both installed and workspace commands. Compare line output to the ordinary reports and independent reference calculations. Include invalid inputs, late duplicates, empty responses, large and wide changes, formulas, PDF and Markdown coordinates, Unicode, slow readers and interrupted streams. Check large reviews with real and generated changes. Use no customer files.

# Operation consistency and CLI architecture review

Reviewed the working tree against commit `27fd780` on macOS arm64.
The release number was not changed. See the [acceptance criteria](../experience/ZW_OPERATION_CONSISTENCY.md).

## Findings and regression checks

| Reproduced behavior                                                          | Current behavior                                                                                                                               | Primary regression                                                        |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| An identical, newly discovered configuration could receive a confirmed edit. | Both set and migrate check logical and physical targets and exact contents.                                                                    | [Interleaved discovery](../../scripts/verify-operation-integrity.mjs)     |
| The Git summary and outbound prompt could refer to different files.          | Each selected tracked diff is read once for AI use. Human previews identify files. Changes beyond a truncated excerpt invalidate the approval. | [CLI integrity](../../packages/cli/src/execution-integrity.test.ts)       |
| A failed export could expose a partial destination.                          | The writer publishes a closed sibling file with a create-only link. It refuses unsupported filesystems and preserves a concurrent writer.      | [Short write and collision](../../scripts/verify-operation-integrity.mjs) |
| A stopped workflow lost its execution ledger.                                | A step failure now reports ordered receipts. A separate recovery preview can authorize remaining steps.                                        | [Failure and recovery](../../scripts/verify-operation-integrity.mjs)      |
| An in-process settings change could redirect a prepared AI request.          | Recheck model and endpoint before sending. Reject drift with zero provider requests.                                                           | [Provider target](../../packages/cli/src/execution-integrity.test.ts)     |
| A missing document reader disabled diagnostics.                              | Version needs only CLI and core. Help uses metadata. Handlers and readers load on demand.                                                      | [Module fault injection](../../scripts/verify-operation-integrity.mjs)    |
| Integer-shaped JSON keys changed column order.                               | The reader retains the first appearance of every key. Delimited samples still check trailing rows.                                             | [Sampling](../../packages/data/src/index.test.ts)                         |
| Parsed sparse configuration lost inherited values in the library.            | The library and CLI apply the same configuration layer rules.                                                                                  | [Layer overrides](../../packages/config/src/index.test.ts)                |

The [package boundary tests](../../packages/core/src/boundaries.test.ts) check imports,
project references and manifests. The command catalog now associates actions with
their lazy handlers. The type checker checks command coverage, help and known flags.

## Local measurements

The original source was compiled separately with the same installed dependencies.
Node 26.13.1 started a new CLI process for every measurement. After one warm-up
per variant, seven interleaved runs provided the median wall time and median
process peak RSS below. Each pair produced identical JSON. OS caches were left
in place. The CSV had eight columns and a 46-byte repeated data row.

| Command                                     | Original time | Updated time | Original peak RSS | Updated peak RSS |
| ------------------------------------------- | ------------: | -----------: | ----------------: | ---------------: |
| `zw --version --json`                       |      127.4 ms |      87.1 ms |          63.4 MiB |         47.3 MiB |
| `zw --help --json`                          |      130.8 ms |      99.7 ms |          63.4 MiB |         51.1 MiB |
| `zw data sample 10.csv --rows 1 --json`     |      126.7 ms |     101.9 ms |          63.7 MiB |         52.2 MiB |
| `zw data sample 100000.csv --rows 1 --json` |      249.7 ms |     116.1 ms |         195.9 MiB |         68.8 MiB |

The data reader still decodes the bounded file and validates all records. Only
the requested CSV or TSV prefix is retained as parsed rows. These numbers do
not predict XLSX or JSON memory use. A seeded differential run compared 50,000
CSV and 50,000 TSV inputs with the original parser, including malformed text,
quoted cells, Unicode and mixed line endings. All sampled records, width, empty
line counts and parse errors matched.

## Verification and upgrade

- Rebuild before running `pnpm verify:smoke`. The script exercises the compiled CLI and injects failures in temporary directories.
- Node 20.19.0 and 26.13.1 each passed 819 Vitest cases and 21 Node test cases, including eight CLI integrity checks.
- On Node 26.13.1, `pnpm verify` also verified package artifacts and a clean installation for all eleven packages. `pnpm audit:prod` reported zero exceptions.
- A temporary Git repository covered a Unicode path with spaces, empty and binary files and stale confirmation after staging an edit. A separate local flow covered initialization, configuration edits, CSV export and an Echo answer saved to disk.
- Obtain a new preview after upgrading to `sha256-v2`. Update clients with closed schemas for [workflow error receipts](../JSON_CONTRACTS.md). Existing files are never automatically removed to resume a workflow.

No deployment, live model requests, Windows or Linux runs, or browser acceptance were part of this review.

# Public contracts and input streams

## What changed for a maintainer

The original local review passed a package with five incompatible changes and no callers. The new review reports each change in the same Git scope. The new checks run locally. The fixtures contain generated records and local source code.

| Change                                | Finding       | Consumer to inspect                               |
| ------------------------------------- | ------------- | ------------------------------------------------- |
| `Options.book.limit` becomes required | `type-input`  | An existing object that omits the limit           |
| A batch size becomes optional         | `type-output` | A reader that assumes `batches[].size` is present |
| A mode union gains a case             | `type-output` | An exhaustive switch                              |
| A defaults object loses a field       | `value-type`  | An assignment to the original defaults type       |
| `Packet<T>.payload` becomes optional  | `type-output` | A reader of a particular packet type              |

A separate [workflow](../../scripts/evaluation/public-shapes.mjs) checks six changes and a repair. The previous CLI passed the incompatible version with no findings. The current CLI detects the six changes and accepts the repair. The report retains public identifiers and locations without printing literal data or inferred keys.

Caller checks now use the standard declarations selected for the caller in each revision. In a mixed project the old check missed a broken `HTMLButtonElement.disabled` access and incorrectly rejected a valid `node:util` guard. The new check and separate TypeScript builds both identified the two invalid uses in the Node and browser clients, with the same locations and codes. The repaired clients passed.

## Verification against separate consumers

| Check                                                                           | Result                                                                                                                                                        |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Type-only exports and values](../../scripts/evaluation/public_shapes_check.py) | 137 exports, 205 uses. The CLI and the compiler agreed on 144 failures and 61 successes. Restoring the baseline cleared every failure.                        |
| [Callable assignment](../../scripts/evaluation/public_types_check.py)           | 453 replacements including Node, DOM and combined declarations. 316 incompatible and 137 compatible.                                                          |
| [Argument counts](../../scripts/evaluation/public_api_check.py)                 | 81 transitions, 486 calls per revision. 49 argument-count changes and 10 further signature changes. Stress checks covered 512 entries and 20,000 comparisons. |
| [Emitted declarations](../../scripts/evaluation/declaration-consumers.mjs)      | 281 assignments from the committed baseline. 29 failures across 23 names. The source checker agreed on entry, export and failure direction.                   |
| Current package declarations against themselves                                 | 428 assignments without failures. The equivalent source check covered 293 names, including 126 callables, 144 type-only exports and 23 other values. No gaps. |

### Upgrading from commit `27fd780`

The 29 failed assignments include 11 callables, 6 type inputs, 11 type outputs and 1 non-callable value. These are different uses of four changed contracts. Follow the [migration instructions](2026-12-16-public-types.md#before-upgrading-a-client) for plan fingerprints, workflow receipts, error codes and JSON Lines. In particular, do not reuse an old approval. Update code that treats `ZAOWU_ERROR_CODES` as a fixed tuple.

The initial expanded check reported one additional failure. Earlier schema-v1 `DataAnalyzeResult` objects lacked `quality` and `distributions`. They can again be supplied as saved results. All fresh analysis paths guarantee both fields through `DataAnalysisReport`. The CLI still checks current response requirements.

### Upgrading from the earlier unpublished working tree

A separate comparison against the working tree at the start of this round produced 15 failed assignments out of 425, affecting 11 names. These results overlap across return types and their containers. They must not be added to the committed baseline totals.

- Include `checkedTypes` and `checkedValues` in constructed public API reports. Handle the new findings described in [JSON contracts](../JSON_CONTRACTS.md). Exhaustive handlers can be affected through all five review functions returning those reports.
- Use `DataAnalysisReport` when accessing statistics unconditionally on a fresh result.
- Eight checks on the old source remained incomplete because its iterable declarations implicitly used `any`. The current declarations explicitly type the unused iterator channels as `unknown`. Both snapshots are needed for a comparison, so the old gaps remain visible when replaying that particular pair.

## Input integrity

The JavaScript reader previously changed a supplementary Unicode character split between two strings into two replacement characters. A row filter then lost its only matching record. The shared encoder now preserves valid pairs across empty reads, checks byte limits before encoding and rejects unpaired surrogates. Tests compare exact selection in CSV, TSV, JSON and JSON Lines. The local AI echo also produces identical text and approval fingerprints for split strings and the corresponding byte input.

Independent document checks matched 120 shuffled records across Word and Excel, including one edited value. Stream checks compared 500,000 search hits under a 96 MiB V8 old-space limit and verified every position in three comparisons of 250,000 reversed rows, including a composite key and renamed headers. The old-space setting is not a limit on total process memory.

## Reproduce

Run the CLI from a built checkout. The final two commands check the same build and an earlier trusted build, respectively.

```sh
corepack pnpm verify
corepack pnpm eval:tasks --history
corepack pnpm eval:tasks --held-out
python3 -B -S scripts/evaluation/public_shapes_check.py
python3 -B -S scripts/evaluation/public_types_check.py
python3 -B -S scripts/evaluation/public_api_check.py --stress
python3 -B -S scripts/evaluation/public_history.py
python3 -B -S scripts/evaluation/stream_check.py --stress
node scripts/evaluation/declaration-consumers.mjs . --all
node scripts/evaluation/declaration-consumers.mjs /path/to/earlier/zaowu --all
```

The stream check needs ripgrep. The independent Office check uses `python3 -B scripts/evaluation/merged_check.py` with python-docx and openpyxl. The [public API spec](../experience/ZW_PUBLIC_API.md) lists probe limits. Assignment checks cannot prove runtime compatibility or all type-level operations. A successful verification suite does not clear the compatibility findings on this unreleased diff. No private workloads or market comparison were used.

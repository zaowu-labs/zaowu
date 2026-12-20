# Product experience for `zw doc compare`

## Summary and users

A maintainer needs to confirm what changed in two versions of a guide. A reviewer may receive a Word file, HTML export or text-layer PDF as one side. The job is to find the changed text, check both locations and decide whether a release can proceed.

## Golden path

```sh
zw doc compare examples/docs/status.md examples/docs/status-revised.md --context 1
zw doc compare old.docx revised.pdf --strict --json
zw doc compare before.txt after.txt --jsonl
```

Show both file paths and the counts of unchanged, added and removed lines. The sample replaces one instruction. Cite original lines on both sides. Use minus and plus for removed and added content and distinguish unchanged context. Show a visible result for an empty comparison.

## Command and input

- Require a baseline path and a revision path in that order. Use the existing document readers, decoding, safety limits and one-based extracted source lines. Accept empty text as zero lines. Skip generated PDF separators and report a physical page on PDF lines.
- Compare the extracted text exactly by default. Treat CR, LF and CRLF as line delimiters. A final delimiter closes the last line. Preserve actual blank lines, indentation, case and punctuation. Different styles, pagination, hyperlinks behind visible labels and images can yield identical extracted lines.
- `--ignore-space-change` trims ASCII spaces and tabs and collapses their runs inside each line. Preserve original text in evidence. Keep blank lines and line boundaries. Avoid this option when indentation matters.
- `--context 1` to `--context 5` includes that many unchanged lines on each side. Merge adjacent or overlapping windows. Omit the option for just the edits.
- Select a shortest insertion/deletion script. A replacement removes the prior line and adds its replacement. A move may appear as a removal and an addition. Repeated lines may admit several equally short alignments. Pick one deterministically.

## Reports and strict decisions

- Human and JSON reports contain the entire comparison. The JSON `changes` sequence and the JSON Lines body have identical hunk and line records. Hunk ranges use one-based positions in each input sequence and a count, including context. A zero count points to the next insertion position, including one past the end.
- Each `removed` record has `before` evidence. Each `added` record has `after` evidence. A `context` record has both. Evidence contains the original extracted `line`, `text` and optional `page`. In a PDF, extracted line numbers can jump over generated separators.
- `--jsonl` emits start, hunk and line records, then a summary. Validate both files and complete alignment before any record. A missing summary means the stream is incomplete.
- `--strict` returns exit 1 on different text and retains a completed report on stdout with `strictPassed`. Omit it for exit 0 on any completed comparison. Input errors use stderr with actionable guidance and no comparison.

## Find a small edit on a long line

For an isolated one-line removal and one-line addition between matches or document boundaries, include `difference` on the addition if either line exceeds 160 UTF-16 units. Preserve the full text. Include it in JSON and JSON Lines and show the local change in the readable report. Do not pair multi-line blocks by position. Context must not affect pairing.

Use the longest equal prefix, then the longest remaining equal suffix. The middle is a single span covering all edits, which can include unchanged text between edits. Its `before` and `after` each carry one-based `start`, `count` and the first 64 Unicode code points of the original span as `text`. Count zero marks an insertion point. Count Unicode code points, independent of display width. With `--ignore-space-change`, match collapsed horizontal whitespace at the edges but report original positions on each side.

## Safety and limits

Read only the named files. No model, network, shell or writes. Reports contain source text. Protect them like the inputs. Only extracted text participates in the equality check. Scanned pages need a searchable copy. For keyed rows use `zw data compare`.

Apply the existing 20 MiB and two million extracted character limits to each input. Limit comparison to 250,000 lines per side. Stop with `DOCUMENT_INPUT_TOO_LARGE` when repeated text exceeds the exact alignment work budget. Suggest splitting at shared headings. Never silently approximate.

## Help, tests and acceptance

Expose a copyable English and Chinese discovery example, both output schemas, capability row and installed command. Test invalid options, missing and malformed files, blank lines, whitespace, repeated labels, code, non-BMP text, context merging, stream integrity and strict exits. Verify reconstruction and minimal edit counts independently using exhaustive small cases, generated native formats and frozen repository revisions. Record limitations in the guide and JSON contracts.

### Visually similar text

In a readable comparison, `"A B"` and `"A\u00a0B"` distinguish an ordinary space from a non-breaking space. Literal backslashes are doubled inside quotes. JSON and JSON Lines preserve the original characters on parsing. A document comparison with `--ignore-space-change` continues to fold only ordinary spaces and tabs.

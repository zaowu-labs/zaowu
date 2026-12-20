# @zaowu-labs/doc

Document workflow package for ZaoWu.

This package extracts and summarizes text from supported document inputs,
including text-like files, HTML, PDF, and DOCX in the foundation version.
HTML extraction preserves heading levels and lightweight table row structure
when producing text for outline, search, summary, or conversion commands.
`extractDocument` lists body anchor destinations in document order. Markdown
export retains relative links, fragments, HTTP(S) and mailto links. Text export
keeps link labels. HTML outlines use heading elements, and preformatted blocks
remain literal on export. Markdown extraction and text conversion share the
same handling of inline links, single-line reference definitions, linked images
and angle-bracket autolinks. Metadata and code examples stay outside link extraction. The extractor reads local markup without loading a page or evaluating CSS.

Call `outlineDocument("notes.md")` from Node.js or use `zw doc outline notes.md`
with the [ZaoWu CLI](https://www.npmjs.com/package/@zaowu-labs/cli).

## PDF Support Note (Foundation Workaround)

PDF text extraction uses `pdf-parse`. That library has a transitive/optional
dependency on `@napi-rs/canvas`. Even for pure text extraction, in many Node
environments it will emit a warning or assume certain DOM globals exist.

We install minimal shims for `DOMMatrix`, `ImageData` and `Path2D` on
`globalThis` (only if they are missing) and temporarily suppress the exact
canvas warning during the dynamic import. This is a contained, documented
workaround.

The PDF adapter restores the original globals after extraction. See the
[PDF runtime implementation](https://github.com/zaowu-labs/zaowu/blob/main/packages/doc/src/pdf-runtime.ts).

Safety:

- Document conversion previews by default when an output path is supplied.
- Confirmed writes refuse unsafe overwrites.
- Format support should stay explicit in command help and docs.

## Extraction contract and limits

Text and HTML inputs accept UTF-8 and byte-order-marked UTF-16 in either byte
order. Conversion preserves decoded Unicode text. Malformed encodings and NUL
characters produce `DOCUMENT_READ_FAILED` before output is created.

The same encoding rules apply to the DOCX body and the styles, numbering and
relationships that the reader loads. If `zw doc tables report.docx --json`
reports `DOCUMENT_READ_FAILED` for document text, re-export the document as
DOCX. A conflicting XML encoding declaration also stops extraction. A literal
`�` stored as valid Unicode remains part of the text.

Word's nonbreaking hyphens (U+2011) and optional soft hyphens (U+00AD) keep their Unicode characters in text, search, headings and table exports. A code such as `P‑7` remains distinct from `P7`. For an exact search, copy the identifier from the text export, including any invisible soft hyphen.

DOCX uses the existing focused JSZip and xmldom libraries directly, removing
Mammoth and its unused CLI dependency chain. It preserves main-body paragraphs,
heading styles (including inherited/strict namespaces), list structure, tables,
and HTTP(S)/mailto hyperlinks. It never follows external relationships, extracts
archives to disk, or runs macros. Literal Word text is escaped for Markdown.
Search, summary, outline and extraction use native structure. Look up a literal
field with `zw doc search guide.docx sample_id --context 1` and compare its
line to `zw doc convert guide.docx --format text --raw`. Link labels stay in
the text. Accepted targets appear in `doc extract`. Moved-from content, deleted
runs and rows marked as deleted are skipped. HTML uses visible text lines too.
Footnotes, images/OCR, complex layout, embedded objects and full revision history
are outside this text extraction contract. Re-export complex documents as text
when exact visual fidelity matters.

Input files are limited to 20 MiB; requested DOCX XML parts to 8 MiB each and
2,000 archive entries; extracted text to two million characters. DTD/entity
XML and excessive nesting are rejected. XML budgets apply to actual inflated
bytes. PDF extraction with no text layer explains how to use OCR rather than
returning a misleading successful empty summary. Concurrent PDF extraction
serializes temporary runtime shims and restores the original globals.

`summary` reports `method: "extractive"` and ranks local passages using
decisions, risks, dates and section coverage. `--focus <phrase>` selects matching
text and `--points 1..10` controls the excerpt count (default 3). A focus miss
returns an empty evidence array. Excerpts use extracted lines, with section
or PDF page where available. Use `doc search <file> <keyword> --context 2`
to inspect nearby lines. The word count uses the runtime's Unicode
word segmenter for Chinese and Japanese text and ignores standalone Markdown punctuation. Frontmatter, fenced code, and headings do
not become summary prose; fenced examples do not create false outline headings.
See [the report-to-model recipe](https://github.com/zaowu-labs/zaowu/blob/main/docs/WORKFLOWS.md).

To bind a library write to a preview, pass the preview's `content` to
`convertDocument` as `expectedContent` when confirming with `yes: true`.
If the converted text has changed, the write fails with `OPERATION_PLAN_MISMATCH`.

## Read scanned pages

```bash
zw doc scan notes.pdf --pages 1-2 --layout auto
zw doc scan notes.pdf --pages 1-2 --layout auto --yes --focus 周五 --json
zw doc scan photo.jpg --yes --raw
```

The first command previews local English and Chinese recognition. Use the printed confirmation command to pin the file contents, selected pages, reading order and focus phrase. A dry run never launches Swift. Execution requires macOS with Swift and Apple Vision. The helper receives bytes over stdin. It sends no requests and creates no document output file. Swift may populate its compiler cache.

Scan PDFs, PNGs and JPEGs up to 20 MiB. Select at most 12 consecutive pages per call. Larger PDFs need an explicit range. Reduce the range if recognition exceeds 90 seconds, 3,000 boxes per page or two million recognized characters. For searchable PDF or DOCX files, start with ordinary text extraction.

Automatic order looks for two columns separated by a recurring gap. Spanning headings divide the page into bands. Aligned numeric cells usually stay on one row. Use --layout rows for tables or --layout columns for parallel text. Irregular grids, handwriting and faint text need manual review. A question mark indicates confidence below 0.7. A focus match adds excerpts and preserves the complete scan. Raw output separates pages with a form feed and cannot include focus excerpts. A preview in raw mode goes to stderr.

## Structured tables

```sh
zw doc tables notes.docx
zw doc tables notes.docx --table 2 --json
zw doc tables notes.docx --table 2 --raw --fill-merged group
```

Inside Markdown table cells, matching inline code delimiters keep an embedded pipe within the same cell. Code spans preserve JSON backslashes. An escaped backtick outside code remains literal.

The local reader recognizes Markdown pipe tables outside fenced code, HTML tables, DOCX body tables and ruled PDF tables with embedded text. It uses the first row for headers by default. A preview shows the first three data rows and up to six columns. Inspect `spans` and `paddedRows` in JSON before export. Only the top left cell in a merged region holds its value.

Raw output needs one table or an explicit range of compatible PDF tables. It quotes every CSV cell, including commas, quotes and line breaks. It preserves formula-like text. Import untrusted data as text in spreadsheet software. The optional fill repeats only vertical merges in one uniquely named data column. Never use it for totals or measurements. Nested tables, overlapping spans and inconsistent Word continuations raise a read error. Split the source table before retrying. The reader does not infer tables from scans, apply CSS or calculate formulas.

Run `zw doc tables report.pdf --json` to inspect page and table numbers. The PDF reader uses the existing PDF.js version directly and limits scans to 100 pages. It looks for closed horizontal and vertical rules enclosing at least two rows and two columns. The reader lists each page separately. To combine tables 2 through 4 on consecutive pages run `zw doc tables report.pdf --table 2-4 --raw`. Check headers, meaning and units before using a range. The command rejects skipped pages, same-page selections and inconsistent headers. It emits one CSV header and fills merged labels within each table independently. Use `--json` instead of `--raw` to inspect each selected table in its original form. For an unruled table, try `zw doc tables report.pdf --borderless --json`. This also considers aligned unassigned text in page order. Inference requires two to 64 distinct textual headings, at least two data rows with repeated positions in each column and a numeric column. Check `inferred`, the row count, missing values and the preview against the PDF. Keep the flag when selecting a table by number for analysis or CSV export. The reader does not infer merges in unruled text. Multi-line cells, rotated text, image-only pages and closely spaced prose require manual inspection. If no grid is found, check the text layer or preview `zw doc scan report.pdf` on macOS.

Extraction allows at most 200 tables, 1,024 columns, 500,000 expanded cells and two million cell characters per document.

## Find phrases across lines

`zw doc search notes.md "release window" --join-lines --context 1` adds matches in contiguous Markdown, plain text or text-layer PDF prose. Single-line matches, including code, remain available. Wrapped matches preserve the extracted text with LF line breaks and include the last line. Adjacent CJK characters can match without an inserted space. Results follow extraction order and retain a section or PDF page when available.

Paragraphs, hard line breaks, headings, list starts, fenced code, pipe-delimited rows and page breaks limit joining. This conservative heuristic can miss phrases near punctuation or in multi-column layouts. Combined wrapped excerpts are limited to four million characters. For CSV, JSON, YAML, HTML and DOCX, omit the switch and search individual lines.

`zw doc summary notes.md --focus "release window" --points 2` automatically considers soft wraps in those same prose formats. For a Chinese phrase, use `--focus 发布日期` even when there is a line break between 发布 and 日期. The excerpt retains the break. Summaries rank and deduplicate prose. Use search for exhaustive matches or literal text in code blocks. Very long or overlapping phrases may require a shorter query.

Summary line counts and search context treat LF, CR and CRLF as line terminators. A final terminator closes the last line. Two consecutive terminators preserve an empty line. An entirely empty document retains its one logical line.

## Check a PDF citation

`zw doc search log.pdf tolerance --context 2` shows the physical page and extracted line number. Matching lines and context are limited to actual page content. A page boundary clips a context window, including when the next page is blank. Search ignores generated separators even if the query occurs in them. Identical text printed in the original PDF remains eligible. Summary word counts exclude separator text. The extracted line numbers and line count retain the layout of the text export.

## Stream search evidence

`zw doc search notes.md "release window" --join-lines --context 2 --jsonl` emits one match per hit and one context record per covered line, including matching lines. Expect a final summary even on no matches. Discard a partial stream. Document limits still apply. Library callers can iterate `await searchRecords(path, keyword, options)` for the underlying events. The CLI adds version, command and status fields.

## Grouped headings

```sh
zw doc tables examples/docs/trials.html --header-rows 2 --json
zw doc tables examples/docs/trials.html --header-rows 2 --raw --fill-merged series
```

Set the number of header rows explicitly after checking the grid. The projected names in this example are `series`, `run`, `phase / start` and `phase / end`. The JSON report keeps the original `headerGrid`, body `rows` and one-based spans from the source. Only actual column spans extend a parent label to neighboring columns. A row span contributes the label once. In CSV each name appears in one header row.

Select a numbered table if several are present. A PDF range needs consecutive tables with matching header grids and merges. If a merge crosses into the data, a name remains blank or two names coincide, check the original table before changing the depth. Header depth is a user choice and can hide data if set too high. The public reader option is `extractDocumentTables(file, selection, { headerRows: 2 })`.

## Compare two text revisions

```ts
import { compareDocuments, prepareDocumentComparison } from '@zaowu-labs/doc';

const report = await compareDocuments('draft.docx', 'final.pdf', { context: 1 });
const prepared = await prepareDocumentComparison('v1.md', 'v2.md');
for (const record of prepared) console.log(record);
```

Use `report.identical` to check extracted lines. Line-ending style, fonts, images and layout are outside this decision. Optional `ignoreSpaceChange` trims and collapses spaces and tabs inside each line. Original text stays available in the evidence. The prepared API validates inputs, completes alignment and yields start, change and summary records. Iteration reuses the same snapshot. The CLI adds wire metadata and the optional strict exit decision.

On a long line replaced by exactly one other line, read the changed span alongside the complete lines. JSON and JSON Lines attach `difference` to the addition. Both sides give the one-based start, full length in Unicode code points and up to 64 code points of original text. Positions refer to the actual extracted lines even with `--ignore-space-change`. Multiple edits on one line share an enclosing span. A larger replacement block has no inferred pairs.

The CLI equivalent is `zw doc compare draft.docx final.pdf --context 1`. Each side supports up to 250,000 comparable lines within the existing input limits. Split highly repetitive inputs at shared headings if alignment exceeds the bounded work budget.

### Repeated table headers

`zw doc tables report.docx` preserves the original names and identifies the first blank or repeated column. Use `--table 1 --header-rows 2` when the table has two heading rows. Direct analysis and comparison require unique names. For a revision table in a comparison, use `--against-header-rows 2`. If you deliberately pipe the raw CSV export into `zw data analyze --stdin --json`, review any `headerAdjustments` before choosing a metric.

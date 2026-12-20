# Local evidence for edits, phrases and spreadsheet comparisons

## Users and tasks

A developer reviewing a standalone edit, a reader looking for a wrapped phrase and someone comparing two revisions of a workbook all need to know what the CLI actually checked. These operations remain local and read-only. No code or workbook formula is evaluated.

## Examples and results

```sh
zw dev review --worktree --impact --strict
zw doc search notes.md "release window" --join-lines --context 1
zw data inspect readings.xlsx
zw data compare old.xlsx new.xlsx --key id --formulas --strict --json
```

- Check changed JS/TS sources without local imports for the same supported diagnostics as edited callers. Count them separately, avoid duplicate results and subtract pre-existing diagnostics. Preserve existing consumer counts, filtered diagnostic codes and strict exit behavior. Show the file, line, column and code without quoting source values.
- Keep line-oriented search by default. For Markdown, plain text and text-layer PDF, `--join-lines` additionally searches adjacent prose, preserving original lines and returning an inclusive `endLine` for wrapped results. Recognize English word boundaries and joined CJK text. Never join across a heading, blank, code block, Markdown hard break, table row or PDF page. Keep ordinary literal matches. Merge overlapping context windows and mark every matching line. Reject the option for structured formats without reliable wrap information.
- A saved error or an uncached formula is evidence of a record, even when all other fields are blank. Report the missing cell in place and break any sequence across it. A genuinely empty spacer row within a merged label stays empty.
- When the selected worksheet contains formulas or errors, show counts and bounded cell addresses in the report. Never present an error cell as a stringified null or a missing formula cache as a numeric zero. Values from the last saved calculation may be stale. Ordinary comparisons and cleaning fail with a sheet and address if a value is unavailable. Inspection, sampling, schema and analysis remain available with a warning.
- For two XLSX inputs, `--formulas` compares parsed formula expressions instead of cached results and compares nonformula cells as stored text. Distinguish a literal starting with an equals sign from an expression. Require literal headers and keys in this mode. Reject ambiguous formula ranges and unreadable cells. Report examples with side-specific formula indicators. Strict rejection keeps a completed comparison on stdout. Input errors use stderr.

## Text integrity in Office files

When a comparison uses a Word table or an Excel sheet, distinct damaged identifiers must never turn into the same replacement text. Check UTF-8 and byte-order-marked UTF-16 in either byte order against the XML declaration. Reject inconsistent encodings, malformed character sequences and embedded NULs before returning any rows, comparison events or output files. Reject raw control characters forbidden by XML 1.0, but retain tabs and line breaks. Preserve a genuine U+FFFD present in valid source text. Keep the DOCX part and XLSX archive inflation limits. Check workbook XML encoding during the existing archive pass, including shared strings and relationship files. Treat non-XML attachments as binary. Identify the input path and the affected standard part on a decoding error. Keep arbitrary archive paths and cell values out of the diagnostic. Never write a normalized workbook back to disk.

## Preserving identifiers and quantities

Retain a Word run's nonbreaking hyphen as U+2011 and an optional soft hyphen as U+00AD in text, headings, links and cells. Use the same characters for exports, search and comparison. Continue to exclude deleted text and field instructions.

For XLSX stored values, resolve the selected sheet through its workbook relationship. Check each numeric value, including a saved formula result, against its source decimal before projecting headers or rows. Preserve the source digits whenever conversion would change the value. Keep ordinary numbers in their existing compact form. Exclude values that cannot round-trip from statistics with the same trace reasons as text inputs. Report malformed numeric cells with their physical address before streaming or saving any rows. Keep display formatting an explicit choice.

## Acceptance checks

Verify each example through the CLI and the public packages. Include a clean control, an invalid input, affected and unaffected sources, a moved pre-existing error, exact ranges, mixed text and Unicode, workbook offsets and a real OOXML producer without formula caches. Exercise JSON, strict exit, preview and refusal before writing. Use only generated or repository-local inputs.

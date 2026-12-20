# Exact limits and saved Office values

A strict comparison initially called two worksheets identical when one stored `9007199254740992` and the other stored `9007199254740993`. A worksheet containing `1e-500` yielded a zero, and `123junk` in a numeric cell yielded 123. A Word identifier with a nonbreaking hyphen became identical to the unhyphenated identifier. A Git review missed isolated edits to parenthesized limits and BigInt literals.

## Reader responsibilities

- [Archive validation](../../packages/data/src/workbook-archive.ts) checks inflated bytes and text encoding before opening a workbook. [The reader](../../packages/data/src/workbook-reader.ts) selects one sheet and attaches the input path to read failures.
- [The XML adapter](../../packages/data/src/workbook-xml.ts) resolves the workbook relationship for that sheet. It uses `saxes` and its `xmlchars` dependency for incremental XML events. The adapter reads the bytes already available to SheetJS in 64 KiB chunks. It avoids constructing another worksheet tree. Keep the moved-sheet and independent producer checks when updating SheetJS because the relationship identifiers and file entries depend on the reader.
- [The grid](../../packages/data/src/workbook-grid.ts) checks physical addresses, with a maximum of two million additional bytes for tracking occupied positions. [The numeric reader](../../packages/data/src/workbook-numbers.ts) verifies direct numeric values and cached formula results before heading, key or row projection. Reject duplicate addresses and ambiguous worksheet markup in comments. A change to the stored day near midnight must not move an observation to the following day.
- [Word text](../../packages/doc/src/docx.ts) preserves U+2011 and U+00AD across ordinary runs and tables. Identifiers remain distinct when used as record keys.
- [Review limits](../../packages/dev/src/comparison-limits.ts) checks complete numeric operands and normalizes BigInt radix and separators. A switch between a Number and a BigInt stays outside this single-edit rule.

## Repeat the checks

Use a built checkout. The optional Python references require openpyxl, python-docx, pdfplumber and reportlab.

```sh
corepack pnpm build
corepack pnpm eval:workflows --json
corepack pnpm exec vitest run workbook-numbers.test.ts rich-inputs.test.ts behavior.test.ts
python3 -B scripts/evaluation/office_numbers.py
python3 -B scripts/evaluation/calibration_check.py --stress
python3 -B scripts/evaluation/office_check.py --stress
```

The [CLI workflows](../../scripts/evaluation/exact-values.mjs) run in the normal verification gate. The full set has 32 review, 17 document and 31 data checks. The independent [Office check](../../scripts/evaluation/office_numbers.py) writes the source decimals directly into an openpyxl workbook and verifies the saved XML with ElementTree. It checks 52 pairs that differ in decimal arithmetic and collide as floating-point values, one unchanged control, a UTF-16 worksheet, a Word table, CSV output, exclusions and refusal before any comparison event. The [calibration check](../../scripts/evaluation/calibration_check.py) uses Python integers and a Node syntax check for 64 changed BigInt comparisons and 128 controls. Its stress case also checks 250,000 records.

These are generated local cases. They establish behavior for the covered inputs. They cannot recover digits rounded by an earlier spreadsheet save, establish the freshness of a formula cache or measure accuracy on private workloads. Explicit display mode can round values. The reader verifies the selected worksheet and its relationship without validating every element of the Office format.

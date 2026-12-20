import type { ActionHelp } from '../domains.js';
import { COMMON_HELP } from '../option-registry.js';

export const docHelp = {
  compare: `ZaoWu Doc Compare

Usage:
  zw doc compare <baseline> <revision> [options]

Description:
  Compare extracted lines locally, including blank lines, case and indentation.
  Show removed (-) and added (+) text with original lines and PDF pages.
  Layout, page breaks, images and hidden link destinations are outside this check.
  See the changed characters for isolated replacements on long lines.
  Use zw data compare for keyed table rows.

Example:
  zw doc compare examples/docs/status.md examples/docs/status-revised.md --context 1
  zw doc compare before.docx after.pdf --strict --json

Options:
  --context <lines>      Include 1 to 5 unchanged lines on each side (default none)
  --ignore-space-change  Trim and collapse spaces and tabs within each line
  --strict               Return exit 1 for text differences and keep the report on stdout
  --jsonl                Stream hunks and lines. Require the final summary.
${COMMON_HELP}`,
  summary: `ZaoWu Doc Summary

Usage:
  zw doc summary <file> [options]

Description:
  Select local excerpts with source lines and section or page when available.
  DOCX excerpts cite plain-text lines and preserve literal field names.

Example:
  zw doc summary report.md --focus budget --points 2

Options:
  --focus <phrase>   Only include matching passages, including soft wraps in Markdown, TXT and PDF
  --whole-word       Require word boundaries around --focus. Underscores count as letters.
  --points <count>   Select 1 to 10 excerpts (default 3)
${COMMON_HELP}`,
  extract: `ZaoWu Doc Extract

Usage:
  zw doc extract <file> [options]

Description:
  Extract headings, links, code block counts, and frontmatter.

Options:
${COMMON_HELP}`,
  convert: `ZaoWu Doc Convert

Usage:
  zw doc convert <file> [--format markdown|text] [--output <path>] [--yes] [options]

Description:
  Convert supported text documents. File writes require --yes.

Options:
  --format <format>  markdown or text
  --raw              Print exact converted content for pipes. Write previews use stderr
  --output <path>    Output file path
  --dry-run          Force preview mode
  --yes              Write the output file
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
  outline: `ZaoWu Doc Outline

Usage:
  zw doc outline <file> [options]

Description:
  Create an outline from Markdown headings.

Options:
${COMMON_HELP}`,
  scan: `ZaoWu Doc Scan

Usage:
  zw doc scan <file.pdf|file.png|file.jpg> [options]

Description:
  Preview local English and Chinese OCR on macOS with Apple Vision and Swift.
  Recognition uses no network. Check low-confidence text against the original.
  Up to 20 MiB per input. For PDFs longer than 12 pages, select a page range.

Example:
  zw doc scan notes.pdf --pages 2-3 --layout columns

Options:
  --pages <range>    One page or inclusive range (up to 12 pages)
  --layout <mode>    auto, rows (aligned cells), or columns (two columns)
  --focus <phrase>   Also show matching excerpts
  --raw              Recognized text only. Previews go to stderr
  --dry-run          Force a preview without running Swift
  --yes              Run local OCR
  --plan-fingerprint <hash>
                     Check the input and scan settings against a preview
${COMMON_HELP}`,
  tables: `ZaoWu Doc Tables

Usage:
  zw doc tables <file.md|file.html|file.docx|file.pdf> [options]

Description:
  PDF supports ruled tables with embedded text and optional alignment inference.
  Scans require zw doc scan. Inspect numbered tables. Row one supplies the headers. Merged values stay
  in the top left cell. Continuation cells are empty. Check spans in JSON.
  Use --table when exporting from a document that contains several tables.

Examples:
  zw doc tables notes.md
  zw doc tables notes.md --table 1 --raw
  zw doc tables report.pdf --table 1-3 --raw
  zw doc tables notes.html --table 2 --raw --fill-merged team

Options:
  --borderless       Also infer PDF columns from aligned text. Verify the grid.
  --header-rows <N>   Join N heading levels with " / " (default 1). Use --json for original rows.\n  --fill-merged <header>
                     In CSV only, repeat one column’s vertically merged labels
  --table <N|N-M>    Select a table by number or consecutive PDF tables with identical headers
                     Example: --table 1-3 (one selected table per page)
  --raw              Emit one CSV header. Review formulas before spreadsheet use
${COMMON_HELP}`,
  search: `ZaoWu Doc Search

Usage:
  zw doc search <file> <keyword> [options]

Description:
  Search a supported document for a keyword.

Example:
  zw doc search report.md budget --context 2

Options:
  --jsonl            Stream all hits and requested context as JSON lines. Check the final summary.
  --whole-word       Match a whole term or phrase. Match active but skip inactive and pre_active.
                     Adjacent letters, marks, digits, connectors and join controls block a match.
  --join-lines       Also find phrases wrapped over prose lines in Markdown, TXT or PDF
                     Preserve source spans. Check the extracted reading order of PDF text
  --context <lines>  Include 1 to 5 lines on each side, merging overlaps
                     PDF matches cite their page. Context stays on that page.
                     DOCX and HTML match visible text, including link labels.
${COMMON_HELP}`,
} satisfies ActionHelp['doc'];

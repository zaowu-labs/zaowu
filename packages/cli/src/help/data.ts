import type { ActionHelp } from '../domains.js';
import { COMMON_HELP } from '../option-registry.js';

export const dataHelp = {
  inspect: `ZaoWu Data Inspect

Usage:
  zw data inspect <file.csv|file.tsv|file.json|file.jsonl|file.xlsx> [options]

Description:
  Inspect rows, columns, and missing values.
  If a merged heading is reported, check how many rows belong to the heading.

Example:
  zw data inspect trials.xlsx --header-rows 2 --json

Options:
  --sheet <name>     XLSX sheet name, defaults to the first sheet
  --header-rows <N>  Join N XLSX header rows with " / " (default 1)
  --display-values   Read formatted XLSX text (default: stored values)
${COMMON_HELP}`,
  analyze: `ZaoWu Data Analyze

Usage:
  zw data analyze <file.csv|file.tsv|file.json|file.jsonl|file.xlsx> [options]
  zw data analyze <file.pdf|file.docx|file.html|file.md> --table N [options]
  zw data analyze --stdin [--format csv|tsv|json|jsonl] [options]

Description:
  Analyze quantities including comma-grouped thousands. Report precision exclusions,
  duplicates, quartiles and potential outliers by parsed record number.
  Use .jsonl or .ndjson for one UTF-8 object per line. Blank lines are skipped.
  Repeat field names in separate records only. Use --trace for source lines or cells.
  Combine --group-by and --trend to compare group means on the same first and
  last days and see when a change in observation shares reverses the direction.
  Comparisons include exclusion reasons and up to 10 example record numbers.

Example:
  zw data analyze sales.csv --metric amount --group-by region
  zw data analyze trials.xlsx --header-rows 2 --metric "phase / end" --group-by series --fill-merged series --trace
  zw data analyze examples/data/bench-batches.csv --metric score --weight samples --trend day
  zw data analyze examples/data/status.csv --where phase=active --metric ms --trace

Options:
  --stdin            Read a piped table (20 MiB maximum) instead of a file
  --format <format>  Piped csv (default), tsv, json or jsonl
  --table <N|N-M>    Select a table by number or consecutive PDF tables with identical headers
                     Example: --table 1-3 (one selected table per page)
  --borderless       Also infer PDF columns from aligned text. Verify the grid.
  --fill-merged <header>
                     Repeat one vertical worksheet or document label for --group-by or --where.
                     Select another --metric. Ordinary blanks stay blank.
  --where name=value Select rows by exact, case-sensitive trimmed text. Use name= for blanks.
                     Repeat a column for alternatives. Different columns must all match.
                     The entire input is parsed. Record numbers refer to the original rows.
                     Merged metrics, dates, weights and correlation inputs need independent cells.
  --trace            Locate exceptions and up to ten selected records in the source
  --sequence         Lag-one autocorrelation in parsed record order. Requires --metric
  --metric <column>  Analyze one numeric metric. Required for comparisons
  --weight <column>  Weight means by positive values. Requires --metric.
                     Group and day means use weights. Distributions describe individual rows.
                     Run --sequence and --correlate separately without weights.
  --group-by <name>  Count and mean per group
  --trend <column>   Daily means by YYYY-MM-DD or stored Excel calendar dates
                     First-to-last change, percentage for a positive start, and missing days
                     Add --group-by to separate changes within groups from shifts in shares
  --correlate <name> Pearson and Spearman correlations on complete numeric pairs
  --sheet <name>     XLSX sheet name, defaults to the first sheet
  --header-rows <N>  Join N XLSX or document header rows with " / " (default 1)
  --display-values   Read formatted XLSX text (default: stored values)
${COMMON_HELP}`,
  compare: `ZaoWu Data Compare

Usage:
  zw data compare <baseline> <revision> --key <column> [options]

Description:
  Compare CSV, TSV, JSON, JSON Lines, XLSX or selected document tables by unique nonempty keys.
  Row and column order may change. Compare parsed text exactly, using stored XLSX
  values. Added and removed columns are counted separately. No files are changed.

Examples:
  zw data compare before.csv after.csv --key id --strict --json
  zw data compare before.json after.jsonl --key id --json-types --strict
  zw data compare old.csv new.jsonl --key sample_id --map-column sample_id=run_id
  zw data compare notes.pdf updated.xlsx --table 1-3 --against-sheet April --key id
  zw data compare old.docx new.docx --table 1 --against-table 2 --key code
  zw data compare before.csv report.html --against-table 1 --key series --key day --fill-merged series

Options:
  --key <column>         Required. Repeat for a composite key. Each combination must be unique.
                         Use one flag per column, including names that contain a comma.
  --map-column OLD=NEW   Pair renamed headers. Repeat for keys or values. Use baseline
                         names for --key and --fill-merged. A mapped rename alone passes --strict.
  --header-rows <N>      Join N baseline XLSX or document header rows with " / "
  --against-header-rows <N> Join N revision XLSX or document header rows with " / "
  --fill-merged <header> Repeat one vertical worksheet or document label in a composite key.
                         Applies to selected document tables. Ordinary blanks stay blank.
  --sheet <name>         Baseline worksheet
  --json-types           Compare two JSON or JSON Lines files by field type and value
                         Keep missing, null and empty strings distinct. Keys include their types.
                         Preserve number spelling and string spaces. Ignore object member order.
  --formulas             Compare formula expressions in two XLSX files. Use literal keys and headers
                         Stored-value comparisons and cleaning require usable saved values
  --against-sheet <name> Revision worksheet
  --table <N|N-M>        Baseline document table or consecutive PDF tables
  --against-table <N|N-M> Revision document table or consecutive PDF tables
  --borderless           Infer aligned columns on selected PDFs. Verify the grid.
  --strict               Exit 1 on differences. The report stays on stdout.
  --jsonl                Stream full changed cells and added/removed rows. Check the final summary.
  Text and --json include up to 10 examples per category and 5 changed cells per example.
  Long cell previews locate changed text by one-based character position.
  For duplicate keys, inspect both locations or add --key for another identifying column.
${COMMON_HELP}`,
  clean: `ZaoWu Data Clean

Usage:
  zw data clean <file.csv|file.tsv|file.xlsx> [--output <path>] [--yes] [options]

Description:
  Trim cells, remove empty lines, and preview cleaned output by default.
  Use .csv or .tsv to select the delimiter. Stdout, .txt, and extensionless paths
  use the source delimiter (CSV for XLSX). Use CSV for cells with tabs or newlines.

Options:
  --raw              Print exact converted content for pipes. Write previews use stderr
  --output <path>    Output file path
  --sheet <name>     XLSX sheet name, defaults to the first sheet
  --header-rows <N>  Join N XLSX header rows with " / " (default 1)
  --display-values   Read formatted XLSX text (default: stored values)
  --dry-run          Force preview mode
  --yes              Write the cleaned output file
  --plan-fingerprint <hash>
                     Require the current plan to match a prior preview
${COMMON_HELP}`,
  schema: `ZaoWu Data Schema

Usage:
  zw data schema <file.csv|file.tsv|file.json|file.jsonl|file.xlsx> [options]

Description:
  Infer a lightweight schema for each column.

Options:
  --sheet <name>     XLSX sheet name, defaults to the first sheet
  --header-rows <N>  Join N XLSX header rows with " / " (default 1)
  --display-values   Read formatted XLSX text (default: stored values)
${COMMON_HELP}`,
  sample: `ZaoWu Data Sample

Usage:
  zw data sample <file.csv|file.tsv|file.json|file.jsonl|file.xlsx> [--rows <count>] [options]

Description:
  Show sample rows from supported data files.

Options:
  --rows <count>     Number of rows to return, defaults to 5
  --sheet <name>     XLSX sheet name, defaults to the first sheet
  --header-rows <N>  Join N XLSX header rows with " / " (default 1)
  --display-values   Read formatted XLSX text (default: stored values)
${COMMON_HELP}`,
  sheets: `ZaoWu Data Sheets

Usage:
  zw data sheets <file.csv|file.tsv|file.json|file.jsonl|file.xlsx> [options]

Description:
  List available sheets in a spreadsheet workbook.

Options:
${COMMON_HELP}`,
} satisfies ActionHelp['data'];

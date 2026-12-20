# Column selection and public readers

## A valid selector returned the wrong measurement

```sh
printf 'id,ms,ms,ms_2\na,1,900,12\nb,2,800,14\n' | zw data analyze --stdin --metric ms_2 --json
```

The old importer assigned `ms_2` to the third column and returned an average of 850. The fourth column already had that name. The updated command returns 13. The third column becomes `ms_3`, so a user can still select its values deliberately.

[Header resolution](../../packages/core/src/header-names.ts) reserves source names across the whole table before naming missing or repeated fields. An exact spelling takes priority over a padded spelling, including JSON keys first seen after a sample cutoff. [Source policy](../../packages/data/src/header-names.ts) keeps comparisons strict. A selected document table with ambiguous headings also fails direct analysis. Word preview identifies the conflict and raw export preserves it for inspection. The piped CSV reader applies the ordinary file rules.

**Migration.** Before repeating a script that relies on generated selectors, run `zw data inspect <file> --json`. Check `columns` and `headerAdjustments`, especially if the input contains blank headings, numbered suffixes or keys equal after trimming. Match by source position before updating any metrics, filters, weights or groups. Preview cleaning again before writing.

The [independent column check](../../scripts/evaluation/column_names.py) shuffled 96 columns with 31 automatic assignments in each of two UTF-16 delimited files and an XLSX worksheet starting at AA4. It checked values by physical position, literal names, source column numbers and the exported rows. A separate Word table tested preview, refusal, raw export and analysis over stdin. All inputs were generated locally.

## An assignable result broke a narrowed reader

```ts
type Row = { reason: 'blank' } | { reason: 'duplicate'; original?: string };
declare const result: { rows: Row[] };
const row = result.rows[0];
if (row.reason === 'duplicate') console.log(row.original);
```

Removing `original` left the result assignable to its former type. TypeScript rejected the last line with TS2339. The previous review passed two such readers. Both now point to `rows[].original`. The [branch matcher](../../packages/dev/src/public-variants.ts) pairs variants by explicit, unique literal fields. The [field walker](../../packages/dev/src/public-fields.ts) deduplicates paths and limits recursive work. Findings omit tag values.

The [independent consumer](../../scripts/evaluation/public_shapes_check.py) compiled reads on a public type, a value and an async result. Removing fields in three of six variants produced nine failed reads. Reordering the intact variants left all 18 reads valid. Review agreed with both outcomes. An additional test checks the 32-variant limit. Beyond that limit the compiler still checks assignment compatibility, but missing optional reads can escape detection. Ambiguous tags and inferred members also require consumer tests.

## Reproduce from the checkout

The independent Word and Excel checks use Python with `python-docx` and `openpyxl`. The consumer checks need only Python's standard library and the repository's TypeScript installation.

```sh
corepack pnpm build
corepack pnpm eval:workflows --json
python3 -B scripts/evaluation/column_names.py
python3 -B -S scripts/evaluation/public_shapes_check.py
corepack pnpm verify
```

These checks exercise generated inputs and local code. They do not measure performance on customer workloads or establish a market ranking.

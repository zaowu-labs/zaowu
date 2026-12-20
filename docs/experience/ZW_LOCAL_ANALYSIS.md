# Product Experience Spec for deeper local analysis

## 1. Summary

Trace a changed contract to its callers, read scanned pages in a useful order and explain the records behind time comparisons.

## 2. Target user

Developers reviewing tracked code and people working with local scans and spreadsheets.

## 3. Core job

Locate the caller, original page or data record that needs attention.

## 4. Golden path

```sh
zw dev review --impact --staged
zw doc scan notes.pdf --pages 1-2 --layout auto
zw doc scan notes.pdf --pages 1-2 --layout auto --yes
zw data analyze samples.xlsx --metric measurement --trend day
```

## 5. Command design

Keep existing defaults. Impact is local and opt-in. Scan previews the local recognition tool and exact input before execution. Support explicit row or column reading order, raw recognized text, structured evidence and optional focused excerpts.

## 6. Input rules

Use tracked regular JavaScript, TypeScript, package.json and tsconfig.json files in the selected Git scope. Read explicit local package exports as data. Follow relative imports and re-exports without loading project code. Skip third-party and generated directories. Use bounded local PDF, PNG and JPEG files. Recognize Excel dates only when the workbook supplies calendar formatting.

## 7. Output rules

Identify new diagnostics at the caller and the changed source. Show coverage limits. Report OCR page, position, confidence and reading order, with unrecognized pages disclosed. Account separately for missing or unusable metrics and comparison keys, with one-based example records.

## 8. Safety rules

Never load project configuration code, execute reviewed files, or send source or scans to a provider. Bind recognition confirmation to the input bytes and settings. Do not overwrite files. Keep ordinary document commands independent of OCR.

## 9. AI behavior

Use local OCR. Do not invoke a remote language model. Keep the existing AI review preview isolated from cross-file context.

## 10. Error cases

Explain missing local tooling, unsupported formats, excessive input, invalid page ranges, empty scans and conflicts between options. Treat partial analysis as partial coverage.

## 11. Help text

Include local prerequisites, effective scope and an example in action help.

## 12. Tests

Exercise Git index versus worktree isolation, re-exports, unchanged failures, false positives, scan preview, changed inputs, multi-column order, dates, cache-only formulas and numeric reference calculations.

## 13. Documentation

Update help, capability matrix, JSON contracts, developer and user guides, and changelog.

## 14. Acceptance criteria

Run the repository gate and task replays. Verify a local image-only document end to end. Use synthetic data and repository fixtures without real business inputs.

## 15. Open questions

Track unverified operating systems, advanced module resolution, handwriting and irregular page layouts separately.

## Paired measurements and exact boundaries

Run `zw data analyze samples.csv --metric x --correlate y --trace`. Show Pearson's linear correlation and Spearman's rank correlation on the same complete numeric pairs. Use average ranks for ties. Keep the existing JSON `coefficient` for Pearson and add `rankCoefficient`. Both are null for fewer than three pairs or either column constant. Count excluded rows only once. Do not infer causation or significance.

Preserve accepted decimal inputs through the centered products. Compute quartiles by linear interpolation and exclude values exactly on either 1.5 IQR fence from the outlier count. Exercise large offsets, tiny scales, negative correlations, duplicated values, gaps and both fences with independent references.

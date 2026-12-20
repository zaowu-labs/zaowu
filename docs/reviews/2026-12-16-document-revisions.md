# Local document revision checks

## Release workflow

[The status migration](../experience/ZW_STATUS_MIGRATION.md) now checks the original guide against its revision. The previous CLI returned `UNKNOWN_DOMAIN_ACTION` for `zw doc compare`. The expanded workflow passed 28 of 31 checks on that build and 31 of 31 after implementation. The three additional checks cover a strict replacement at line 5, its streamed context and an identical control.

## Independent checks

- Enumerating all 16,129 pairs of binary sequences through length six checked minimality against rolling dynamic programming. Replaying the reported blocks reconstructed the second sequence at three context settings.
- The [revision script](../../scripts/evaluation/revision_check.py) walked the first-parent history ending at `27fd7807448ff93735083d611ac8086361881253`. It compared 212 modified Markdown pairs containing 66,130 input lines. Both edit counts matched `git diff --minimal` for each pair, totaling 3,418 added or removed lines. Replaying the original text and edit records reconstructed every revision. This comparison checks counts and reconstruction. Repeated lines may have several optimal alignments.
- Generated input checked Word paragraphs against python-docx and five PDF pages against pdfplumber. A blank page and a literal footer matching a generated separator tested physical positions. Search and comparison agreed on the source evidence.
- On completely different 250,000-line text files the CLI delivered all 500,000 line records with V8 old space limited to 128 MiB. This limit applies to the CLI old generation. It excludes other process memory and the external verifier.

## Repeat

```sh
corepack pnpm build
corepack pnpm eval:workflows
python3 -B scripts/evaluation/revision_check.py --history --stress
```

History requires a full clone. The optional script uses the same Python environment as `reference_check.py`. The ordinary workflow uses workspace dependencies. Only local repository text and generated samples were evaluated. See [the experience specification](../experience/ZW_DOC_COMPARE.md) for limits on extraction, layout and repeated text.

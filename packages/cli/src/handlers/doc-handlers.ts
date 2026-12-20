import { jsonLines } from '../jsonl-output.js';
import { writeSearch } from '../search-output.js';
import { createResult } from '../output.js';
import {
  convertDocument,
  extractDocument,
  outlineDocument,
  prepareDocumentSearch,
  scanDocument,
  type ReadingOrder,
  summarizeDocument,
} from '@zaowu-labs/doc';
import {
  assertOperationPlanFingerprint,
  createContentOperationSubjects,
  createOperationPlan,
  formatConfirmation,
  formatLabeledList,
  formatOperationPlan,
  getValue,
  hasFlag,
  rawResult,
  requireTarget,
  resolveExportTarget,
  resolveFileTarget,
  result,
  withOperationPlan,
  ZaoWuError,
  type DomainActionHandler,
} from '../handler-utils.js';

export const handleDocSummary: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw doc summary'));
  const summary = await summarizeDocument(target, {
    focus: getValue(context.parsed, '--focus'),
    wholeWord: hasFlag(context.parsed, '--whole-word'),
    points: Number(getValue(context.parsed, '--points') ?? 3),
  });
  const human = [
    'ZaoWu Doc Summary',
    '',
    `File: ${summary.filePath}`,
    `Title: ${summary.title}`,
    'Method: local extractive summary (extracted line numbers)',
    ...(summary.focus ? ['Focus: ' + summary.focus] : []),
    ...(summary.wholeWord ? ['Match: whole word'] : []),
    `Lines: ${summary.lineCount}`,
    `Words: ${summary.wordCount}`,
    '',
    ...(summary.evidence?.length
      ? summary.evidence.map(
          (e) =>
            '[' +
            (e.page ? 'p.' + e.page + ' · ' : '') +
            'L' +
            e.line +
            (e.endLine ? '–' + e.endLine : '') +
            (e.section ? ' · ' + e.section : '') +
            '] ' +
            e.text +
            (e.partial ? ' … (partial excerpt)' : '')
        )
      : [summary.summary]),
  ].join('\n');

  return result(context, summary, human);
};

export const handleDocExtract: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw doc extract'));
  const extracted = await extractDocument(target);
  const human = () =>
    [
      'ZaoWu Doc Extract',
      '',
      'File: ' + extracted.filePath,
      'Code blocks: ' + extracted.codeBlockCount,
      '',
      formatLabeledList('Headings (' + extracted.headings.length + ')', extracted.headings),
      '',
      formatLabeledList('Links (' + extracted.links.length + ')', extracted.links),
      '',
      formatLabeledList(
        'Frontmatter',
        Object.entries(extracted.frontmatter).map(([key, value]) => key + ': ' + value)
      ),
    ].join('\n');

  return result(context, extracted, human);
};

export const handleDocOutline: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw doc outline'));
  const outline = await outlineDocument(target);
  const human = [
    'ZaoWu Doc Outline',
    '',
    `File: ${outline.filePath}`,
    '',
    ...(outline.outline.length > 0
      ? outline.outline.map(
          (item) =>
            `${'  '.repeat(item.level - 1)}- L${item.level} ${item.title} (line ${item.line})`
        )
      : ['No headings found.']),
  ].join('\n');

  return result(context, outline, human);
};

export const handleDocSearch: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw doc search'));
  const rawKeyword = args[1];
  const keyword = (rawKeyword || '').trim();

  if (!keyword) {
    throw new ZaoWuError({
      code: 'DOCUMENT_SEARCH_KEYWORD_REQUIRED',
      message: 'Search keyword is required.',
      why: '`zw doc search` needs a non-empty keyword.',
      fix: 'Run `zw doc search README.md install`.',
    });
  }

  const radius = getValue(context.parsed, '--context');
  const options = {
    context: radius ? Number(radius) : undefined,
    joinLines: hasFlag(context.parsed, '--join-lines'),
    wholeWord: hasFlag(context.parsed, '--whole-word'),
  };
  const records = await prepareDocumentSearch(target, keyword, options);
  if (hasFlag(context.parsed, '--jsonl')) return jsonLines(context, 'doc search', records);
  return writeSearch(context, records);
};

export const handleDocConvert: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw doc convert'));
  const outputPath = await resolveExportTarget(context, 'doc');
  const raw = hasFlag(context.parsed, '--raw');
  const format = getValue(context.parsed, '--format');
  // One options object for both the preview and the confirmed call: the
  // fingerprint the user confirms is computed from the preview, so the two
  // calls must be structurally unable to drift apart.
  const convertOptions = {
    outputPath,
    format:
      format === 'text'
        ? ('text' as const)
        : format === 'markdown'
          ? ('markdown' as const)
          : undefined,
  };
  const preview = await convertDocument(target, convertOptions);
  const operationPlan = createOperationPlan({
    risk: preview.outputPath ? 'medium' : 'low',
    confirmationRequired: Boolean(preview.outputPath && !context.yes),
    subjects: [
      `doc:${preview.inputPath}`,
      `format:${preview.format}`,
      ...createContentOperationSubjects(preview.content),
    ],
    reads: [preview.inputPath],
    writes: preview.outputPath ? [preview.outputPath] : [],
    notes: ['Document conversion writes require --yes when --output is used.'],
  });
  assertOperationPlanFingerprint(context, operationPlan);

  const converted =
    context.yes && preview.outputPath
      ? await convertDocument(target, {
          ...convertOptions,
          yes: true,
          expectedContent: preview.content,
        })
      : preview;
  const confirmCommand =
    preview.outputPath && !context.yes
      ? formatConfirmation(context.parsed, [
          'zw',
          'doc',
          'convert',
          ...(raw ? ['--raw'] : []),
          ...(format ? ['--format', format] : []),
          '--output',
          preview.outputPath,
          '--yes',
          '--plan-fingerprint',
          operationPlan.fingerprint,
          '--',
          target,
        ])
      : undefined;
  if (raw && !confirmCommand) return rawResult(converted.content);
  const human = [
    'ZaoWu Doc Convert',
    '',
    `Status: ${converted.status}`,
    `Input: ${converted.inputPath}`,
    `Output: ${converted.outputPath ?? 'stdout'}`,
    `Wrote file: ${converted.wroteFile ? 'yes' : 'no'}`,
    '',
    formatOperationPlan(operationPlan),
    ...(confirmCommand
      ? ['', 'To write exactly this converted output, run:', `  ${confirmCommand}`]
      : []),
    '',
    raw ? '' : converted.wroteFile ? 'Conversion complete.' : converted.content,
  ].join('\n');

  if (raw) return createResult(0, '', human);
  return result(context, withOperationPlan(converted, operationPlan), human);
};

export const handleDocScan: DomainActionHandler = async (args, context) => {
  const target = resolveFileTarget(context, requireTarget(args, 'zw doc scan'));
  const pages = getValue(context.parsed, '--pages');
  const layout = getValue(context.parsed, '--layout') as ReadingOrder | undefined;
  const focus = getValue(context.parsed, '--focus');
  const raw = hasFlag(context.parsed, '--raw');
  if (raw && focus !== undefined)
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: 'Raw scan text cannot include focused excerpts.',
      why: '--raw returns all recognized lines.',
      fix: 'Use --json for both text and evidence, or omit --focus.',
    });
  const scan = await scanDocument(target, {
    pages,
    layout,
    focus,
    yes: context.yes,
    expectedFingerprint: context.expectedPlanFingerprint,
    signal: context.signal,
  });
  const heading = [
    'ZaoWu Doc Scan',
    '',
    'File: ' + target,
    'Engine: Apple Vision (local macOS, requires Swift)',
    'Pages: ' + scan.requestedPages + ' · layout: ' + scan.layout,
  ];
  if (scan.status === 'preview') {
    const command = formatConfirmation(context.parsed, [
      'zw',
      'doc',
      'scan',
      ...(raw ? ['--raw'] : []),
      ...(pages ? ['--pages', pages] : []),
      ...(layout ? ['--layout', layout] : []),
      ...(focus ? ['--focus', focus] : []),
      '--yes',
      '--plan-fingerprint',
      scan.operationPlan.fingerprint,
      '--',
      target,
    ]);
    const preview = [
      ...heading,
      '',
      'No recognition has run.',
      formatOperationPlan(scan.operationPlan),
      '',
      'Run local OCR with:',
      '  ' + command,
    ].join('\n');
    return raw ? createResult(0, '', preview) : result(context, scan, preview);
  }
  if (raw)
    return rawResult(scan.pages.map((p) => p.lines.map((l) => l.text).join('\n')).join('\n\f\n'));
  return result(context, scan, () =>
    [
      ...heading,
      '',
      'Verify recognized text against the source. ? marks confidence below 0.7.',
      ...scan.pages.flatMap((p) => [
        '',
        'Page ' + p.page + ' / ' + scan.totalPages + ' · ' + p.order,
        ...(p.lines.length
          ? p.lines.map((l) => `${l.confidence < 0.7 ? '?' : ' '} L${l.line} ${l.text}`)
          : ['No text recognized on this page.']),
      ]),
      ...(focus
        ? [
            '',
            'Focus: ' + focus,
            ...(scan.evidence.length
              ? scan.evidence.map((e) => `[p.${e.page} L${e.line}] ${e.text}`)
              : ['No matching excerpts.']),
          ]
        : []),
    ].join('\n')
  );
};

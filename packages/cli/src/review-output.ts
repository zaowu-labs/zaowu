import { displayText } from './terminal.js';
import type { DevReviewResult, BranchReviewResult, ReviewImpact } from '@zaowu-labs/dev';
import type { OperationPlan } from '@zaowu-labs/core';
import { formatList, formatCounts, formatOperationPlan } from './handler-utils.js';

import { formatPublicApi } from './review-public-api.js';
import { formatFindings, reviewOverview, type reviewChecks } from './review-findings.js';

function formatImpact(impact: ReviewImpact) {
  const python = impact.python;
  if (!python) return formatTypeScriptImpact(impact);
  const advice = {
    'removed-export': 'Restore the function or update the import.',
    'missing-argument': 'Pass all required positional and keyword-only arguments.',
    'unexpected-keyword': 'Check the keyword name and positional-only parameters.',
    'too-many-positional': 'Check the argument count and pass keyword-only values by name.',
    'multiple-values': 'Pass each argument only once.',
  };
  const lines = [
    ...(impact.project ? formatTypeScriptImpact(impact) : []),
    'Python callers',
    `${impact.untracked ? 'Local' : 'Tracked'} sources ${python.files} (${python.changedSources} changed) · files checked ${python.consumers} · calls ${python.checkedCalls} · skipped ${python.skippedCalls}`,
    `New diagnostics ${python.issues.length + python.omitted} · incomplete ${python.incompleteConsumers}`,
    ...(python.dynamicCallsChecked
      ? [
          `Runtime spreads with a definite outcome · ${python.dynamicCallsChecked} included in checked calls`,
        ]
      : []),
    ...python.issues.map(
      (i) =>
        `- ${displayText(i.filePath)}:${i.line}:${i.column} (${i.kind}) · ${i.dynamicArguments ? 'No expansion can fix this call. ' : ''}${advice[i.kind]} Definition in ${displayText(i.source)}`
    ),
  ];
  if (python.omitted) lines.push('Additional diagnostics omitted · ' + python.omitted);
  if (python.skippedExamples?.length) {
    const reasons = {
      shadowed: 'A local binding shadows the function.',
      unresolved: 'The earlier target cannot be resolved.',
      dynamicArguments: 'The expanded arguments depend on runtime values or unsupported syntax.',
    };
    lines.push('Skipped calls to check manually');
    for (const { filePath, line, column, reason } of python.skippedExamples)
      lines.push(`- ${displayText(filePath)}:${line}:${column} · ${reasons[reason]}`);
    const omitted = python.skippedCalls - python.skippedExamples.length;
    if (omitted > 0) lines.push(`${omitted} more skipped calls.`);
  }
  if (python.incompleteConsumers)
    lines.push(
      'Check syntax or reduce file size before relying on these results.',
      ...python.incompleteFiles.map((name) => '  - ' + displayText(name))
    );
  return [
    ...lines,
    'Only direct local functions are checked. Test dynamic calls, decorators and unknown argument shapes separately.',
    '',
  ];
}
function formatTypeScriptImpact(impact: ReviewImpact) {
  const { project, issues, omitted, incompleteConsumers } = impact;
  if (!project && !impact.changedSources && !impact.changedManifests) {
    return [
      'Caller check skipped. The selected patch changes no tracked JS/TS, Python, package manifest or supported project configuration.',
      '',
    ];
  }
  const advice = {
    nullability: 'Guard the optional call or narrow the value before access. Test the absent case.',
    return: 'Check each return path, including empty inputs and early exits.',
    declaration: 'Check for duplicate declarations or conflicting local names.',
    syntax: 'Correct the syntax before checking downstream types.',
    arguments: 'Compare call arguments with the local signature.',
    assignment: 'Check the required fields and assigned type.',
    import: 'Check the exported name and local module path.',
    property: 'Check renamed fields and the receiver type.',
    comparison: 'Check the allowed values in this branch or switch. Test a replacement value.',
  };
  const lines = [
    'Local impact',
    `${impact.untracked ? 'Local' : 'Tracked'} sources ${impact.files} (${impact.changedSources} changed) · manifests ${impact.manifests} (${impact.changedManifests} changed)`,
    `Callers ${impact.consumers} · new diagnostics ${issues.length + omitted} · incomplete ${incompleteConsumers}`,
    `Workspace imports ${impact.workspaceImports} resolved, ${impact.unresolvedWorkspaceImports} unresolved · unresolved relative imports ${impact.unresolvedRelativeImports}`,
  ];
  if (impact.standaloneChecks)
    lines.push('Edited sources checked separately · ' + impact.standaloneChecks);
  if (impact.directChecks)
    lines.push('Additional direct checks of edited files · ' + impact.directChecks);
  if (project) {
    lines.push(
      `Project configurations ${project.configs} (${project.changedConfigs} changed, ${project.ignoredConfigs} ignored) · aliases ${project.aliasImports} resolved, ${project.unresolvedAliases} unresolved · outputs mapped to source ${project.mappedOutputs}`
    );
  }
  lines.push(
    'Only direct project settings are used. Run the project type checker for inherited settings, plugins and third-party types.'
  );
  if (incompleteConsumers)
    lines.push(
      issues.some((i) => i.kind === 'syntax')
        ? 'Syntax errors or missing local modules limit type checks.'
        : 'Missing local modules limited these callers to import checks.',
      ...impact.incompleteFiles.map((file) => '  - ' + displayText(file)),
      'Check untracked or generated modules before relying on the result.'
    );
  for (const item of issues) {
    const extra = item.sources.length > 3 ? ' (+' + (item.sources.length - 3) + ')' : '';
    const column = item.column ? ':' + item.column : '';
    lines.push(
      `- ${displayText(item.filePath)}:${item.line}${column} TS${item.code} (${item.kind}) · ${advice[item.kind]}`,
      item.sources.length === 1 && item.sources[0] === item.filePath
        ? '  Direct edit · ' + displayText(item.filePath)
        : '  Upstream changes · ' + item.sources.slice(0, 3).map(displayText).join(', ') + extra
    );
  }
  if (omitted) lines.push('Additional diagnostics omitted · ' + omitted);
  if (!issues.length && !incompleteConsumers)
    lines.push(
      impact.standaloneChecks
        ? 'No new supported diagnostics in the checked files.'
        : impact.consumers
          ? 'No new supported diagnostics in the checked callers.'
          : 'No tracked callers found for this change.'
    );
  return [...lines, ''];
}

export function formatReview(
  payload: DevReviewResult | BranchReviewResult,
  operationPlan: OperationPlan,
  checks: ReturnType<typeof reviewChecks>
) {
  const impact = payload.impact;
  return [
    'ZaoWu Dev Review',
    '',
    ...(payload.source === 'branch'
      ? [
          'Base ' +
            displayText(payload.range.baseRef) +
            ' · ' +
            payload.range.baseCommit.slice(0, 12),
          'Committed changes · ' +
            payload.range.mergeBase.slice(0, 12) +
            ' → ' +
            payload.range.headCommit.slice(0, 12),
          ...(!payload.summary.files.length
            ? ['No committed changes since the common ancestor.']
            : []),
        ]
      : [`Source: ${payload.source}`]),
    `Method: ${payload.method === 'ai-assisted' ? 'local heuristics + AI review' : payload.method === 'echo' ? 'local heuristics; Echo is a diagnostic, not a model' : impact ? 'local rules + local caller checks' : 'local heuristic rules'}`,
    payload.source === 'branch'
      ? 'Only committed changes since the common ancestor are included. Staged and working files are excluded.'
      : impact?.untracked
        ? `Scope: tracked changes plus ${impact.untracked.included.length} untracked sources or project files. ${impact.untracked.listedOnly} paths listed by name only.`
        : payload.source === 'staged'
          ? 'Scope: staged changes only. Unstaged edits and untracked files are excluded.'
          : impact
            ? 'Scope: tracked working changes and local caller checks. Untracked files are listed by name only.'
            : 'Scope: tracked diff patterns. Untracked files are listed by name only. Verify risk signals against the code and tests.',
    `Files: ${payload.summary.files.length}`,
    `Changes: +${payload.summary.additions}/-${payload.summary.deletions}`,
    '',
    ...reviewOverview(payload, checks),
    '',
    ...(impact?.publicApi ? formatPublicApi(impact.publicApi) : []),
    ...(impact ? formatImpact(impact) : []),
    'Categories:',
    formatCounts(payload.summary.categories),
    '',
    'Findings:',
    ...formatFindings(payload.findings),
    '',
    ...(payload.summary.untrackedFiles.length > 0
      ? [
          impact?.untracked ? 'Untracked paths:' : 'Untracked paths (names only):',
          formatList(
            payload.summary.untrackedFiles
              .slice(0, 20)
              .map((name) =>
                impact?.untracked
                  ? impact.untracked.included.includes(name)
                    ? `[included] ${displayText(name)}`
                    : `[name only] ${displayText(name)}`
                  : displayText(name)
              )
          ),
          ...(payload.summary.untrackedFiles.length > 20
            ? [
                (payload.summary.untrackedFiles.length === 21
                  ? '1 more path'
                  : String(payload.summary.untrackedFiles.length - 20) + ' more paths') +
                  '. Use --json for the complete list.',
              ]
            : []),
          '',
        ]
      : []),
    'Diff hunks:',
    ...(payload.diffHunks.length > 0
      ? payload.diffHunks
          .slice(0, 20)
          .map(
            (hunk) =>
              `- ${displayText(hunk.filePath)} ${hunk.header}: +${hunk.addedLines}/-${hunk.removedLines}`
          )
      : ['- none']),
    '',
    ...(payload.diffHunks.length > 20
      ? [
          (payload.diffHunks.length === 21
            ? '1 more hunk'
            : String(payload.diffHunks.length - 20) + ' more hunks') +
            '. Use --json for every hunk.',
          '',
        ]
      : []),
    'Recommended checks:',
    formatList(payload.recommendedChecks),
    '',
    formatOperationPlan(operationPlan),
  ].join('\n');
}

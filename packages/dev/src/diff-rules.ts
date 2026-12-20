import { gitCommandFinding } from './git-command-review.js';
import { normalizePath } from './changes.js';
import path from 'node:path';
import type { DevReviewFinding } from './contracts.js';
import type { ParsedDiffHunk } from './diff.js';
import { findingWriter, matchingLines } from './finding-set.js';
import { MAX_SCRIPT_LINE } from './script-fragments.js';
import { testInspector } from './test-evidence.js';
import { behaviorInspector } from './behavior.js';

const SENSITIVE_REVIEW_FILE_EXTENSIONS = new Set([
  '.bash',
  '.bat',
  '.cjs',
  '.cmd',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.mts',
  '.ps1',
  '.sh',
  '.ts',
  '.tsx',
  '.zsh',
]);

const SENSITIVE_REVIEW_FILE_NAMES = new Set([
  'eslint.config.js',
  'package.json',
  'pnpm-workspace.yaml',
  'tsconfig.json',
  'vitest.config.ts',
]);

const isSensitiveReviewFile = (filePath: string): boolean => {
  const normalized = normalizePath(filePath);
  const fileName = path.basename(filePath);

  if (SENSITIVE_REVIEW_FILE_NAMES.has(fileName)) {
    return true;
  }

  if (/^(?:\.github\/workflows|examples\/workflows)\//.test(normalized)) {
    return /\.ya?ml$/.test(normalized);
  }

  return SENSITIVE_REVIEW_FILE_EXTENSIONS.has(path.extname(fileName).toLowerCase());
};

const hasShellExecutionAdded = (line: string): boolean =>
  /(?:^|[^\w.])exec\s*\(/.test(line) ||
  /\b(?:execFile|execFileSync|spawn|spawnSync|execSync)\s*\(/.test(line);

const hasFileMutationAdded = (line: string): boolean =>
  /\b(?:writeFile|writeFileSync|appendFile|appendFileSync|rm|rmSync|unlink|unlinkSync)\s*\(/.test(
    line
  );

const hasNetworkAccessAdded = (line: string): boolean => /\bfetch\s*\(/.test(line);

const hasSecretLikeLiteralAdded = (line: string): boolean =>
  /\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{20,})\b/.test(
    line
  ) ||
  /\b(?:api[_-]?key|token|secret|password)\b\s*[:=]\s*['"](?!(?:test|example|dummy|placeholder|redacted|set|missing)[\w-]*['"])[^'"]{16,}['"]/i.test(
    line
  );

const hasFocusedTestAdded = (line: string): boolean =>
  /\b(?:it|describe|test)\.only\s*\(/.test(line);

interface DiffHeuristicRule {
  predicate: (line: string) => boolean;
  /** Literal and command checks need the original strings. Calls use executable text. */
  input: 'raw' | 'code';
  priority: DevReviewFinding['priority'];
  category: DevReviewFinding['category'];
  title: string;
  detail: string;
}

const DIFF_HEURISTIC_RULES: readonly DiffHeuristicRule[] = [
  {
    predicate: hasShellExecutionAdded,
    input: 'code',
    priority: 'high',
    category: 'execution',
    title: 'Shell execution added',
    detail:
      'This call may start a process. Check its arguments, shell options and confirmation behavior.',
  },
  {
    predicate: hasFileMutationAdded,
    input: 'code',
    priority: 'medium',
    category: 'filesystem',
    title: 'File mutation added',
    detail:
      'Added code appears to write or delete files; confirm it cannot silently overwrite user data.',
  },
  {
    predicate: hasNetworkAccessAdded,
    input: 'code',
    priority: 'medium',
    category: 'network',
    title: 'Network access added',
    detail: 'Added code appears to access the network; confirm preview and user consent behavior.',
  },
  {
    predicate: hasFocusedTestAdded,
    input: 'code',
    priority: 'high',
    category: 'test',
    title: 'Focused test committed',
    detail: 'A focused test marker was added and would narrow the test run.',
  },
  {
    predicate: hasSecretLikeLiteralAdded,
    input: 'raw',
    priority: 'high',
    category: 'security',
    title: 'Secret-like literal added',
    detail:
      'Added code appears to contain a credential-like literal; move secrets to environment variables and rotate any exposed value.',
  },
];

export const addDiffHeuristicFindings = (
  findings: DevReviewFinding[],
  hunks: readonly ParsedDiffHunk[]
): ReadonlySet<string> => {
  const testEdits = new Set<string>();
  const addFinding = findingWriter(findings);
  const inspectBehavior = behaviorInspector();
  for (const hunk of hunks) {
    if (hunk.addedLines + hunk.removedLines > 80) {
      addFinding({
        severity: 'warning',
        priority: 'medium',
        category: 'quality',
        title: 'Large diff hunk',
        detail:
          'This hunk is large enough to hide review risk; consider splitting it before merge.',
        filePath: hunk.filePath,
        hunkHeader: hunk.header,
      });
    }

    const python = /\.py$/i.test(hunk.filePath);
    const test = testInspector(hunk, testEdits);
    if (!python && !isSensitiveReviewFile(hunk.filePath)) continue;
    const behavior = inspectBehavior(hunk, test?.inspect);
    test?.report(addFinding);
    for (const finding of behavior.findings) findings.push(finding);
    if (python) continue;
    for (const rule of DIFF_HEURISTIC_RULES) {
      const lines = rule.input === 'raw' ? hunk.addedText : behavior.code;
      const matches = matchingLines();
      for (const [i, line] of lines.entries()) {
        const useCalls =
          behavior.calls &&
          rule.input === 'code' &&
          rule.category !== 'test' &&
          (hunk.resolvedCalls || hunk.addedText[i].length <= MAX_SCRIPT_LINE);
        if (useCalls ? behavior.calls?.get(i)?.has(rule.category) : rule.predicate(line))
          matches.record(hunk.addedLineNumbers[i]);
      }
      const location = matches.location();
      if (!location) continue;

      addFinding({
        severity: 'warning',
        priority: rule.priority,
        category: rule.category,
        title: rule.title,
        detail: rule.detail,
        filePath: hunk.filePath,
        hunkHeader: hunk.header,
        ...location,
      });
    }
    const git = gitCommandFinding(hunk, behavior.code, hasShellExecutionAdded);
    if (git) addFinding(git);
  }
  return testEdits;
};

import { matchingLines } from './finding-set.js';
import { isTestFile } from './changes.js';
import type { DevReviewFinding } from './contracts.js';
import type { ParsedDiffHunk } from './diff.js';

const hasDestructiveGitCommandAdded = (line: string): boolean =>
  /\bgit\s+(?:(?:reset\s+--hard|push\s+--force(?:-with-lease)?|clean\s+-(?![A-Za-z]*n)[A-Za-z]*[fd][A-Za-z]*)\b|checkout\s+--(?=\s|["'`]|$))/.test(
    line
  ) ||
  (/\bgit\b/.test(line) &&
    (/[`'"]reset[`'"]\s*,\s*[`'"]--hard[`'"]/.test(line) ||
      /[`'"]push[`'"]\s*,\s*[`'"]--force(?:-with-lease)?[`'"]/.test(line) ||
      /[`'"]clean[`'"]\s*,\s*[`'"]-(?![A-Za-z]*n)[A-Za-z]*[fd][A-Za-z]*[`'"]/.test(line) ||
      /[`'"]checkout[`'"]\s*,\s*[`'"]--[`'"]/.test(line)));

// Diff fixtures often contain complete lines of source, even calls to
// subprocess APIs. Require a diff marker inside one literal, a declaration
// or assertion, and no actual command invocation in executable code.
function isTestPatchLiteral(
  raw: string,
  code: string,
  hasShellExecutionAdded: (line: string) => boolean
) {
  if (
    !/^(?:const\s+[\w$]+\s*=|expect\s*\()/.test(code) ||
    !code.includes('""') ||
    hasShellExecutionAdded(code) ||
    /\b(?:git|run|shell)\s*\(/.test(code)
  )
    return false;
  const literal = /(['"`])[-+](?:\\.|(?!\1)[^\\])*\1/g;
  const rest = raw.replace(literal, '');
  return rest !== raw && !hasDestructiveGitCommandAdded(rest);
}

// Only simple property chains and a single, complete string operand qualify.
// Keep concatenation, command variables and additional calls conservative.
function checksLiteral(text: string, code: string) {
  if (text.length > 16384 || !/['"]/.test(text) || text.includes('`')) return false;
  const expression = code.replace(/[,;]$/, '').trim();
  const assertion = /^(?:assert(?:\.ok)?|expect)\(\s*(.+)\s*\)$/.exec(expression);
  return /^[\w$]+(?:\??\.[\w$]+)*\??\.(?:includes|startsWith|endsWith)\(\s*""\s*\)$/.test(
    assertion?.[1].trim() ?? expression
  );
}

// Formatters commonly put the executable, argument array and flags on
// separate lines. Inspect only a bounded prefix of one added call.
function splitInvocation(hunk: ParsedDiffHunk, code: string, index: number) {
  if (!/\b(?:execFileSync|execFile|spawnSync|spawn)\s*\(/.test(code)) return false;
  const { addedText, addedLineNumbers } = hunk;
  const opening = addedText[index].match(/\b(?:execFileSync|execFile|spawnSync|spawn)\s*\([^()]*$/);
  if (!opening) return false;
  let call = opening[0];
  for (let next = index + 1; next < Math.min(addedText.length, index + 7); next++) {
    if (
      addedLineNumbers[next] !== addedLineNumbers[next - 1] + 1 ||
      call.length + addedText[next].length > 4096
    )
      break;
    call += ' ' + addedText[next];
    const match =
      /^(?:execFileSync|execFile|spawnSync|spawn)\s*\(\s*(['"])git\1\s*,\s*\[\s*(['"])(reset|checkout|clean|push)\2\s*,\s*(['"])([-\w]+)\4/.exec(
        call
      );
    if (match) return hasDestructiveGitCommandAdded(match[0]);
  }
  return false;
}

export function gitCommandFinding(
  hunk: ParsedDiffHunk,
  code: string[],
  shell: (line: string) => boolean
): DevReviewFinding | undefined {
  const matches = matchingLines();
  let note: DevReviewFinding | undefined;
  const test = isTestFile(hunk.filePath);
  const script = /\.[cm]?[jt]sx?$/i.test(hunk.filePath);
  for (const [index, line] of hunk.addedText.entries()) {
    const executable = code[index].trim();
    const invocation = script && splitInvocation(hunk, executable, index);
    if (!invocation && !hasDestructiveGitCommandAdded(line)) continue;
    const at = {
      filePath: hunk.filePath,
      hunkHeader: hunk.header,
      line: hunk.addedLineNumbers[index],
    };
    const comparison = script && checksLiteral(line, executable);
    const standalone = /^""\s*[,;]?$/.test(executable) && !code[index - 1]?.trimEnd().endsWith('(');
    if (
      !invocation &&
      (comparison || (test && (standalone || isTestPatchLiteral(line, executable, shell))))
    ) {
      note ??= {
        ...at,
        severity: 'info',
        priority: 'low',
        category: 'git',
        title: comparison ? 'Git command in a comparison' : 'Git command in a test literal',
        detail: comparison
          ? 'This line checks for command text. Verify where the compared value is used.'
          : 'Check whether this example is only expected text or is passed to a subprocess.',
      };
      continue;
    }
    matches.record(at.line);
  }
  const location = matches.location();
  if (!location) return note;
  return {
    filePath: hunk.filePath,
    hunkHeader: hunk.header,
    ...location,
    severity: 'warning',
    priority: 'high',
    category: 'git',
    title: 'Destructive Git command added',
    detail:
      'Check that reset, clean or force push requires explicit consent and cannot discard user work unexpectedly.',
  };
}

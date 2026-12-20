import { addDiffHeuristicFindings } from './diff-rules.js';
import type { DevReviewFinding } from './contracts.js';
import { describe, it, expect } from 'vitest';
import { prepareDevAiReview } from './ai-assist.js';
import { behaviorInspector } from './behavior.js';
import { parseGitPatch } from './diff.js';

const patch = (changes: string[], file = 'order.ts') =>
  ['diff --git a/' + file + ' b/' + file, '@@ -20,4 +31,4 @@', ...changes].join('\n');
const review = (changes: string[], file?: string) =>
  behaviorInspector()(parseGitPatch(patch(changes, file)).hunks[0]);

describe('local changes in behavior', () => {
  it('aligns adjacent expressions by operand and line despite insertions', () => {
    const { findings } = review([
      '-return amount >= 100;',
      '-if (ready && done) {',
      '+// note',
      '+if (ready || done) {',
      '+return amount>100;',
    ]);
    expect(findings).toMatchObject([
      { line: 32, ruleId: 'logic' },
      { line: 33, ruleId: 'boundary' },
    ]);
    expect(findings[1].detail).toContain('>= → >');
  });
  it.each([
    ['return n >= 50;', 'return n >= 60;', 'threshold'],
    ['return n < 2;', 'return n >= 2;', 'direction'],
    ['const data = await (pending);', 'const data = (pending);', 'await'],
    ['return count ?? 1;', 'return count || 1;', 'fallback'],
    ['if (v === "hidden")', 'if (v !== "hidden")', 'equality'],
  ])('checks %s', (before, after, ruleId) => {
    const diff = patch(['-' + before, '+' + after]);
    const result = review(['-' + before, '+' + after]);
    expect(result.findings).toMatchObject([{ line: 31, ruleId }]);
    expect(JSON.stringify(result.findings)).not.toContain('hidden');
    expect(JSON.stringify(prepareDevAiReview(diff).evidence)).not.toContain('hidden');
  });
  it.each(
    [
      ['-return n > 1;', ' context', '+return n >= 1;'],
      ['-return n > 1;', '-return n > 1;', '+return n >= 1;'],
      ['-return n > 1;', '+return x >= 2;'],
      ['-return n > 1_000;', '+return n > 1000;'],
      ['-// return n < 0;', '+// return n <= 0;'],
      ['-const label = "x < 0";', '+const label = "x <= 0";'],
      ['-const pattern = /a>=b/;', '+const pattern = /a>b/;'],
      ['-return value > 1.25;', '+return value > 1.250;'],
    ].map((changes) => [changes])
  )('abstains on unrelated or ambiguous replacements %s', (changes) => {
    expect(review(changes).findings).toEqual([]);
  });
  it.each([
    ['v > 1.25', 'v > 2.25'],
    ['v > ((1.25))', 'v > 2.25'],
    ['return -(1.25) < dt', 'return (-.125) < dt'],
    ['v <= (-1.25)', 'v <= (-(1.26))'],
    ['dt <= 1.25e-3', 'dt <= 1.5e-3'],
    ['return dt < 0.75;', 'return dt < -.75;'],
    ['if (0.001_5 <= dt)', 'if (0.002_0 <= dt)'],
    ['if dt > -1:', 'if dt > +1:'],
    ['return -1.5 <= dt', 'return -1e-2 <= dt'],
    ['return 9007199254740992 < dt', 'return 9007199254740993 < dt'],
    ['x > 1e-200', 'x > 1e-201'],
    ['return 1. < dt', 'return .99 < dt'],
    ['return dt >= 3E+3', 'return dt >= 3_001'],
  ])('matches isolated numeric limits in %s', (before, after) => {
    for (const file of ['sample.js', 'sample.ts', 'sample.py']) {
      const signals = review(['-' + before, '+' + after], file).findings;
      expect(signals).toMatchObject([{ ruleId: 'threshold', line: 31 }]);
      expect(JSON.stringify(signals)).not.toContain('900719925474099');
    }
  });
  it.each([
    ['v > 0.025', 'v > 25e-3'],
    ['return 1_025.0 < v', 'return 1.025E3 < v'],
    ['v > +0.0', 'v > -0'],
    ['dt > .25', 'dt > 0.2_5'],
    ['dt + 1.5 > v', 'dt + 2.5 > v'],
    ['v > dt - 1.5', 'v > dt - 2.5'],
    ['dt > 1.2 * scale', 'dt > 1.3 * scale'],
    ['dt >= 0x20', 'dt >= 0x30'],
    ['dt >= ((-0.1))', 'dt >= -1e-1'],
    ['dt + (1) > n', 'dt + (2) > n'],
    ['scale(1) > n', 'scale(2) > n'],
    ['dt < (1) * rate', 'dt < (2) * rate'],
    ['dt < (1 + x)', 'dt < (2 + x)'],
    ['const y = -1.25', 'const y = -1.30'],
    ['dt > 1e+', 'dt > 2e+'],
    ['msg = "dt > 1.1"', 'msg = "dt > 1.2"'],
  ])('skips equivalent or uncertain limits in %s', (before, after) => {
    for (const file of ['sample.js', 'sample.py'])
      expect(review(['-' + before, '+' + after], file).findings).toEqual([]);
  });
  it.each([
    ['v >= 9007199254740992n', 'v >= 9_007_199_254_740_993n', true],
    ['return -0x10n < x', 'return (-17n) < x', true],
    ['v > 0o21n', 'v > 0b1_0000n', true],
    ['v > 0xCA_FEn', 'v > 51_966n', false],
    ['v > 0o20n', 'v > (0b1_0000n)', false],
    ['v > 0n', 'v > -0n', false],
    ['v > 10', 'v > 11n', false],
    ['v > 1.0n', 'v > 1.1n', false],
    ['v > +1n', 'v > +2n', false],
    ['v > 0b12n', 'v > 0b13n', false],
    ['v > 10n * scale', 'v > 11n * scale', false],
    ['const msg = "v > 1n"', 'const msg = "v > 2n"', false],
  ])('handles exact BigInt operands in %s', (oldValue, newValue, changed) => {
    const edits = ['-' + oldValue, '+' + newValue];
    for (const name of ['sizes.js', 'sizes.ts']) {
      const findings = review(edits, name).findings;
      expect(findings.map((f) => f.ruleId)).toEqual(changed ? ['threshold'] : []);
      expect(JSON.stringify(findings)).not.toContain('900719925474099');
    }
    expect(review(edits, 'sizes.py').findings).toEqual([]);
  });
  it.each(['ts', 'js', 'py'])('checks every understood change in one %s guard', (ext) => {
    const join = ext === 'py' ? ['and', 'or'] : ['&&', '||'];
    const result = review(
      [
        '-return x >= 12345 ' + join[0] + ' x < 98765',
        '+return x > 12346 ' + join[1] + ' x <= 98764',
      ],
      'guard.' + ext
    );
    expect(result.findings.map((f) => f.ruleId)).toEqual(['boundary', 'threshold', 'logic']);
    expect(result.findings.every((f) => f.line === 31)).toBe(true);
    expect(result.findings[0].detail).toContain('2 operators changed');
    expect(result.findings[1].detail).toContain('2 numeric limits changed');
    expect(JSON.stringify(result.findings)).not.toMatch(/1234|9876/);
    expect(
      review(['-dt > 1.2', '+dt >= 1.3'], 'sample.' + ext).findings.map((f) => f.ruleId)
    ).toEqual(['boundary', 'threshold']);
  });
  it('handles chained Python bounds and equivalent endpoints', () => {
    expect(
      review(['-if 0.25 < x < 50:', '+if 25e-2 <= x > 51:'], 'check.py').findings.map(
        (f) => f.ruleId
      )
    ).toEqual(['boundary', 'direction', 'threshold']);
  });
  it.each([
    ['x > 1 && x < 50', 'x >= 2 && y <= 51'],
    ['x > 1 && x < 50', 'x >= 2 && x <= 51n'],
    ['x > 1 && x < 50', 'x >= 2 && x <= 51 * factor'],
    ['x > 1 && x < 50', 'x >= 2 && x == 51'],
  ])('does not partially explain a compound rewrite to %s', (old, next) => {
    expect(review(['-' + old, '+' + next]).findings).toEqual([]);
  });
  it.each([
    ['return x >= 20 && x < 50', 'return x < 50 && x >= 2e1', 'ts'],
    ['if (x >= 20) and (x < 50):', 'if (x < 50) and (x >= 20):', 'py'],
    ['const check = 20n > x || 5n < x;', 'const check = 5n < x || 20n > x;', 'js'],
    ['x >= 1 && x >= 2', 'x >= 2 && x >= 1', 'ts'],
  ])('ignores reordering simple bounds in %s', (before, after, ext) => {
    expect(review(['-' + before, '+' + after], 'guard.' + ext).findings).toEqual([]);
  });
  it.each([
    ['next() > 0 && next() < 1', 'next() < 1 && next() > 0'],
    ['item.x > 0 && item.x < 1', 'item.x < 1 && item.x > 0'],
    ['x > 0 && y < 1', 'x < 1 && y > 0'],
    ['x > 0 && x < 1', 'x < 1 || x > 0'],
    ['x > 0 && x < 1', 'x < 1 && x >= 0'],
    ['x > 0 && x < 1 || done', 'x < 1 && x > 0 || done'],
    ['ok(x > 0) && (x < 1)', 'ok(x < 1) && (x > 0)'],
    ['x > 0 && x < 1', 'x < 2 && x > 0'],
  ])('keeps changes to nontrivial or effectful expressions in %s', (before, after) => {
    expect(review(['-' + before, '+' + after]).findings.length).toBeGreaterThan(0);
  });
  it.each(['if (x ', 'x > 1 && x ', 'return x < 3 || y '])(
    'handles incomplete patch lines ending at an operator after %s',
    (prefix) => {
      for (const file of ['sample.ts', 'sample.js', 'sample.py'])
        expect(review(['-' + prefix + '<', '+' + prefix + '<='], file).findings).toMatchObject([
          { ruleId: 'boundary' },
        ]);
    }
  );
  it('honors language-specific comments and division', () => {
    expect(review(['-// dt > 1.1', '+// dt > 1.2']).findings).toEqual([]);
    expect(review(['-# dt > 1.1', '+# dt > 1.2'], 'dt.py').findings).toEqual([]);
    expect(
      review(['-return t // dt > 1.1', '+return t // dt > 1.2'], 'dt.py').findings
    ).toMatchObject([{ ruleId: 'threshold' }]);
    expect(review([' /*', '-dt > 1.1', '+dt > 1.2', ' */']).findings).toEqual([]);
    expect(review([' const demo = `', '-dt > 1.1', '+dt > 1.2', ' `;']).findings).toEqual([]);
  });
  it('does not infer JavaScript behavior from Markdown and ignores literal examples', () => {
    expect(review(['-if(x>0)', '+if(x>=0)'], 'demo.md').findings).toEqual([]);
    const { code } = review([
      '+const s="fetch(x)";',
      '+/* fetch(x)',
      '+fetch(x) */',
      '+const t=`fetch(x)${fetch(url)}`;',
      '+fetch(url) // fetch(again)',
    ]);
    expect(code.map((c) => c.match(/fetch/g)?.length ?? 0)).toEqual([0, 0, 0, 1, 1]);
  });
});

it('distinguishes a test preview from actual Git execution without masking a later call', () => {
  const check = (...lines: string[]) => {
    const items: DevReviewFinding[] = [];
    addDiffHeuristicFindings(items, parseGitPatch(patch(lines, 'git.test.ts')).hunks);
    return items.filter((item) => item.category === 'git');
  };
  const preview = "+  'Preview: git reset --hard HEAD',";
  expect(check(preview)).toMatchObject([{ severity: 'info' }]);
  expect(check(preview, '+execSync("git reset --hard HEAD");')).toMatchObject([
    { severity: 'warning', line: 32 },
  ]);
  expect(check('+execSync(', preview, '+);')).toMatchObject([{ severity: 'warning' }]);
  const literal = '+const example = "+execSync(\'git reset --hard\')";';
  expect(check(literal)).toMatchObject([{ severity: 'info' }]);
  expect(check('+expect(parse("+git checkout -- foo")).toBeTruthy();')).toMatchObject([
    { severity: 'info' },
  ]);
  expect(check(literal, '+expect(execSync("git checkout -- foo")).toThrow()')).toMatchObject([
    { severity: 'warning', line: 32 },
  ]);
  expect(check('+const cmd="git reset --hard";')).toMatchObject([{ severity: 'warning' }]);
  expect(check('+execSync("git clean -nd");')).toEqual([]);
  expect(check('+execSync("git clean -fd");')).toMatchObject([{ severity: 'warning' }]);
  expect(() => parseGitPatch('\n'.repeat(250001))).toThrow('too many lines');
});

describe('review of command text in JS and TS', () => {
  const findings = (...changes: string[]) => {
    const items: DevReviewFinding[] = [];
    addDiffHeuristicFindings(items, parseGitPatch(patch(changes, 'verify.mjs')).hunks);
    return items.filter((item) => item.category === 'git');
  };
  const check = `+  plan?.executes?.includes('git reset --hard HEAD'),`;
  it('keeps membership checks visible without treating them as execution', () => {
    for (const example of [
      check,
      `+assert(messages.includes("git clean -fd"));`,
      `+expect(messages.includes("git clean -fd"));`,
      `+line.endsWith('git push --force')`,
    ]) {
      expect(findings(example)).toMatchObject([
        { severity: 'info', priority: 'low', title: 'Git command in a comparison' },
      ]);
    }
  });
  it.each([
    `+const cmd="git reset --hard";`,
    `+log.includes('git clean -fd') && run('git clean -fd');`,
    `+log.includes('git reset --hard ' + name);`,
    '+log.includes(`git reset --hard ${ref}`);',
    `+assert(run('git reset --hard').includes('ok'));`,
    `+expect(run('git reset --hard').includes('ok'));`,
    `+execSync("git push --force");`,
    `+execFile("git", ["clean", "-fd"]);`,
  ])('keeps the actual warning for %s', (actual) => {
    expect(findings(check, actual)).toMatchObject([
      { severity: 'warning', priority: 'high', line: 32 },
    ]);
  });
  it('recognizes formatted argument arrays and locates the call', () => {
    expect(
      findings(
        check,
        '+spawn("other");',
        '+execFileSync(',
        `+  'git',`,
        '+  [',
        `+   "reset",`,
        `+   "--hard"`,
        '+]);'
      )
    ).toMatchObject([{ severity: 'warning', line: 33 }]);
    expect(findings('+execFileSync("git", [', '+"clean",', '+"-nd"]);')).toEqual([]);
    expect(findings('+execFileSync("other", [', '+"clean",', '+"-fd"]);')).toEqual([]);
    expect(findings('+execFileSync("git", [', '+"clean",', ' unchanged', '+"-fd"]);')).toEqual([]);
  });
});

describe('Python patch hints', () => {
  it.each([
    ['return total // 10 >= 2', 'return total // 10 > 2', 'boundary'],
    ['if a and b:', 'if a or b:', 'logic'],
    ['return await query()', 'return query()', 'await'],
    ['return 3 if x >= 42 else 1', 'return 3 if x >= 40 else 1', 'threshold'],
    ['if x == None:', 'if x != None:', 'equality'],
  ])('compares %s', (old, current, ruleId) => {
    const changes = ['-' + old, '+' + current];
    expect(review(changes, 'api.py').findings).toMatchObject([{ ruleId, line: 31 }]);
  });
  it('carries docstring state through unchanged hunk context on both sides', () => {
    const edit = [
      ' def compare(x):',
      '     """Example',
      '-    x > 3',
      '+    x >= 3',
      '     """',
      '-    return x > 3',
      '+    return x >= 3',
    ];
    expect(review(edit, 'scores.py').findings).toMatchObject([{ ruleId: 'boundary', line: 35 }]);
  });
  it('leaves quoted examples and comments alone', () => {
    expect(
      review(['-# if a and b:', '+# if a or b:', "-msg = 'n < 1'", "+msg = 'n <= 1'"], 'api.py')
        .findings
    ).toEqual([]);
    expect(
      review(['-"""', '-x > 5', '-"""', '+"""', '+x >= 5', '+"""'], 'api.py').findings
    ).toEqual([]);
  });
});

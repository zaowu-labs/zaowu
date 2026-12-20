// An independent, test-only syntax oracle. The patch reader never loads
// TypeScript or resolves imports from the repository being reviewed.
import ts from 'typescript';
import { expect, it } from 'vitest';
import type { DevReviewFinding } from './contracts.js';
import { addDiffHeuristicFindings } from './diff-rules.js';
import { parseGitPatch } from './diff.js';

const examples = [
  'N(url);',
  'N?.(x);',
  'obj?.N?.(x);',
  '(N)(x);',
  'obj["N"](x);',
  '(obj.N)(x);',
  'N!(x);',
  'N?.<T>(x);',
  'N<Map<X,Y>>(x);',
  'N\n(x);',
  'N /* x */ (x);',
  'const a = 1 ? N(x) : null;',
  'const a = test ?\n N(x) : prev;',
  'function run(){ return N(x); }',
  'if (N(x)) {}',
  'class A { N(): void {} }',
  'class A { async N<T>() {} }',
  'class A { *N(){} }',
  'interface I { N(x: X): void; }',
  'type X = { N<T>(): T };',
  'export function N() {}',
  'function N(x = N(x)) {}',
  'console.log("N(x)");',
  '() => N(x)',
  'obj.N<T>(x)',
  'declare function N<T>(x:T):T;',
  'new C(N(4))',
  'N(x)\n{ const a=1 }',
];

function reference(code: string, name: string) {
  const source = ts.createSourceFile('input.ts', code, ts.ScriptTarget.Latest, true);
  const lines: number[] = [];
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node)) {
      let target: ts.Expression = node.expression;
      while (ts.isParenthesizedExpression(target) || ts.isNonNullExpression(target))
        target = target.expression;
      const label = ts.isElementAccessExpression(target)
        ? target.argumentExpression
        : ts.isPropertyAccessExpression(target)
          ? target.name
          : target;
      if ((ts.isIdentifier(label) || ts.isStringLiteral(label)) && label.text === name)
        lines.push(source.getLineAndCharacterOfPosition(label.getStart(source)).line + 1);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return lines;
}

it.each([
  ['fetch', 'network'],
  ['spawn', 'execution'],
  ['writeFile', 'filesystem'],
])('matches TypeScript call locations for %s', (name, category) => {
  for (const template of examples) {
    const code = template.replaceAll('N', name);
    const lines = code.split('\n');
    const patch = [
      'diff --git a/input.ts b/input.ts',
      '@@ -0,0 +1,' + lines.length + ' @@',
      ...lines.map((line) => '+' + line),
    ];
    const findings: DevReviewFinding[] = [];
    addDiffHeuristicFindings(findings, parseGitPatch(patch.join('\n')).hunks);
    expect(
      findings.filter((f) => f.category === category).map((f) => f.line),
      code
    ).toEqual(reference(code, name));
  }
});

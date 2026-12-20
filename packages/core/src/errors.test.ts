import ts from 'typescript';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isKnownZaoWuErrorCode, ZAOWU_ERROR_CODES, ZaoWuError } from './index';

// Only a property value can name a runtime code. A parameter such as
// code: 'EPIPE' | 'ENOSPC' describes the operating system's types.
function literalCodes(content: string) {
  const source = ts.createSourceFile('source.ts', content, ts.ScriptTarget.Latest);
  const codes: string[] = [];
  function record(value: ts.Expression) {
    if (
      ts.isAsExpression(value) ||
      ts.isParenthesizedExpression(value) ||
      ts.isSatisfiesExpression(value) ||
      ts.isTypeAssertionExpression(value)
    ) {
      record(value.expression);
    } else if (ts.isConditionalExpression(value)) {
      record(value.whenTrue);
      record(value.whenFalse);
    } else if (ts.isStringLiteralLike(value) && /^[A-Z0-9_]+$/.test(value.text)) {
      codes.push(value.text);
    }
  }
  function visit(node: ts.Node) {
    if (
      ts.isPropertyAssignment(node) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteralLike(node.name)) &&
      node.name.text === 'code'
    )
      record(node.initializer);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return codes;
}

const rootDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const readSourceFiles = async (directory: string): Promise<string[]> => {
  const entries = await readdir(directory, {
    withFileTypes: true,
  });
  const files: string[] = [];

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      if (['coverage', 'dist', 'node_modules'].includes(entry.name)) {
        continue;
      }

      files.push(...(await readSourceFiles(entryPath)));
      continue;
    }

    if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      files.push(entryPath);
    }
  }

  return files;
};

describe('ZaoWuError', () => {
  it('formats expected errors for human-readable output', () => {
    const error = new ZaoWuError({
      code: 'NO_STAGED_CHANGES',
      message: 'No staged changes found.',
      why: '`zw dev commit` reads staged Git changes by default.',
      fix: 'Run `git add .` and try again.',
    });

    expect(error.formatHuman()).toBe(`Error: No staged changes found.

Why:
\`zw dev commit\` reads staged Git changes by default.

How to fix:
Run \`git add .\` and try again.`);
  });

  it('formats expected errors for JSON output', () => {
    const error = new ZaoWuError({
      code: 'NO_STAGED_CHANGES',
      message: 'No staged changes found.',
      exitCode: 2,
    });

    expect(JSON.parse(error.formatJSON())).toEqual({
      error: {
        code: 'NO_STAGED_CHANGES',
        message: 'No staged changes found.',
        why: null,
        fix: null,
        exitCode: 2,
      },
    });
  });

  it('keeps a registry of stable error codes', () => {
    expect(isKnownZaoWuErrorCode('NO_STAGED_CHANGES')).toBe(true);
    expect(isKnownZaoWuErrorCode('NOT_A_REAL_CODE')).toBe(false);
  });

  it('distinguishes runtime properties from comments, type unions and strings', () => {
    expect(
      literalCodes(`
      function io(code: 'EPIPE' | 'ENOSPC') { return {code}; }
      // code: 'COMMENT'
      const hint = "code: 'EXAMPLE'";
      throw new ZaoWuError({code: 'UNKNOWN_CODE'});
      const other = {"code": flag ? "SOMETHING_ELSE" : ("LAST" as const)};
   `)
    ).toEqual(['UNKNOWN_CODE', 'SOMETHING_ELSE', 'LAST']);
  });

  it('registers every expected error code used in source', async () => {
    const files = await readSourceFiles(path.join(rootDirectory, 'packages'));
    const usedCodes = new Set<string>();

    for (const file of files) {
      const content = await readFile(file, 'utf8');

      if (content.includes('code')) for (const code of literalCodes(content)) usedCodes.add(code);
    }

    expect([...usedCodes].sort()).toEqual(
      [...ZAOWU_ERROR_CODES].filter((code) => usedCodes.has(code)).sort()
    );
  });

  it('keeps error code documentation synchronized with the registry', async () => {
    const documentation = await readFile(
      path.join(rootDirectory, 'docs', 'ERROR_CODES.md'),
      'utf8'
    );
    const documentedCodes = [
      ...new Set([...documentation.matchAll(/\|\s+`([A-Z0-9_]+)`/g)].map((match) => match[1])),
    ].sort();

    expect(documentedCodes).toEqual([...ZAOWU_ERROR_CODES].sort());
  });
});

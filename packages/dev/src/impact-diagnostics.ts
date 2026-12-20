import { createHash } from 'node:crypto';
import type ts from 'typescript';
import type { ImpactIssue } from './impact.js';

// Invalid indexed reads, tuple slots, type queries and writes. A field
// rename can change an inferred receiver's printed shape in all its callers.
const indexed = new Set([2493, 2514, 2536, 2537, 2538, 2542, 7015, 7052, 7053]);
export const kindOf = (code: number): ImpactIssue['kind'] | undefined => {
  if ([2305, 2306, 2307, 2459, 2613, 2614, 2724, 1192].includes(code)) return 'import';
  if ([2345, 2554, 2555, 2575, 2769, 2349].includes(code)) return 'arguments';
  if ([2322, 2741, 2739, 2416, 2420].includes(code)) return 'assignment';
  if (code === 2367 || code === 2678) return 'comparison';
  if ([2300, 2393, 2395, 2440, 2451].includes(code)) return 'declaration';
  if ([2531, 2532, 2533, 2721, 2722, 2723, 18047, 18048, 18049].includes(code))
    return 'nullability';
  if ([2355, 2366, 2378].includes(code)) return 'return';
  if (indexed.has(code) || [2339, 2551, 2353, 2561, 2540].includes(code)) return 'property';
};

// TypeScript may append a spelling suggestion when an unrelated field
// changes. The access remains broken in both snapshots. Preserve the
// original code for display and use its family only for subtraction.
function propertyFamily(code: number) {
  if (code === 2551) return 2339;
  if (code === 2561) return 2353;
  return code;
}

export function diagnosticPositions(compiler: typeof ts, source: ts.SourceFile, edited: boolean) {
  const identities = new Map<number, { hash: string; offset: number }>();
  return function position(diagnostic: ts.Diagnostic, start: number, kind: ImpactIssue['kind']) {
    const { line, character } = source.getLineAndCharacterOfPosition(start);
    // Unchanged callers share exact offsets. In edited callers a line can
    // move. Match its content and column, retaining multiplicity below.
    let site = String(start);
    if (edited) {
      let identity = identities.get(line);
      if (!identity) {
        const starts = source.getLineStarts();
        const raw = source.text.slice(starts[line], starts[line + 1]);
        identity = {
          hash: createHash('sha256').update(raw.trim()).digest('hex'),
          offset: raw.length - raw.trimStart().length,
        };
        identities.set(line, identity);
      }
      site = identity.hash + ':' + (character - identity.offset);
    }
    const field = kind === 'property';
    const code = field ? propertyFamily(diagnostic.code) : diagnostic.code;
    // A stale branch stays stale if the compiler merely prints a different
    // union of allowed values. Match the compared source at this site.
    const detail =
      field || kind === 'comparison'
        ? source.text.slice(start, start + (diagnostic.length ?? 0))
        : compiler.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
    // Source and messages are private to diagnostic matching.
    return { key: site + '\0' + code + '\0' + detail, line: line + 1, column: character + 1 };
  };
}

import type ts from 'typescript';
import type { ApiLocation, Snapshot } from './public-surface.js';
import type { PublicApiGap } from './public-report.js';

interface PublicEntry {
  entry: string;
  before: string;
  after?: string;
  removedAt?: ApiLocation;
}

// JSON.parse supplies resolution data. Only parse the source for locations
// when reporting an actual removal. Index all keys once per manifest.
function entryLocations(compiler: typeof ts, filePath: string, text: string) {
  const source = compiler.parseJsonText(filePath, text);
  const positions = new Map<string, ApiLocation>();
  function collect(node: ts.Node, root: boolean) {
    if (!compiler.isObjectLiteralExpression(node)) return;
    for (const property of node.properties) {
      if (!compiler.isPropertyAssignment(property) || !compiler.isStringLiteral(property.name))
        continue;
      const key = property.name.text;
      const { line, character } = source.getLineAndCharacterOfPosition(
        property.name.getStart(source)
      );
      if (
        (!root && key.startsWith('.')) ||
        (root && ['name', 'main', 'types', 'exports'].includes(key) && !positions.has('.'))
      )
        positions.set(root ? '.' : key, { filePath, line: line + 1, column: character + 1 });
      if (root && key === 'exports') collect(property.initializer, false);
    }
  }
  const value = source.statements[0]?.expression;
  if (value) collect(value, true);
  return (key: string) => positions.get(key) ?? positions.get('.');
}

export function* publicEntries(
  compiler: typeof ts,
  prior: Snapshot,
  current: Snapshot,
  gap: (item: PublicApiGap) => void
): Generator<PublicEntry> {
  let remaining = 512;
  for (const [name, pkg] of prior.packages.entries) {
    if (pkg?.private) continue;
    const next = current.packages.entries.get(name);
    if (!pkg || next === null) {
      gap({ entry: name, reason: 'ambiguous-package' });
      continue;
    }
    const { manifest } = pkg;
    const fallback = pkg.implicitFallback ? pkg : next?.implicitFallback ? next : undefined;
    if (fallback) {
      gap({ manifest: fallback.manifest, entry: name, reason: 'unresolved-entry' });
      continue;
    }
    if (!next && current.packages.invalid.has(manifest)) {
      gap({ manifest, entry: name, reason: 'invalid-manifest' });
      continue;
    }
    if (pkg.patterns) gap({ manifest, entry: name, reason: 'unsupported-entry' });
    let locate: ReturnType<typeof entryLocations> | undefined;
    for (const [key, file] of pkg.exports) {
      if (--remaining < 0) {
        gap({ reason: 'limit' });
        return;
      }
      const entry = name + key.slice(1);
      if (entry.length > 256 || !/^[\w@./-]+$/.test(entry)) {
        gap({ manifest, reason: 'unsupported-entry' });
        continue;
      }
      if (!file) {
        gap({ entry, manifest, reason: 'unresolved-entry' });
        continue;
      }
      if (!next || !next.exports.has(key)) {
        if (next?.patterns) gap({ entry, manifest: next.manifest, reason: 'unsupported-entry' });
        else {
          locate ??= entryLocations(compiler, manifest, pkg.text);
          const removedAt = locate(key);
          if (removedAt) yield { entry, before: file, removedAt };
          else gap({ entry, manifest, reason: 'invalid-manifest' });
        }
        continue;
      }
      const target = next.exports.get(key);
      if (!target) {
        gap({ entry, manifest: next.manifest, reason: 'unresolved-entry' });
        continue;
      }
      yield { entry, before: file, after: target };
    }
  }
}

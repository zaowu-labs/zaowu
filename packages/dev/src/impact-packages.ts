// Project manifests are data only. Resolve exact local exports to tracked
// sources, never to installed packages, compiled outputs or package scripts.
export const isManifest = (file: string) =>
  file === 'package.json' || file.endsWith('/package.json');
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function sourcePath(target: unknown, base: string, files: Map<string, string>) {
  if (
    typeof target !== 'string' ||
    !target ||
    target.startsWith('/') ||
    target.includes('\\') ||
    target.includes('*')
  )
    return;
  const path = target.replace(/^\.\//, '');
  if (path.split('/').some((p) => !p || p === '.' || p === '..' || p === 'node_modules')) return;
  const mapped = base + path.replace(/^(?:dist|build)\//, 'src/');
  const stem = mapped.replace(/(?:\.d)?\.[cm]?[jt]sx?$/, '');
  const candidates = [
    mapped,
    ...['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.d.ts'].map(
      (suffix) => stem + suffix
    ),
  ];
  return candidates.find((name) => files.has(name) && !isManifest(name));
}

export interface PackageInfo {
  text: string;
  manifest: string;
  private: boolean;
  exports: Map<string, string | undefined>;
  patterns: boolean;
  implicitFallback: boolean;
}

export function localPackages(files: Map<string, string>) {
  const entries = new Map<string, PackageInfo | null>();
  const invalid = new Set<string>();
  const nodeManifests = new Set<string>();
  for (const [manifest, text] of files) {
    if (!isManifest(manifest)) continue;
    let value: unknown;
    try {
      value = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
      invalid.add(manifest);
      continue;
    }
    if (
      record(value) &&
      ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].some(
        (field) => {
          const dependencies = value[field];
          return record(dependencies) && typeof dependencies['@types/node'] === 'string';
        }
      )
    )
      nodeManifests.add(manifest);
    if (
      !record(value) ||
      typeof value.name !== 'string' ||
      !/^(?:@[\w.-]+\/)?[\w.-]+$/.test(value.name)
    ) {
      invalid.add(manifest);
      continue;
    }
    const name = value.name;
    if (entries.has(name)) {
      entries.set(name, null);
      continue;
    }
    const base = manifest.slice(0, -'package.json'.length);
    const targets = new Map<string, string | undefined>();
    let patterns = false;
    let implicitFallback = false;
    const exported = value.exports;
    const subpaths =
      record(exported) && Object.keys(exported).some((key) => key.startsWith('.'))
        ? exported
        : { '.': exported };
    for (const [subpath, entry] of Object.entries(subpaths)) {
      if (entry === null) continue;
      if ((subpath !== '.' && !subpath.startsWith('./')) || subpath.includes('*')) {
        patterns = true;
        continue;
      }
      targets.set(subpath, undefined);
      const choices = record(entry)
        ? [entry.source, entry.types, entry.import, entry.default]
        : [entry];
      if (exported === undefined)
        choices.push(value.source, value.types, value.module, value.main, 'index.js');
      for (const [index, choice] of choices.entries()) {
        const file = sourcePath(choice, base, files);
        if (file) {
          // The caller graph historically tries index.js last. For an
          // explicit compatibility check that fallback cannot verify a
          // declared entry path that is missing from the snapshot.
          implicitFallback =
            exported === undefined &&
            index === choices.length - 1 &&
            choices.slice(0, -1).some((v) => v !== undefined);
          targets.set(subpath, file);
          break;
        }
      }
    }
    entries.set(name, {
      text,
      manifest,
      exports: targets,
      private: value.private === true,
      patterns,
      implicitFallback,
    });
  }
  const resolve = (specifier: string) => {
    const parts = specifier.split('/');
    const name = parts.splice(0, specifier.startsWith('@') ? 2 : 1).join('/');
    const entry = entries.get(name);
    if (!entry) return;
    return {
      manifest: entry.manifest,
      target: entry.exports.get(parts.length ? './' + parts.join('/') : '.'),
    };
  };
  return { entries, invalid, resolve, nodeManifests };
}

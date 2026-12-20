import { posix } from 'node:path';
import type ts from 'typescript';

export const isConfig = (file: string) =>
  file === 'tsconfig.json' || file.endsWith('/tsconfig.json');
const object = (item: unknown): item is Record<string, unknown> =>
  !!item && typeof item === 'object' && !Array.isArray(item);

// All paths use Git's repository-relative spelling, even on Windows. Never
// let a tsconfig mapping read the filesystem or point outside the snapshot.
function inside(base: string, suffix: unknown) {
  if (typeof suffix !== 'string' || !suffix || /[:\\\0]/.test(suffix) || posix.isAbsolute(suffix))
    return;
  const target = posix.join(base, suffix).replace(/\/$/, '');
  if (target === '..' || target.startsWith('../') || target.split('/').includes('node_modules'))
    return;
  return target;
}
interface Rule {
  prefix: string;
  suffix: string;
  exact: boolean;
  choices: string[];
}
interface Layout {
  config: string;
  base: string;
  rules: Rule[];
  useBase: boolean;
  node?: boolean;
  dom?: boolean;
}
interface Mapping {
  config: string;
  targets: string[];
  explicit: boolean;
}
function rulesOf(paths: unknown): Rule[] {
  if (!object(paths)) return [];
  const rules: Rule[] = [];
  for (const [pattern, values] of Object.entries(paths)) {
    const [prefix, suffix, ...extra] = pattern.split('*');
    if (extra.length || !Array.isArray(values)) continue;
    const choices = values.filter(
      (v): v is string => typeof v === 'string' && v.split('*').length <= 2
    );
    rules.push({ prefix, suffix: suffix ?? '', exact: suffix === undefined, choices });
  }
  return rules.sort(
    (a, b) => Number(b.exact) - Number(a.exact) || b.prefix.length - a.prefix.length
  );
}

// Only direct settings from the nearest tracked tsconfig.json apply. Do
// not resolve extends, plugins or references, even from within the repo.
export function projectLayout(compiler: typeof ts, files: Map<string, string>) {
  const layouts = new Map<string, Layout>();
  const outputs = new Map<string, { root: string; config: string } | null>();
  let ignored = 0;
  for (const [config, text] of files) {
    if (!isConfig(config)) continue;
    const dir = posix.dirname(config);
    const layout: Layout = { config, base: dir, rules: [], useBase: false };
    layouts.set(dir, layout);
    const parsed = compiler.parseConfigFileTextToJson(config, text);
    if (parsed.error || !object(parsed.config)) {
      ignored++;
      continue;
    }
    const settings = parsed.config.compilerOptions;
    if (settings === undefined) continue;
    if (!object(settings)) {
      ignored++;
      continue;
    }
    if (settings.types !== undefined)
      layout.node = Array.isArray(settings.types) && settings.types.includes('node');
    layout.dom =
      Array.isArray(settings.lib) &&
      settings.lib.some((name) => typeof name === 'string' && name.toLowerCase() === 'dom');
    const root = inside(dir, settings.rootDir),
      out = inside(dir, settings.outDir);
    if (root && out && root !== out) outputs.set(out, outputs.has(out) ? null : { root, config });
    if (settings.baseUrl !== undefined) {
      const base = inside(dir, settings.baseUrl);
      if (!base) {
        ignored++;
        continue;
      }
      layout.base = base;
      layout.useBase = true;
    }
    layout.rules = rulesOf(settings.paths);
  }
  function alias(file: string, specifier: string): Mapping | undefined {
    if (/[:\\\0]/.test(specifier) || specifier.startsWith('/')) return;
    for (let dir = posix.dirname(file); ; dir = posix.dirname(dir)) {
      const layout = layouts.get(dir);
      if (layout) {
        const { base, rules, config, useBase } = layout;
        const rule = rules.find((r) =>
          r.exact
            ? specifier === r.prefix
            : specifier.length >= r.prefix.length + r.suffix.length &&
              specifier.startsWith(r.prefix) &&
              specifier.endsWith(r.suffix)
        );
        const targets: string[] = [];
        if (rule) {
          const middle = specifier.slice(rule.prefix.length, specifier.length - rule.suffix.length);
          for (const choice of rule.choices) {
            const target = inside(
              base,
              choice.replace('*', () => middle)
            );
            if (target) targets.push(target);
          }
        }
        const target = useBase && inside(base, specifier);
        if (target) targets.push(target);
        // A catch-all can match arbitrary external package names.
        return { config, targets, explicit: !!rule && !!(rule.prefix || rule.suffix) };
      }
      if (dir === '.') return;
    }
  }
  function output(file: string, specifier: string): Mapping | undefined {
    const name = inside(posix.dirname(file), specifier);
    if (!name) return;
    for (let dir = posix.dirname(name); ; dir = posix.dirname(dir)) {
      const map = outputs.get(dir);
      if (map === null) return;
      if (map)
        return {
          config: map.config,
          targets: [posix.join(map.root, posix.relative(dir, name))],
          explicit: true,
        };
      if (dir === '.') return;
    }
  }
  function libraries(file: string, nodeManifests: Set<string>) {
    let nearest: Layout | undefined;
    let declared = false;
    for (let dir = posix.dirname(file); ; dir = posix.dirname(dir)) {
      nearest ??= layouts.get(dir);
      if (nodeManifests.has(posix.join(dir, 'package.json'))) declared = true;
      if (dir === '.') break;
    }
    return { node: nearest?.node ?? declared, dom: nearest?.dom ?? false };
  }
  return { configs: layouts.size, ignored, alias, output, libraries };
}

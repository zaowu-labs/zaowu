import { parsePython, type PythonFile } from './python-syntax.js';
import type { Imported } from './python-bindings.js';
import type { signature } from './python-signature.js';

export type Target = { source: string; name: string; sig: ReturnType<typeof signature> };
// A null resolution is a known collision. An undefined name has no local target.
type Resolution = Target | { source: string; removed: true } | null | undefined;
interface Snapshot {
  modules: Map<string, string | null>;
  parsed: Map<string, PythonFile | undefined>;
}

function modulePath(file: string, name: string) {
  const dots = /^\.+/.exec(name)?.[0].length ?? 0;
  const suffix = name.slice(dots).replaceAll('.', '/');
  if (!dots) return suffix;
  const parts = file.split('/');
  if (dots >= parts.length) return;
  return [...parts.slice(0, -dots), ...(suffix ? [suffix] : [])].join('/');
}

// For a direct script, Python can find a sibling on the script directory
// search path. Keep that candidate local to this caller and this snapshot.
function lookup(snapshot: Snapshot, file: string, key: string, absolute: boolean) {
  const target = snapshot.modules.get(key);
  if (!absolute || key.includes('/') || !snapshot.parsed.get(file)?.mainGuard) return target;
  const directory = file.slice(0, file.lastIndexOf('/') + 1);
  if (!directory || snapshot.parsed.has(directory + '__init__.py')) return target;
  const sibling = directory + key + '.py';
  if (!snapshot.parsed.has(sibling)) return target;
  if (snapshot.parsed.has(directory + key + '/__init__.py')) return null;
  return target === undefined || target === sibling ? sibling : null;
}

export function pythonModules(files: Map<string, string>, previous?: Snapshot) {
  const modules = new Map<string, string | null>();
  const parsed = new Map<string, PythonFile | undefined>();
  const snapshot = { parsed, modules };
  const budget = { nodes: 500000 };
  for (const [file, text] of files) {
    parsed.set(file, parsePython(text, budget));
    const path = file.replace(/(?:\/__init__)?\.py$/i, '');
    for (const key of new Set([path, path.replace(/^src\//, '')]))
      modules.set(key, modules.has(key) ? null : file);
  }
  // Resolve only explicitly bound local functions. Follow named re-exports
  // through package initializers without importing the package.
  function resolve(file: string, path: string[], local?: Imported, depth = 0): Resolution {
    const mod = parsed.get(file);
    if (!mod || mod.dynamic || depth >= 24) return;
    const [root, ...rest] = path;
    const binding = local ?? mod.bindings.get(root);
    if (binding === undefined)
      return !mod.bindings.has('__getattr__') && previous?.parsed.get(file)?.bindings.has(root)
        ? { source: file, removed: true }
        : undefined;
    if (!binding) return;
    if ('sig' in binding)
      return rest.length ? undefined : { source: file, name: root, sig: binding.sig };
    const prefix = modulePath(file, binding.module);
    if (prefix === undefined) return;
    const names = binding.member ? [binding.member, ...rest] : rest;
    if (!names.length) return;
    const member = names.pop()!;
    const key = [prefix, ...names].join('/');
    const absolute = !binding.module.startsWith('.');
    const target = lookup(snapshot, file, key, absolute);
    if (target === null) return null;
    if (!target) {
      const source = previous && lookup(previous, file, key, absolute);
      return source ? { source, removed: true } : undefined;
    }
    return resolve(target, [member], undefined, depth + 1);
  }
  return { parsed, modules, resolve };
}

// Only associate ambiguous names such as exec, fork or rename with
// operations when a matching Node import is visible in this patch window.
export type Module = 'child_process' | 'fs' | 'fs/promises';
export type Effect = 'execution' | 'filesystem' | 'network';
export type Binding = Module | Effect;
const processes = new Set(['exec', 'execFile', 'execFileSync', 'spawn', 'spawnSync', 'execSync']);
const writes = new Set(
  ['writeFile', 'appendFile', 'rm', 'unlink'].flatMap((key) => [key, key + 'Sync'])
);
const mutations = new Set([
  'copyFile',
  'cp',
  'rename',
  'mkdir',
  'mkdtemp',
  'rmdir',
  'truncate',
  'ftruncate',
  'link',
  'symlink',
  'chmod',
  'chown',
  'lchmod',
  'lchown',
  'fchmod',
  'fchown',
  'utimes',
  'lutimes',
  'futimes',
  'write',
  'writev',
]);

export function category(name: string, member: boolean): Effect | undefined {
  if (writes.has(name)) return 'filesystem';
  if (name === 'fetch') return 'network';
  if (processes.has(name) && (!member || name !== 'exec')) return 'execution';
}

export function target(module: Binding | undefined, name: string): Effect | undefined {
  if (module === 'child_process' && (processes.has(name) || name === 'fork')) return 'execution';
  if (module === 'fs' || module === 'fs/promises') {
    if (
      writes.has(name) ||
      mutations.has(name.replace(/Sync$/, '')) ||
      name === 'createWriteStream'
    )
      return 'filesystem';
  }
}

export function source(literal?: string): Module | undefined {
  const name = literal?.match(/^(['"])(?:node:)?(child_process|fs(?:\/promises)?)\1$/)?.[2];
  if (name === 'fs' || name === 'fs/promises' || name === 'child_process') return name;
}

// Recognize namespace/default bindings and simple named aliases. Disallow
// a chained initializer such as require("fs").someOtherObject.
export function nodeImports(tokens: string[], bind: (key: string, kind: Binding) => void) {
  const es = tokens[0] === 'import';
  let i = 1;
  let namespace: string | undefined;
  if (es && tokens[i] === 'type') return;
  if (tokens[i] !== '{' && tokens[i] !== '*') {
    namespace = tokens[i++];
    if (es && tokens[i] === ',') i++;
  }
  if (es && tokens[i] === '*' && tokens[i + 1] === 'as') {
    namespace = tokens[i + 2];
    i += 3;
  }
  const start = i;
  if (tokens[i] === '{') {
    const end = tokens.indexOf('}', i);
    if (end < 0) return;
    i = end + 1;
  }
  const stop = i - 1;
  let module: Module | undefined;
  if (es) {
    if (tokens[i] !== 'from') return;
    module = source(tokens[i + 1]);
  } else {
    if (tokens[i++] !== '=') return;
    const dynamic = tokens[i] === 'await';
    if (dynamic) i++;
    if (
      tokens[i] !== (dynamic ? 'import' : 'require') ||
      tokens[i + 1] !== '(' ||
      tokens[i + 3] !== ')' ||
      ['.', '?.', '[', '('].includes(tokens[i + 4])
    )
      return;
    module = source(tokens[i + 2]);
  }
  if (!module) return;
  if (namespace) bind(namespace, module);
  for (let p = start + 1; p < stop; p++) {
    if (p > start + 1 && tokens[p - 1] !== ',') continue;
    const key = tokens[p];
    const kind = target(module, key);
    if (!kind) continue;
    const alias = tokens[p + 1] === (es ? 'as' : ':') ? p + 2 : p;
    if ([',', '}'].includes(tokens[alias + 1])) bind(tokens[alias], kind);
  }
}

const dot = (token: string) => token === '.' || token === '?.';
export function importedCall(
  aliases: Map<string, Binding>,
  tokens: string[],
  i: number,
  computed?: string
): Effect | undefined {
  let last = i - 1;
  if (computed) last -= tokens[i - 2] === '?.' ? 2 : 1;
  else if (dot(tokens[last])) last--;
  else {
    const value = aliases.get(tokens[i]);
    if (value === 'filesystem' || value === 'execution' || value === 'network') return value;
    return;
  }
  if (
    tokens[last] === 'promises' &&
    dot(tokens[last - 1]) &&
    aliases.get(tokens[last - 2]) === 'fs'
  )
    last -= 2;
  if (dot(tokens[last - 1])) return;
  return target(aliases.get(tokens[last]), computed ?? tokens[i]);
}

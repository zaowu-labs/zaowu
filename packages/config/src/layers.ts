import type { ZaoWuConfig } from './contracts.js';

export const DEFAULT_CONFIG: ZaoWuConfig = {
  version: 1,
  project: {
    name: 'zaowu-project',
  },
  ai: {
    provider: 'echo',
  },
  defaults: {
    output: 'human',
  },
  paths: {
    workspace: '.',
    cache: '.zaowu/cache',
  },
};

type Layer = {
  name?: string;
  provider?: string;
  output?: 'human' | 'json';
  workspace?: string;
  cache?: string;
};

// A parsed config retains its public, fully populated shape. Keep omission
// information outside serialization so explicit defaults remain distinguishable.
const parsedLayers = new WeakMap<ZaoWuConfig, Layer>();
const text = (v: unknown) => (typeof v === 'string' ? v.trim() || undefined : undefined);
const apply = (base: ZaoWuConfig, layer: Layer): ZaoWuConfig => ({
  version: 1,
  project: { name: layer.name ?? base.project.name },
  ai: { provider: layer.provider ?? base.ai.provider },
  defaults: { output: layer.output ?? base.defaults.output },
  paths: {
    workspace: layer.workspace ?? base.paths.workspace,
    cache: layer.cache ?? base.paths.cache,
  },
});
const fallback = { ...DEFAULT_CONFIG, ai: { provider: null } };
export const resolveLayer = (
  parsed: Record<string, unknown>,
  version: 1,
  base?: ZaoWuConfig
): ZaoWuConfig => {
  const section = (name: string) => (parsed[name] ?? {}) as Record<string, unknown>;
  const output = section('defaults').output;
  const layer: Layer = {
    name: text(section('project').name),
    provider: text(section('ai').provider),
    output: output === 'human' || output === 'json' ? output : undefined,
    workspace: text(section('paths').workspace),
    cache: text(section('paths').cache),
  };
  const config = apply(base ?? fallback, layer);
  config.version = version;
  if (!base) parsedLayers.set(config, layer);
  return config;
};

export const mergeConfigs = (global: ZaoWuConfig, project: ZaoWuConfig): ZaoWuConfig => {
  const declared = parsedLayers.get(project);
  // Manually supplied complete objects are explicit. Respect changes to parsed objects as well.
  const specified = <T>(key: keyof Layer, value: T, initial: T) =>
    !declared || declared[key] !== undefined || value !== initial ? value : undefined;
  return apply(global, {
    name: specified('name', project.project.name, fallback.project.name) || undefined,
    provider: project.ai.provider ?? undefined,
    output: specified('output', project.defaults.output, fallback.defaults.output),
    workspace:
      specified('workspace', project.paths.workspace, fallback.paths.workspace) || undefined,
    cache: specified('cache', project.paths.cache, fallback.paths.cache) || undefined,
  });
};

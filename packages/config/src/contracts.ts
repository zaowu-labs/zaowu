export const CONFIG_FILE_NAMES = ['zw.yml', 'zw.yaml', 'zaowu.config.json', '.zaowurc'] as const;

export interface FindConfigFileOptions {
  cwd?: string;
  names?: readonly string[];
}

export interface LoadedConfig {
  filePath: string;
  content: string;
}

export interface ZaoWuConfig {
  version: 1;
  project: {
    name: string;
  };
  ai: {
    provider: string | null;
  };
  defaults: {
    output: 'human' | 'json';
  };
  paths: {
    workspace: string;
    cache: string;
  };
}

export interface ResolvedConfig {
  schemaVersion: 1;
  filePath: string;
  config: ZaoWuConfig;
}

export type ConfigKey =
  | 'version'
  | 'project.name'
  | 'ai.provider'
  | 'defaults.output'
  | 'paths.workspace'
  | 'paths.cache';

export interface ConfigValidationResult {
  schemaVersion: 1;
  status: 'ok' | 'warning';
  filePath: string;
  config: ZaoWuConfig;
  warnings: string[];
}

export interface ConfigGetResult {
  schemaVersion: 1;
  status: 'ok';
  filePath: string;
  key: ConfigKey;
  value: string | null;
}

export interface ConfigSetResult {
  schemaVersion: 1;
  status: 'ok' | 'preview';
  filePath: string;
  key: ConfigKey;
  oldValue: string | null;
  newValue: string | null;
  content: string;
  wroteFile: boolean;
}

export interface ConfigMigrationResult {
  schemaVersion: 1;
  status: 'ok' | 'preview';
  filePath: string;
  fromVersion: number | null;
  toVersion: 1;
  changed: boolean;
  content: string;
  wroteFile: boolean;
}

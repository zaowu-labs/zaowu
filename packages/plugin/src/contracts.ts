export interface PluginManifest {
  id: string;
  source: string;
  installedAt: string | null;
}

export interface PluginSourceCommand {
  name: string;
  summary?: string;
}

export interface PluginSourceManifest {
  schemaVersion?: number;
  id: string;
  name?: string;
  version?: string;
  commands?: PluginSourceCommand[];
}

export interface PluginListResult {
  schemaVersion: 1;
  status: 'ok';
  pluginDir: string;
  plugins: PluginManifest[];
}

export interface PluginChangeResult {
  schemaVersion: 1;
  status: 'ok' | 'preview';
  pluginDir: string;
  plugin: PluginManifest;
  wroteFile: boolean;
  removedFile?: boolean;
}

export interface PluginValidationResult {
  schemaVersion: 1;
  status: 'ok' | 'warning';
  target: string;
  manifestPath?: string;
  manifest?: PluginSourceManifest;
  warnings: string[];
  errors: string[];
}

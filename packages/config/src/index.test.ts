import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  CONFIG_DOMAIN,
  findConfigFile,
  findConfigPathOrThrow,
  getDefaultConfigContent,
  getResolvedConfigValue,
  loadConfig,
  loadResolvedConfig,
  migrateResolvedConfig,
  parseConfig,
  setResolvedConfigValue,
  validateResolvedConfig,
  getGlobalConfigPath,
  mergeConfigs,
} from './index';

describe('config utilities', () => {
  it('serializes the default YAML config with a stable byte layout', () => {
    // `migrateResolvedConfig` compares this serialized layout against file
    // content byte-for-byte, so any change here is a behavior change — this
    // test pins the exact bytes.
    expect(getDefaultConfigContent()).toBe(
      [
        'version: 1',
        '',
        'project:',
        '  name: "zaowu-project"',
        '',
        'ai:',
        '  provider: "echo"',
        '',
        'defaults:',
        '  output: "human"',
        '',
        'paths:',
        '  workspace: "."',
        '  cache: ".zaowu/cache"',
        '',
      ].join('\n')
    );
  });

  it('defines the config domain boundary', () => {
    expect(CONFIG_DOMAIN.name).toBe('config');
    expect(CONFIG_DOMAIN.commands.map((command) => command.name)).toEqual([
      'show',
      'path',
      'validate',
      'get',
      'set',
      'migrate',
    ]);
  });

  it('finds a config file by walking up from the current directory', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));
    const nested = path.join(root, 'a', 'b');

    await writeFile(path.join(root, 'zw.yml'), 'project:\n  name: test\n', 'utf8');

    try {
      const found = await findConfigFile({ cwd: nested });

      expect(found).toBe(path.join(root, 'zw.yml'));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('does not treat a config-named directory as a config file', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));

    await mkdir(path.join(root, 'zw.yml'));

    try {
      await expect(findConfigFile({ cwd: root })).resolves.toBeNull();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('loads config file content without parsing it yet', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));
    const filePath = path.join(root, 'zw.yml');

    await writeFile(filePath, 'project:\n  name: test\n', 'utf8');

    try {
      await expect(loadConfig(filePath)).resolves.toEqual({
        filePath,
        content: 'project:\n  name: test\n',
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('parses supported YAML config with defaults', () => {
    expect(parseConfig(`project:\n  name: demo\n\nai:\n  provider: echo\n`, 'zw.yml')).toEqual({
      version: 1,
      project: {
        name: 'demo',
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
    });
  });

  it('parses config files with trailing comments after quoted strings', () => {
    const content = [
      'project:',
      '  name: "demo" # project name comment',
      'ai:',
      '  provider: "echo" # provider comment',
    ].join('\n');
    expect(parseConfig(content, 'zw.yml')).toEqual({
      version: 1,
      project: {
        name: 'demo',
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
    });
  });

  it('parses config files with a UTF-8 BOM', () => {
    expect(parseConfig('\uFEFFproject:\n  name: demo\n', 'zw.yml').project.name).toBe('demo');
    expect(
      parseConfig('\uFEFF{"project":{"name":"json-demo"}}', 'zaowu.config.json').project.name
    ).toBe('json-demo');
  });

  it('rejects unsupported config versions', () => {
    expect(() => parseConfig('version: 2\nproject:\n  name: demo\n', 'zw.yml')).toThrow(
      'Config version is not supported.'
    );
  });

  it('rejects secret-like keys in config', () => {
    expect(() => parseConfig('ai:\n  apiKey: should-not-live-here\n', 'zw.yml')).toThrow(
      'Config contains a secret-like key.'
    );
  });

  it('loads and resolves the nearest config', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));
    const nested = path.join(root, 'nested');

    await mkdir(nested);
    await writeFile(path.join(root, 'zw.yml'), 'project:\n  name: resolved\n', 'utf8');

    try {
      await expect(loadResolvedConfig(nested)).resolves.toMatchObject({
        filePath: path.join(root, 'zw.yml'),
        config: {
          project: {
            name: 'resolved',
          },
        },
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('returns an actionable error when no config exists', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));

    try {
      await expect(findConfigPathOrThrow(root)).rejects.toThrow('ZaoWu config not found.');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('validates resolved config and reports warnings', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));

    await writeFile(path.join(root, 'zw.yml'), 'project:\n  name: resolved\n', 'utf8');

    try {
      await expect(validateResolvedConfig(root)).resolves.toMatchObject({
        schemaVersion: 1,
        status: 'warning',
        warnings: ['AI provider is not set; ZaoWu will use the local echo provider by default.'],
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('gets supported config keys', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));

    await writeFile(path.join(root, 'zw.yml'), 'project:\n  name: resolved\n', 'utf8');

    try {
      await expect(getResolvedConfigValue('project.name', root)).resolves.toMatchObject({
        status: 'ok',
        key: 'project.name',
        value: 'resolved',
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('previews config set without writing by default', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));
    const filePath = path.join(root, 'zw.yml');

    await writeFile(filePath, 'project:\n  name: old\n', 'utf8');

    try {
      await expect(setResolvedConfigValue('project.name', 'new', { cwd: root })).resolves.toEqual({
        schemaVersion: 1,
        status: 'preview',
        filePath,
        key: 'project.name',
        oldValue: 'old',
        newValue: 'new',
        content: 'project:\n  name: "new"\n',
        wroteFile: false,
      });
      await expect(loadResolvedConfig(root)).resolves.toMatchObject({
        config: {
          project: {
            name: 'old',
          },
        },
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('writes config set when confirmed', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));

    await writeFile(path.join(root, 'zaowu.config.json'), '{"project":{"name":"old"}}', 'utf8');

    try {
      await expect(
        setResolvedConfigValue('defaults.output', 'json', { cwd: root, yes: true })
      ).resolves.toMatchObject({
        schemaVersion: 1,
        status: 'ok',
        key: 'defaults.output',
        oldValue: 'human',
        newValue: 'json',
        wroteFile: true,
      });
      await expect(loadResolvedConfig(root)).resolves.toMatchObject({
        config: {
          defaults: {
            output: 'json',
          },
        },
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('refuses to drop unrecognized keys when a full rewrite is unavoidable', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));

    await writeFile(
      path.join(root, 'zaowu.config.json'),
      '{"project":{"name":"old"},"custom":{"keep":"me"}}',
      'utf8'
    );

    try {
      await expect(
        setResolvedConfigValue('defaults.output', 'json', { cwd: root, yes: true })
      ).rejects.toThrow(/does not recognize/i);
      await expect(migrateResolvedConfig({ cwd: root })).rejects.toThrow(/does not recognize/i);

      const stillThere = await readFile(path.join(root, 'zaowu.config.json'), 'utf8');
      expect(stillThere).toContain('custom');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('preserves unrecognized YAML keys when a surgical edit is possible', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));

    await writeFile(
      path.join(root, 'zw.yml'),
      'project:\n  name: old\ncustom:\n  keep: me\n',
      'utf8'
    );

    try {
      const preview = await setResolvedConfigValue('project.name', 'new', { cwd: root });

      expect(preview.content).toContain('name: "new"');
      expect(preview.content).toContain('custom:');
      expect(preview.content).toContain('keep: me');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('normalizes path separators in config set values', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));

    await writeFile(path.join(root, 'zaowu.config.json'), '{"project":{"name":"old"}}', 'utf8');

    try {
      await expect(
        setResolvedConfigValue('paths.workspace', 'C:\\some\\windows\\path', {
          cwd: root,
          yes: true,
        })
      ).resolves.toMatchObject({
        schemaVersion: 1,
        status: 'ok',
        key: 'paths.workspace',
        newValue: 'C:/some/windows/path',
        wroteFile: true,
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('serializes YAML config values without changing their type or structure', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));

    await writeFile(path.join(root, 'zw.yml'), 'project:\n  name: old\n', 'utf8');

    try {
      for (const value of ['true', 'demo # literal', 'key: value', 'line one\nline two']) {
        const preview = await setResolvedConfigValue('project.name', value, { cwd: root });

        expect(parseConfig(preview.content, 'zw.yml').project.name).toBe(value);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('previews migration from legacy config to versioned canonical config', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));
    const filePath = path.join(root, 'zw.yml');

    await writeFile(filePath, 'project:\n  name: legacy\n', 'utf8');

    try {
      await expect(migrateResolvedConfig({ cwd: root })).resolves.toMatchObject({
        schemaVersion: 1,
        status: 'preview',
        filePath,
        fromVersion: null,
        toVersion: 1,
        changed: true,
        wroteFile: false,
        content: expect.stringContaining('version: 1'),
      });
      await expect(loadConfig(filePath)).resolves.toMatchObject({
        content: 'project:\n  name: legacy\n',
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('writes migrated config when confirmed', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));
    const filePath = path.join(root, 'zw.yml');

    await writeFile(filePath, 'project:\n  name: legacy\n', 'utf8');

    try {
      await expect(migrateResolvedConfig({ cwd: root, yes: true })).resolves.toMatchObject({
        schemaVersion: 1,
        status: 'ok',
        changed: true,
        wroteFile: true,
      });
      await expect(loadConfig(filePath)).resolves.toMatchObject({
        content: expect.stringContaining('version: 1'),
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects unsupported config keys and invalid values', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));

    await writeFile(path.join(root, 'zw.yml'), 'project:\n  name: resolved\n', 'utf8');

    try {
      await expect(getResolvedConfigValue('ai.apiKey', root)).rejects.toThrow(
        'Config key looks like a secret.'
      );
      await expect(setResolvedConfigValue('defaults.output', 'xml', { cwd: root })).rejects.toThrow(
        'Config value is invalid.'
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('correctly resolves global config path based on platform', () => {
    const originalAppData = process.env.APPDATA;
    const homedirSpy = vi.spyOn(os, 'homedir').mockReturnValue('/fake/home');
    try {
      if (process.platform === 'win32') {
        process.env.APPDATA = 'C:\\fake\\appdata';
        expect(getGlobalConfigPath()).toBe('C:\\fake\\appdata\\zaowu\\config.yml');
      } else {
        expect(getGlobalConfigPath()).toBe('/fake/home/.config/zaowu/config.yml');
      }
    } finally {
      homedirSpy.mockRestore();
      if (originalAppData !== undefined) {
        process.env.APPDATA = originalAppData;
      } else {
        delete process.env.APPDATA;
      }
    }
  });

  it('merges global and project config overriding defaults', () => {
    const globalConfig = parseConfig('project:\n  name: global-name\n', 'config.yml');
    const projectConfig = parseConfig('project:\n  name: project-name\n', 'zw.yml');
    const merged = mergeConfigs(globalConfig, projectConfig);
    expect(merged.project.name).toBe('project-name');
  });

  it('blocks saving sensitive API keys and tokens', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));
    await writeFile(path.join(root, 'zw.yml'), 'project:\n  name: test\n', 'utf8');

    try {
      // Test OpenAI key sk-
      await expect(
        setResolvedConfigValue('ai.provider', 'sk-1234567890123456', { cwd: root })
      ).rejects.toThrow(/looks like a secret/);

      // Test GitHub key ghp_
      await expect(
        setResolvedConfigValue('ai.provider', 'ghp_1234567890123456', { cwd: root })
      ).rejects.toThrow(/looks like a secret/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('writes set config to global path when global option is true', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-config-'));
    const originalAppData = process.env.APPDATA;
    const homedirSpy = vi.spyOn(os, 'homedir').mockReturnValue(root);
    if (process.platform === 'win32') {
      process.env.APPDATA = path.join(root, 'AppData');
    }

    try {
      const globalPath = getGlobalConfigPath();
      await expect(
        setResolvedConfigValue('project.name', 'global-project', {
          cwd: root,
          global: true,
          yes: true,
        })
      ).resolves.toMatchObject({
        filePath: globalPath,
        wroteFile: true,
        newValue: 'global-project',
      });

      const loaded = await loadConfig(globalPath);
      expect(loaded.content).toContain('name: "global-project"');
    } finally {
      homedirSpy.mockRestore();
      if (originalAppData !== undefined) {
        process.env.APPDATA = originalAppData;
      } else {
        delete process.env.APPDATA;
      }
      await rm(root, { recursive: true, force: true });
    }
  });
});

it('validates declared fields before applying defaults and lists misspelled keys', async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'zw-raw-config-'));
  const file = path.join(cwd, 'zw.yml');
  try {
    const invalid = 'ai: {provider: echo}\ndefaults: {output: xml}\npaths: 42\nprojcet: typo\n';
    await writeFile(file, invalid);
    const report = await validateResolvedConfig(cwd);
    expect(report.status).toBe('warning');
    for (const key of ['defaults.output', 'paths', 'projcet'])
      expect(report.warnings.some((w) => w.includes(key))).toBe(true);
    await expect(loadResolvedConfig(cwd)).rejects.toMatchObject({ code: 'CONFIG_VALUE_INVALID' });
    await expect(migrateResolvedConfig({ cwd, yes: true })).rejects.toMatchObject({
      code: 'CONFIG_VALUE_INVALID',
    });
    expect(await readFile(file, 'utf8')).toBe(invalid);
    await writeFile(file, 'ai: {provider: echo}\ndefaults: {output: xml}\n');
    await setResolvedConfigValue('defaults.output', 'json', { cwd, yes: true });
    expect((await validateResolvedConfig(cwd)).status).toBe('ok');
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

it.each(['zw.yml', 'zaowu.config.json'])(
  'retains inherited preferences across sparse %s edits and canonical migration',
  async (name) => {
    const cwd = await mkdtemp(path.join(os.tmpdir(), 'zw-layered-config-'));
    const spy = vi.spyOn(os, 'homedir').mockReturnValue(cwd);
    const appData = process.env.APPDATA;
    if (process.platform === 'win32') process.env.APPDATA = cwd;
    try {
      const global = getGlobalConfigPath();
      await mkdir(path.dirname(global), { recursive: true });
      const prefs = (cache: string) =>
        'defaults: {output: json}\npaths: {cache: ' + cache + '}\nai: {provider: echo}\n';
      await writeFile(global, prefs('cache-A'));
      const file = path.join(cwd, name);
      await writeFile(
        file,
        name.endsWith('json')
          ? '{"project":{"name":"weekly"}}'
          : '# Keep introduction\nproject:\n  name: weekly\n'
      );
      const preview = await setResolvedConfigValue('paths.workspace', 'work', { cwd });
      await setResolvedConfigValue('paths.workspace', 'work', {
        cwd,
        yes: true,
        expectedContent: preview.content,
      });
      expect(preview.content).not.toContain('cache-A');
      if (name.endsWith('yml')) expect(preview.content).toContain('# Keep introduction');
      await writeFile(global, prefs('cache-B'));
      expect((await loadResolvedConfig(cwd)).config).toMatchObject({
        defaults: { output: 'json' },
        paths: { workspace: 'work', cache: 'cache-B' },
      });
      const migration = await migrateResolvedConfig({ cwd });
      expect(parseConfig(migration.content, name).paths.cache).toBe('cache-B');
      await setResolvedConfigValue('defaults.output', 'human', { cwd, yes: true });
      expect((await loadResolvedConfig(cwd)).config.defaults.output).toBe('human');
    } finally {
      spy.mockRestore();
      if (appData === undefined) delete process.env.APPDATA;
      else process.env.APPDATA = appData;
      await rm(cwd, { recursive: true, force: true });
    }
  }
);

it('retains inherited fields in sparse parsed layers and honors explicit defaults', () => {
  const global = parseConfig('defaults: {output: json}\npaths: {cache: custom, workspace: work}\n');
  const local = parseConfig('project: {name: mine}\n');
  expect(mergeConfigs(global, local)).toEqual({ ...global, project: { name: 'mine' } });
  const explicit = parseConfig('defaults: {output: human}\npaths: {workspace: .}\n');
  expect(mergeConfigs(global, explicit)).toMatchObject({
    defaults: { output: 'human' },
    paths: { workspace: '.', cache: 'custom' },
  });
});

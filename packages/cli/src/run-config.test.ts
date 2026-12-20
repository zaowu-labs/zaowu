import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG_FILE_NAME, executeCli } from './run';

describe('executeCli', () => {
  it('runs config path after init', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      await executeCli(['init', '--yes'], { cwd: root });
      const result = await executeCli(['config', 'path', '--json'], { cwd: root });

      expect(result.exitCode).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual({
        schemaVersion: 1,
        status: 'ok',
        path: path.join(root, DEFAULT_CONFIG_FILE_NAME),
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('runs config validate, get, and preview set from CLI', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      await executeCli(['init', '--yes'], { cwd: root });

      const validate = await executeCli(['config', 'validate', '--json'], { cwd: root });
      const get = await executeCli(['config', 'get', 'project.name', '--json'], { cwd: root });
      const set = await executeCli(['config', 'set', 'project.name', 'demo', '--json'], {
        cwd: root,
      });
      const migrate = await executeCli(['config', 'migrate', '--json'], { cwd: root });

      expect(JSON.parse(validate.stdout)).toMatchObject({
        schemaVersion: 1,
        status: 'ok',
        config: {
          version: 1,
        },
      });
      expect(JSON.parse(get.stdout)).toMatchObject({
        key: 'project.name',
        value: 'zaowu-project',
      });
      const setPayload = JSON.parse(set.stdout);
      expect(setPayload).toMatchObject({
        schemaVersion: 1,
        status: 'preview',
        key: 'project.name',
        oldValue: 'zaowu-project',
        newValue: 'demo',
        wroteFile: false,
        operationPlan: {
          risk: 'medium',
          confirmationRequired: true,
          writes: [path.join(root, DEFAULT_CONFIG_FILE_NAME)],
        },
      });
      expect(setPayload.operationPlan.subjects).toEqual(
        expect.arrayContaining([
          'config:project.name',
          'old-value:"zaowu-project"',
          'new-value:"demo"',
          expect.stringMatching(/^content-sha256:[a-f0-9]{64}$/),
          expect.stringMatching(/^content-length:\d+$/),
        ])
      );
      expect(JSON.parse(migrate.stdout)).toMatchObject({
        schemaVersion: 1,
        status: 'ok',
        changed: false,
        operationPlan: {
          confirmationRequired: false,
          writes: [],
        },
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects confirmed config set when the preview fingerprint does not match', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      await executeCli(['init', '--yes'], { cwd: root });
      const result = await executeCli(
        [
          'config',
          'set',
          'project.name',
          'blocked',
          '--yes',
          '--plan-fingerprint',
          '0'.repeat(64),
          '--json',
        ],
        { cwd: root }
      );
      const payload = JSON.parse(result.stderr);
      const config = await readFile(path.join(root, DEFAULT_CONFIG_FILE_NAME), 'utf8');

      expect(result.exitCode).toBe(1);
      expect(payload.error.code).toBe('OPERATION_PLAN_MISMATCH');
      expect(config).toContain('name: "zaowu-project"');
      expect(config).not.toContain('blocked');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('applies config set when confirmation matches the preview fingerprint', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      await executeCli(['init', '--yes'], { cwd: root });
      const preview = await executeCli(['config', 'set', 'project.name', 'allowed', '--json'], {
        cwd: root,
      });
      const previewPayload = JSON.parse(preview.stdout);
      const result = await executeCli(
        [
          'config',
          'set',
          'project.name',
          'allowed',
          '--yes',
          '--plan-fingerprint',
          previewPayload.operationPlan.fingerprint,
          '--json',
        ],
        { cwd: root }
      );
      const payload = JSON.parse(result.stdout);
      const config = await readFile(path.join(root, DEFAULT_CONFIG_FILE_NAME), 'utf8');

      expect(result.exitCode).toBe(0);
      expect(payload.operationPlan.fingerprint).toBe(previewPayload.operationPlan.fingerprint);
      expect(payload.wroteFile).toBe(true);
      expect(config).toContain('name: "allowed"');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects a config value change made with a fingerprint from another value', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      await executeCli(['init', '--yes'], { cwd: root });
      const preview = await executeCli(['config', 'set', 'project.name', 'first', '--json'], {
        cwd: root,
      });
      const previewPayload = JSON.parse(preview.stdout);
      const result = await executeCli(
        [
          'config',
          'set',
          'project.name',
          'second',
          '--yes',
          '--plan-fingerprint',
          previewPayload.operationPlan.fingerprint,
          '--json',
        ],
        { cwd: root }
      );
      const config = await readFile(path.join(root, DEFAULT_CONFIG_FILE_NAME), 'utf8');

      expect(result.exitCode).toBe(1);
      expect(JSON.parse(result.stderr).error.code).toBe('OPERATION_PLAN_MISMATCH');
      expect(config).toContain('name: "zaowu-project"');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('applies config set globally when --global option is provided', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const originalAppData = process.env.APPDATA;
    const homedirSpy = vi.spyOn(os, 'homedir').mockReturnValue(root);
    if (process.platform === 'win32') {
      process.env.APPDATA = path.join(root, 'AppData');
    }

    try {
      const preview = await executeCli(
        ['config', 'set', 'project.name', 'global-project', '--global', '--json'],
        {
          cwd: root,
        }
      );
      const previewPayload = JSON.parse(preview.stdout);
      const result = await executeCli(
        [
          'config',
          'set',
          'project.name',
          'global-project',
          '--global',
          '--yes',
          '--plan-fingerprint',
          previewPayload.operationPlan.fingerprint,
          '--json',
        ],
        { cwd: root }
      );
      const payload = JSON.parse(result.stdout);
      expect(result.exitCode).toBe(0);
      expect(payload.wroteFile).toBe(true);

      const globalPath = payload.filePath;
      const config = await readFile(globalPath, 'utf8');
      expect(config).toContain('name: "global-project"');

      const localYml = path.join(root, DEFAULT_CONFIG_FILE_NAME);
      await expect(readFile(localYml, 'utf8')).rejects.toThrow();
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

import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG_FILE_NAME, executeCli } from './run';

describe('executeCli', () => {
  it('previews init by default without writing files', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      const result = await executeCli(['init'], { cwd: root });

      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain('No files were written.');
      await expect(readFile(path.join(root, DEFAULT_CONFIG_FILE_NAME), 'utf8')).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects assigned dry-run values alongside --yes without writing', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      const result = await executeCli(['init', '--yes', '--dry-run=1'], { cwd: root });

      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain('Boolean flags do not accept a value.');
      await expect(readFile(path.join(root, DEFAULT_CONFIG_FILE_NAME), 'utf8')).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects a literal extra init target without treating it as confirmation', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      const result = await executeCli(['init', '--', '--yes'], { cwd: root });

      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain('Unexpected positional argument.');
      await expect(readFile(path.join(root, DEFAULT_CONFIG_FILE_NAME), 'utf8')).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('previews init as JSON without writing files', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      const result = await executeCli(['init', '--json'], { cwd: root });
      const payload = JSON.parse(result.stdout);

      expect(result.exitCode).toBe(0);
      expect(payload.schemaVersion).toBe(1);
      expect(payload.status).toBe('ok');
      expect(payload.dryRun).toBe(true);
      expect(payload.wouldCreate).toBe(path.join(root, DEFAULT_CONFIG_FILE_NAME));
      expect(payload.operationPlan).toMatchObject({
        schemaVersion: 1,
        risk: 'medium',
        confirmationRequired: true,
        writes: [path.join(root, DEFAULT_CONFIG_FILE_NAME)],
        fingerprintAlgorithm: 'sha256-v2',
        fingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
      });
      expect(payload.operationPlan.subjects).toEqual(
        expect.arrayContaining([
          `init:${path.join(root, DEFAULT_CONFIG_FILE_NAME)}`,
          expect.stringMatching(/^content-sha256:[a-f0-9]{64}$/),
          expect.stringMatching(/^content-length:\d+$/),
        ])
      );
      await expect(readFile(path.join(root, DEFAULT_CONFIG_FILE_NAME), 'utf8')).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects confirmed init when the preview fingerprint does not match', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      const result = await executeCli(
        ['init', '--yes', '--plan-fingerprint', '0'.repeat(64), '--json'],
        { cwd: root }
      );
      const payload = JSON.parse(result.stderr);

      expect(result.exitCode).toBe(1);
      expect(payload.error).toMatchObject({
        code: 'OPERATION_PLAN_MISMATCH',
      });
      await expect(readFile(path.join(root, DEFAULT_CONFIG_FILE_NAME), 'utf8')).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('creates config when confirmed init matches the preview fingerprint', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      const preview = await executeCli(['init', '--json'], { cwd: root });
      const previewPayload = JSON.parse(preview.stdout);
      const result = await executeCli(
        ['init', '--yes', '--plan-fingerprint', previewPayload.operationPlan.fingerprint, '--json'],
        { cwd: root }
      );
      const payload = JSON.parse(result.stdout);

      expect(result.exitCode).toBe(0);
      expect(payload.operationPlan.fingerprint).toBe(previewPayload.operationPlan.fingerprint);
      expect(payload.operationPlan.confirmationRequired).toBe(false);
      await expect(readFile(path.join(root, DEFAULT_CONFIG_FILE_NAME), 'utf8')).resolves.toContain(
        'version: 1'
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('creates config when init is confirmed', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const nested = path.join(root, 'nested');

    try {
      await mkdir(nested);
      const result = await executeCli(['init', '--yes'], { cwd: root });

      expect(result.exitCode).toBe(0);
      await expect(readFile(path.join(root, DEFAULT_CONFIG_FILE_NAME), 'utf8')).resolves.toContain(
        'version: 1'
      );

      const doctor = await executeCli(['doctor'], {
        cwd: nested,
        nodeVersion: '20.19.0',
        commandRunner: () => '1.0.0',
      });

      expect(doctor.stdout).toContain('Config: ok');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('returns versioned JSON when init is confirmed', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      const result = await executeCli(['init', '--yes', '--json'], { cwd: root });
      const payload = JSON.parse(result.stdout);

      expect(result.exitCode).toBe(0);
      expect(payload).toMatchObject({
        schemaVersion: 1,
        status: 'ok',
        created: path.join(root, DEFAULT_CONFIG_FILE_NAME),
        operationPlan: {
          schemaVersion: 1,
          risk: 'medium',
          confirmationRequired: false,
          writes: [path.join(root, DEFAULT_CONFIG_FILE_NAME)],
          fingerprintAlgorithm: 'sha256-v2',
          fingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
        },
      });
      expect(payload.operationPlan.subjects).toEqual(
        expect.arrayContaining([
          `init:${path.join(root, DEFAULT_CONFIG_FILE_NAME)}`,
          expect.stringMatching(/^content-sha256:[a-f0-9]{64}$/),
          expect.stringMatching(/^content-length:\d+$/),
        ])
      );
      await expect(readFile(path.join(root, DEFAULT_CONFIG_FILE_NAME), 'utf8')).resolves.toContain(
        'version: 1'
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('does not overwrite an existing config', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      await executeCli(['init', '--yes'], { cwd: root });
      const result = await executeCli(['init', '--yes'], { cwd: root });

      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain('Error: ZaoWu config already exists.');
      expect(result.stderr).toContain('How to fix:');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

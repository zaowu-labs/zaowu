import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMMAND_CONTRACTS } from './command-contracts';
import { DEFAULT_CONFIG_FILE_NAME, executeCli } from './run';

describe('executeCli', () => {
  it('checks local environment health as JSON', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      await executeCli(['init', '--yes'], { cwd: root });

      const result = await executeCli(['doctor', '--json'], {
        cwd: root,
        platform: 'linux',
        nodeVersion: '20.19.0',
        commandRunner: (command) => {
          if (command === 'git') {
            return 'git version 2.44.0';
          }

          if (command === 'pnpm') {
            return '10.34.9';
          }

          throw new Error('unexpected command');
        },
      });

      expect(result.exitCode).toBe(0);
      expect(JSON.parse(result.stdout)).toMatchObject({
        schemaVersion: 1,
        status: 'ok',
        checks: [
          {
            name: 'Node.js',
            status: 'ok',
            version: 'v20.19.0',
          },
          {
            name: 'Git',
            status: 'ok',
            version: '2.44.0',
          },
          {
            name: 'pnpm',
            status: 'ok',
            version: '10.34.9',
          },
          {
            name: 'Config',
            status: 'ok',
            details: DEFAULT_CONFIG_FILE_NAME,
          },
          {
            name: 'AI provider',
            status: 'ok',
            details: 'echo (local, configured)',
          },
          {
            name: 'Command matrix',
            status: 'ok',
            details: `${COMMAND_CONTRACTS.length + 3} command surface(s) tracked`,
          },
        ],
        nextSteps: [],
        operationPlan: {
          schemaVersion: 1,
          risk: 'low',
          reads: [
            'nearest ZaoWu config path',
            'resolved ZaoWu config',
            'AI provider environment variable presence',
            'command contract registry',
          ],
          executes: ['git --version', 'pnpm --version', 'corepack pnpm --version'],
        },
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('warns when the configured AI provider is missing environment setup', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const previousKey = process.env.OPENAI_API_KEY;

    try {
      delete process.env.OPENAI_API_KEY;
      await executeCli(['init', '--yes'], { cwd: root });
      await executeCli(['config', 'set', 'ai.provider', 'openai', '--yes'], { cwd: root });

      const result = await executeCli(['doctor', '--json'], {
        cwd: root,
        nodeVersion: '20.19.0',
        commandRunner: (command) => {
          if (command === 'git') {
            return 'git version 2.44.0';
          }

          if (command === 'pnpm') {
            return '10.34.9';
          }

          throw new Error('unexpected command');
        },
      });
      const payload = JSON.parse(result.stdout);
      const aiCheck = payload.checks.find(
        (check: { name: string }) => check.name === 'AI provider'
      );

      expect(result.exitCode).toBe(0);
      expect(payload.status).toBe('warning');
      expect(aiCheck).toEqual({
        name: 'AI provider',
        status: 'warning',
        details: 'openai (network, missing config)',
        fix: 'Missing environment variable(s): OPENAI_API_KEY.',
      });
      expect(payload.nextSteps).toContain('Missing environment variable(s): OPENAI_API_KEY.');
    } finally {
      if (previousKey === undefined) {
        delete process.env.OPENAI_API_KEY;
      } else {
        process.env.OPENAI_API_KEY = previousKey;
      }

      await rm(root, { recursive: true, force: true });
    }
  });

  it('keeps doctor actionable when config exists but cannot be parsed', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      await writeFile(path.join(root, DEFAULT_CONFIG_FILE_NAME), 'not valid config\n', 'utf8');

      const result = await executeCli(['doctor', '--json'], {
        cwd: root,
        nodeVersion: '20.19.0',
        commandRunner: (command) => {
          if (command === 'git') {
            return 'git version 2.44.0';
          }

          if (command === 'pnpm') {
            return '10.34.9';
          }

          throw new Error('unexpected command');
        },
      });
      const payload = JSON.parse(result.stdout);

      expect(result.exitCode).toBe(0);
      expect(payload.status).toBe('warning');
      expect(payload.checks).toEqual(
        expect.arrayContaining([
          {
            name: 'Config',
            status: 'warning',
            details: DEFAULT_CONFIG_FILE_NAME,
            fix: 'Use the supported simple subset (top-level keys + one level of 2-space indented sections) or switch to JSON (zaowu.config.json).',
          },
          {
            name: 'AI provider',
            status: 'warning',
            details: 'not checked because config is invalid',
            fix: 'Run `zw config validate` before enabling provider-backed AI commands.',
          },
        ])
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('shows missing doctor checks as actionable next steps', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      const result = await executeCli(['doctor'], {
        cwd: root,
        nodeVersion: '18.0.0',
        commandRunner: () => {
          throw new Error('missing');
        },
      });

      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain('Status: Warning');
      expect(result.stdout).toContain('- Git: missing');
      expect(result.stdout).toContain('- pnpm: missing');
      expect(result.stdout).toContain('- Config: missing');
      expect(result.stdout).toContain('- AI provider: ok echo (local, configured)');
      expect(result.stdout).toContain(
        `- Command matrix: ok ${COMMAND_CONTRACTS.length + 3} command surface(s) tracked`
      );
      expect(result.stdout).toContain('Install Node.js 20.19.0 or newer.');
      expect(result.stdout).toContain('optional for CLI use; required for repository development');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('accepts pnpm provided through corepack', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      const result = await executeCli(['doctor', '--json'], {
        cwd: root,
        nodeVersion: '20.19.0',
        commandRunner: (command, args) => {
          if (command === 'git') {
            return 'git version 2.44.0';
          }

          if (command === 'pnpm') {
            throw new Error('pnpm shim missing');
          }

          if (command === 'corepack' && args.join(' ') === 'pnpm --version') {
            return '10.34.9';
          }

          throw new Error('unexpected command');
        },
      });

      const payload = JSON.parse(result.stdout);
      const pnpmCheck = payload.checks.find((check: { name: string }) => check.name === 'pnpm');

      expect(pnpmCheck).toEqual({
        name: 'pnpm',
        status: 'ok',
        version: '10.34.9',
        details: 'via corepack; optional for CLI use; required for repository development',
        required: false,
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it.each(['10.34.1', '11.5.1'])(
    'reports unsupported pnpm %s without blocking CLI readiness',
    async (version) => {
      const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

      try {
        await executeCli(['init', '--yes'], { cwd: root });

        const result = await executeCli(['doctor', '--json'], {
          cwd: root,
          platform: 'linux',
          nodeVersion: '20.19.0',
          commandRunner: (command) => {
            if (command === 'git') {
              return 'git version 2.44.0';
            }

            if (command === 'pnpm') {
              return version;
            }

            throw new Error('unexpected command');
          },
        });

        const payload = JSON.parse(result.stdout);
        const pnpmCheck = payload.checks.find((check: { name: string }) => check.name === 'pnpm');

        expect(payload.status).toBe('ok');
        expect(pnpmCheck).toEqual({
          name: 'pnpm',
          status: 'warning',
          version,
          required: false,
          details: 'optional for CLI use; required for repository development',
          fix: 'Use pnpm 10.34.9: run `corepack install` from the repository.',
        });
        expect(payload.nextSteps).not.toContain(
          'Use pnpm 10.34.9: run `corepack install` from the repository.'
        );
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    }
  );
});

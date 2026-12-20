import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { getCliVersion } from './version';
import { executeCli } from './run';

vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return { ...fs, readFileSync: vi.fn(fs.readFileSync) };
});

describe('getCliVersion', () => {
  it.each([
    '{}',
    '{',
    '{"name":"@zaowu-labs/cli","version":" "}',
    '{"name":"other","version":"1.0.5"}',
  ])('refuses to advertise a guessed version for invalid metadata %s', async (raw) => {
    vi.mocked(readFileSync).mockReturnValueOnce(raw);
    const result = await executeCli(['--version', '--json']);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe('');
    expect(JSON.parse(result.stderr).error).toMatchObject({
      code: 'INTERNAL_ERROR',
      fix: expect.stringContaining('Reinstall @zaowu-labs/cli'),
    });
  });

  it('explains how to recover from a missing package manifest', async () => {
    vi.mocked(readFileSync).mockImplementationOnce(() => {
      throw new Error('ENOENT');
    });
    const result = await executeCli(['-V']);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Reinstall @zaowu-labs/cli');
    expect(result.stderr).not.toContain('ENOENT');
  });

  it('reports the version from the CLI package manifest', () => {
    const packageJson = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8')
    ) as { version: string };

    expect(getCliVersion()).toBe(packageJson.version);
    expect(getCliVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });
});

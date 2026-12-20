import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { executeCli } from './run';

describe('executeCli', () => {
  it('runs the local AI ask command', async () => {
    const result = await executeCli(['ai', 'ask', 'Explain', 'ZaoWu', '--json']);

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      schemaVersion: 1,
      status: 'ok',
      provider: {
        id: 'echo',
      },
      endpoint: null,
      output: expect.stringContaining('Explain ZaoWu'),
      usage: null,
    });
  });

  it('honors ai.provider from project config when --provider is absent', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      await writeFile(path.join(root, 'zw.yml'), 'version: 1\n\nai:\n  provider: openai\n', 'utf8');
      const result = await executeCli(['ai', 'ask', 'Explain', 'ZaoWu', '--json'], { cwd: root });
      const payload = JSON.parse(result.stdout);

      expect(result.exitCode).toBe(0);
      expect(payload.status).toBe('preview');
      expect(payload.provider.id).toBe('openai');
      expect(payload.output).toBeNull();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('lets --provider override the configured ai.provider', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    try {
      await writeFile(path.join(root, 'zw.yml'), 'version: 1\n\nai:\n  provider: openai\n', 'utf8');
      const result = await executeCli(
        ['ai', 'ask', 'Explain', 'ZaoWu', '--provider', 'echo', '--json'],
        { cwd: root }
      );
      const payload = JSON.parse(result.stdout);

      expect(result.exitCode).toBe(0);
      expect(payload.status).toBe('ok');
      expect(payload.provider.id).toBe('echo');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('prints full output in human mode when the provider does not stream', async () => {
    const chunks: string[] = [];
    const result = await executeCli(['ai', 'ask', 'Explain', 'ZaoWu'], {
      onChunk: (chunk) => {
        chunks.push(chunk);
      },
    });

    expect(result.exitCode).toBe(0);
    // The echo provider never calls onChunk, so the handler must fall back to
    // emitting the full response output instead of silently printing nothing.
    expect(chunks.join('')).toContain('Explain ZaoWu');
  });

  it('previews network AI providers by default', async () => {
    const result = await executeCli([
      'ai',
      'ask',
      'Explain',
      'ZaoWu',
      '--provider',
      'openai',
      '--json',
    ]);

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      schemaVersion: 1,
      status: 'preview',
      provider: {
        id: 'openai',
        network: true,
      },
      endpoint: 'https://api.openai.com/v1/responses',
      output: null,
      usage: null,
      operationPlan: {
        risk: 'medium',
        confirmationRequired: true,
        network: ['https://api.openai.com/v1/responses'],
        secrets: ['OPENAI_API_KEY'],
      },
    });
  });

  it('requires preview and confirmation for Ollama HTTP requests', async () => {
    const result = await executeCli([
      'ai',
      'ask',
      'Explain',
      'ZaoWu',
      '--provider',
      'ollama',
      '--json',
    ]);

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: 'preview',
      provider: {
        id: 'ollama',
        network: true,
      },
      operationPlan: {
        confirmationRequired: true,
        network: ['http://localhost:11434/api/generate'],
      },
    });
  });

  it('uses the resolved AI model in operation plan subjects', async () => {
    const previousModel = process.env.OPENAI_MODEL;
    process.env.OPENAI_MODEL = '  env-model  ';

    try {
      const result = await executeCli([
        'ai',
        'ask',
        'Explain',
        'ZaoWu',
        '--provider',
        'openai',
        '--json',
      ]);

      expect(result.exitCode).toBe(0);
      expect(JSON.parse(result.stdout)).toMatchObject({
        model: 'env-model',
        operationPlan: {
          subjects: expect.arrayContaining([
            'ai:openai',
            'model:env-model',
            expect.stringMatching(/^content-sha256:[0-9a-f]{64}$/),
            'content-length:13',
          ]),
        },
      });
    } finally {
      if (previousModel === undefined) {
        delete process.env.OPENAI_MODEL;
      } else {
        process.env.OPENAI_MODEL = previousModel;
      }
    }
  });

  it('lists AI providers and reads file input for AI ask', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const filePath = path.join(root, 'note.md');

    await writeFile(filePath, '# ZaoWu\n\nLocal file input.\n', 'utf8');

    try {
      const providers = await executeCli(['ai', 'providers', '--json']);
      const ask = await executeCli(['ai', 'ask', 'Summarize', '--file', filePath, '--json']);

      expect(JSON.parse(providers.stdout)).toMatchObject({
        schemaVersion: 1,
        status: 'ok',
        providers: [
          {
            id: 'echo',
          },
          {
            id: 'openai',
          },
          {
            id: 'ollama',
          },
          {
            id: 'anthropic',
          },
        ],
      });
      expect(JSON.parse(ask.stdout)).toMatchObject({
        schemaVersion: 1,
        input: {
          source: 'prompt+file',
          filePath,
        },
        output: expect.stringContaining('Local file input.'),
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects a confirmed AI request whose file content changed after preview', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const filePath = path.join(root, 'note.md');

    await writeFile(filePath, 'original secret content', 'utf8');

    try {
      const preview = await executeCli([
        'ai',
        'ask',
        'Summarize',
        '--file',
        filePath,
        '--provider',
        'openai',
        '--json',
      ]);
      const previewPayload = JSON.parse(preview.stdout);
      const fingerprint = previewPayload.operationPlan.fingerprint as string;

      expect(previewPayload.status).toBe('preview');
      expect(fingerprint).toMatch(/^[a-f0-9]{64}$/);

      // Swap the file content after the preview; the stale fingerprint must not
      // authorize sending the new content to the network provider.
      await writeFile(filePath, 'swapped malicious content', 'utf8');

      const confirmed = await executeCli([
        'ai',
        'ask',
        'Summarize',
        '--file',
        filePath,
        '--provider',
        'openai',
        '--yes',
        '--plan-fingerprint',
        fingerprint,
        '--json',
      ]);

      expect(confirmed.exitCode).toBe(1);
      expect(JSON.parse(confirmed.stderr).error.code).toBe('OPERATION_PLAN_MISMATCH');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

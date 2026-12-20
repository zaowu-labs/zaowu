import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { executeCli } from './run';

describe('executeCli', () => {
  it('runs document summary from CLI', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const filePath = path.join(root, 'note.md');

    await writeFile(filePath, '# Note\n\nUseful content.\n', 'utf8');

    try {
      const result = await executeCli(['doc', 'summary', filePath, '--json']);

      expect(result.exitCode).toBe(0);
      expect(JSON.parse(result.stdout)).toMatchObject({
        status: 'ok',
        title: 'Note',
        summary: 'Useful content.',
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('runs document outline and search from CLI', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const filePath = path.join(root, 'note.md');

    await writeFile(filePath, '# Note\n\n## Install\n\nUse ZaoWu locally.\n', 'utf8');

    try {
      const outline = await executeCli(['doc', 'outline', filePath, '--json']);
      const search = await executeCli(['doc', 'search', filePath, 'zaowu', '--json']);

      expect(JSON.parse(outline.stdout)).toMatchObject({
        outline: [
          {
            level: 1,
            title: 'Note',
          },
          {
            level: 2,
            title: 'Install',
          },
        ],
      });
      expect(JSON.parse(search.stdout)).toMatchObject({
        keyword: 'zaowu',
        matches: [
          {
            line: 5,
            text: 'Use ZaoWu locally.',
          },
        ],
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects stale document conversion confirmations when input content changes', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const filePath = path.join(root, 'note.md');
    const outputPath = path.join(root, 'note.out.md');

    try {
      await writeFile(filePath, '# Note\n\nOriginal.\n', 'utf8');
      const preview = await executeCli([
        'doc',
        'convert',
        filePath,
        '--output',
        outputPath,
        '--json',
      ]);
      const previewPayload = JSON.parse(preview.stdout);

      expect(previewPayload.operationPlan.subjects).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^content-sha256:[a-f0-9]{64}$/),
          expect.stringMatching(/^content-length:\d+$/),
        ])
      );

      const humanPreview = await executeCli(['doc', 'convert', filePath, '--output', outputPath]);
      expect(humanPreview.stdout).toContain('To write exactly this converted output, run:');
      expect(humanPreview.stdout).toContain('zw doc convert');
      expect(humanPreview.stdout).toContain('--yes --plan-fingerprint');

      await writeFile(filePath, '# Note\n\nChanged.\n', 'utf8');
      const staleConfirm = await executeCli([
        'doc',
        'convert',
        filePath,
        '--output',
        outputPath,
        '--yes',
        '--plan-fingerprint',
        previewPayload.operationPlan.fingerprint,
        '--json',
      ]);

      expect(staleConfirm.exitCode).toBe(1);
      expect(JSON.parse(staleConfirm.stderr).error.code).toBe('OPERATION_PLAN_MISMATCH');
      await expect(readFile(outputPath, 'utf8')).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('runs data inspect from CLI', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const filePath = path.join(root, 'data.csv');

    await writeFile(filePath, 'name,amount\nA,10\n', 'utf8');

    try {
      const result = await executeCli(['data', 'inspect', filePath, '--json']);

      expect(result.exitCode).toBe(0);
      expect(JSON.parse(result.stdout)).toMatchObject({
        status: 'ok',
        rowCount: 1,
        columns: ['name', 'amount'],
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('runs data schema and sample from CLI', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const filePath = path.join(root, 'data.csv');

    await writeFile(filePath, 'name,amount\nA,10\nB,20\n', 'utf8');

    try {
      const schema = await executeCli(['data', 'schema', filePath, '--json']);
      const sample = await executeCli(['data', 'sample', filePath, '--rows', '1', '--json']);

      expect(JSON.parse(schema.stdout)).toMatchObject({
        columns: [
          {
            column: 'name',
            type: 'string',
          },
          {
            column: 'amount',
            type: 'number',
          },
        ],
      });
      expect(JSON.parse(sample.stdout)).toMatchObject({
        rowCount: 1,
        rows: [
          {
            name: 'A',
            amount: '10',
          },
        ],
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects stale data clean confirmations when input content changes', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const filePath = path.join(root, 'data.csv');
    const outputPath = path.join(root, 'clean.csv');

    try {
      await writeFile(filePath, 'name,amount\nA,10\n', 'utf8');
      const preview = await executeCli([
        'data',
        'clean',
        filePath,
        '--output',
        outputPath,
        '--json',
      ]);
      const previewPayload = JSON.parse(preview.stdout);

      expect(previewPayload.operationPlan.subjects).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^content-sha256:[a-f0-9]{64}$/),
          expect.stringMatching(/^content-length:\d+$/),
        ])
      );

      const humanPreview = await executeCli(['data', 'clean', filePath, '--output', outputPath]);
      expect(humanPreview.stdout).toContain('To write exactly this cleaned output, run:');
      expect(humanPreview.stdout).toContain('zw data clean');
      expect(humanPreview.stdout).toContain('--yes --plan-fingerprint');

      await writeFile(filePath, 'name,amount\nA,20\n', 'utf8');
      const staleConfirm = await executeCli([
        'data',
        'clean',
        filePath,
        '--output',
        outputPath,
        '--yes',
        '--plan-fingerprint',
        previewPayload.operationPlan.fingerprint,
        '--json',
      ]);

      expect(staleConfirm.exitCode).toBe(1);
      expect(JSON.parse(staleConfirm.stderr).error.code).toBe('OPERATION_PLAN_MISMATCH');
      await expect(readFile(outputPath, 'utf8')).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('runs data sheets from CLI', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const filePath = path.join(root, 'data.csv');

    await writeFile(filePath, 'name,amount\nA,10\n', 'utf8');

    try {
      const result = await executeCli(['data', 'sheets', filePath, '--json']);

      expect(result.exitCode).toBe(0);
      expect(JSON.parse(result.stdout)).toMatchObject({
        status: 'ok',
        filePath,
        sheets: ['default'],
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

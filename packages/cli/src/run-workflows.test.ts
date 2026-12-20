import { mkdir, mkdtemp, stat, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { executeCli } from './run';

describe('executeCli', () => {
  it('runs auto plan from CLI', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const filePath = path.join(root, 'workflow.yml');

    await writeFile(
      filePath,
      'name: demo\nvars:\n  target: ZaoWu\nsteps:\n  - name: hello\n    message: Hello {{target}}\n',
      'utf8'
    );

    try {
      const plan = await executeCli(['auto', 'plan', filePath, '--json']);

      expect(JSON.parse(plan.stdout)).toMatchObject({
        schemaVersion: 1,
        workflow: {
          name: 'demo',
        },
        policy: {
          schemaVersion: 1,
          shell: 'blocked',
        },
        sandbox: {
          schemaVersion: 1,
          root: 'workflow-directory',
          workflowDirectory: root,
          shellCommands: 'blocked',
        },
        steps: [
          {
            name: 'hello',
            preview: 'Hello ZaoWu',
            blocked: false,
            policyDecision: 'allowed',
            operationPlan: {
              risk: 'low',
              confirmationRequired: false,
              executes: [],
            },
          },
        ],
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('previews auto writeFile runs with explicit write targets', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const filePath = path.join(root, 'workflow.yml');
    const outputPath = path.join(root, 'report.txt');

    try {
      await writeFile(
        filePath,
        [
          'name: writer',
          'permissions:',
          '  fileWrites: prompt',
          'steps:',
          '  - name: save',
          '    writeFile:',
          '      path: report.txt',
          '      content: Hello',
          '',
        ].join('\n'),
        'utf8'
      );

      const result = await executeCli(['auto', 'run', filePath, '--json']);
      const payload = JSON.parse(result.stdout);

      expect(result.exitCode).toBe(0);
      expect(payload).toMatchObject({
        status: 'preview',
        operationPlan: {
          risk: 'high',
          confirmationRequired: true,
          writes: [outputPath],
        },
      });
      expect(payload.operationPlan.subjects).toEqual(
        expect.arrayContaining([
          'step:save',
          'content-length:5',
          expect.stringMatching(/^content-sha256:[a-f0-9]{64}$/),
        ])
      );

      await writeFile(
        filePath,
        [
          'name: writer',
          'permissions:',
          '  fileWrites: prompt',
          'steps:',
          '  - name: save',
          '    writeFile:',
          '      path: report.txt',
          '      content: Changed',
          '',
        ].join('\n'),
        'utf8'
      );

      const mismatch = await executeCli([
        'auto',
        'run',
        filePath,
        '--yes',
        '--plan-fingerprint',
        payload.operationPlan.fingerprint,
        '--json',
      ]);
      expect(mismatch.exitCode).toBe(1);
      expect(JSON.parse(mismatch.stderr)).toMatchObject({
        error: {
          code: 'OPERATION_PLAN_MISMATCH',
        },
      });
      await expect(readFile(outputPath, 'utf8')).rejects.toThrow();

      const currentPreview = await executeCli(['auto', 'run', filePath, '--json']);
      const currentPlan = JSON.parse(currentPreview.stdout).operationPlan;
      const confirmed = await executeCli([
        'auto',
        'run',
        filePath,
        '--yes',
        '--plan-fingerprint',
        currentPlan.fingerprint,
        '--json',
      ]);
      expect(confirmed.exitCode).toBe(0);
      await expect(readFile(outputPath, 'utf8')).resolves.toBe('Changed');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('previews sensitive plugin and web commands by default', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const sourceDir = path.join(root, 'plugin source');

    try {
      await mkdir(sourceDir, { recursive: true });
      await writeFile(
        path.join(sourceDir, 'zaowu.plugin.json'),
        JSON.stringify({ schemaVersion: 1, id: 'local-tool' }),
        'utf8'
      );

      const plugin = await executeCli(['plugin', 'install', 'readme-gen', '--json'], { cwd: root });
      const pluginHuman = await executeCli(
        ['plugin', 'install', 'local-tool', '--source', sourceDir],
        {
          cwd: root,
        }
      );
      const web = await executeCli(['web', 'inspect', 'https://example.com', '--json']);
      const webHuman = await executeCli(['web', 'fetch', 'https://example.com']);

      expect(JSON.parse(plugin.stdout)).toMatchObject({
        status: 'preview',
        wroteFile: false,
        operationPlan: {
          risk: 'medium',
          confirmationRequired: true,
        },
      });
      expect(JSON.parse(web.stdout)).toMatchObject({
        status: 'preview',
        url: 'https://example.com/',
        operationPlan: {
          risk: 'medium',
          confirmationRequired: true,
          network: ['https://example.com/'],
        },
      });
      expect(pluginHuman.stdout).toContain(`--source '${sourceDir}'`);
      if (path.sep === '\\') {
        expect(pluginHuman.stdout).not.toContain(sourceDir.replaceAll('\\', '\\\\'));
      }
      expect(webHuman.stdout).toContain('To fetch exactly this URL, run:');
      expect(webHuman.stdout).toContain(
        'zw web fetch https://example.com --yes --plan-fingerprint'
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects stale plugin install confirmations when the target state changes', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const pluginDir = path.join(root, '.zaowu', 'plugins');
    const pluginPath = path.join(pluginDir, 'readme-gen.json');

    try {
      const preview = await executeCli(['plugin', 'install', 'readme-gen', '--json'], {
        cwd: root,
      });
      const previewPayload = JSON.parse(preview.stdout);

      expect(previewPayload.operationPlan.subjects).toEqual(
        expect.arrayContaining(['target-state:missing'])
      );

      await mkdir(pluginDir, { recursive: true });
      await writeFile(pluginPath, '{"id":"readme-gen","source":"manual","installedAt":null}\n');

      const staleConfirm = await executeCli(
        [
          'plugin',
          'install',
          'readme-gen',
          '--yes',
          '--plan-fingerprint',
          previewPayload.operationPlan.fingerprint,
          '--json',
        ],
        { cwd: root }
      );

      expect(staleConfirm.exitCode).toBe(1);
      expect(JSON.parse(staleConfirm.stderr).error.code).toBe('OPERATION_PLAN_MISMATCH');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects plugin targets that are directories before planning writes', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const pluginPath = path.join(root, '.zaowu', 'plugins', 'readme-gen.json');

    try {
      await mkdir(pluginPath, { recursive: true });
      const preview = await executeCli(['plugin', 'install', 'readme-gen', '--json'], {
        cwd: root,
      });
      expect(preview.exitCode).toBe(1);
      expect(JSON.parse(preview.stderr).error.code).toBe('PLUGIN_PATH_UNSAFE');
      expect((await stat(pluginPath)).isDirectory()).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects stale plugin remove confirmations when the manifest changes', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));
    const pluginPath = path.join(root, '.zaowu', 'plugins', 'readme-gen.json');

    try {
      await executeCli(['plugin', 'install', 'readme-gen', '--yes', '--json'], { cwd: root });
      const preview = await executeCli(['plugin', 'remove', 'readme-gen', '--json'], { cwd: root });
      const previewPayload = JSON.parse(preview.stdout);

      expect(previewPayload.operationPlan.subjects).toEqual(
        expect.arrayContaining([
          'target-state:exists',
          expect.stringMatching(/^target-content-sha256:[a-f0-9]{64}$/),
        ])
      );

      await writeFile(pluginPath, '{"id":"readme-gen","source":"changed","installedAt":null}\n');

      const staleConfirm = await executeCli(
        [
          'plugin',
          'remove',
          'readme-gen',
          '--yes',
          '--plan-fingerprint',
          previewPayload.operationPlan.fingerprint,
          '--json',
        ],
        { cwd: root }
      );

      expect(staleConfirm.exitCode).toBe(1);
      expect(JSON.parse(staleConfirm.stderr).error.code).toBe('OPERATION_PLAN_MISMATCH');
      await expect(readFile(pluginPath, 'utf8')).resolves.toContain('changed');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('runs plugin validate from CLI', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'zaowu-cli-'));

    await writeFile(
      path.join(root, 'zaowu.plugin.json'),
      JSON.stringify({ id: 'local-tool' }),
      'utf8'
    );

    try {
      const validation = await executeCli(['plugin', 'validate', root, '--json']);

      expect(JSON.parse(validation.stdout)).toMatchObject({
        status: 'ok',
        manifest: {
          id: 'local-tool',
        },
        errors: [],
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('creates teaching quiz with canvas-csv format from CLI', async () => {
    const result = await executeCli([
      'teach',
      'quiz',
      'TypeScript is cool. Interfaces define shape.',
      '--format',
      'canvas-csv',
      '--json',
    ]);

    expect(result.exitCode).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload.format).toBe('canvas-csv');
    expect(payload.content).toContain('Type,Question Text,Points');
    expect(payload.content).toContain('TypeScript is cool.');
  });
});

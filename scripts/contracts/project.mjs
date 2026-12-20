import { ok as assert } from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { importBuiltPackage } from './runner.mjs';
import path from 'node:path';

/** @param {import("./runner.mjs").Contracts} context */
export async function verifyProject({ root, fixture, assertValid, runCliJson, runCliErrorJson }) {
  const configPackage = await importBuiltPackage('config');

  const plugin = await importBuiltPackage('plugin');

  const pluginSourcePath = path.join(root, 'examples', 'plugins', 'hello');

  const configValidateFixture = await fixture('config');
  await writeFile(
    path.join(configValidateFixture, 'zw.yml'),
    [
      'version: 1',
      '',
      'project:',
      '  name: contract',
      '',
      'ai:',
      '  provider: echo',
      '',
      'defaults:',
      '  output: human',
      '',
      'paths:',
      '  workspace: .',
      '  cache: .zaowu/cache',
      '',
    ].join('\n')
  );

  const configValidation = await configPackage.validateResolvedConfig(configValidateFixture);
  const configSet = await configPackage.setResolvedConfigValue('project.name', 'contract-next', {
    cwd: configValidateFixture,
  });
  const configMigration = await configPackage.migrateResolvedConfig({
    cwd: configValidateFixture,
  });

  assert(configValidation.schemaVersion === 1, 'config validate result schemaVersion must be 1.');
  assertValid('configValidate', configValidation);
  assert(configSet.schemaVersion === 1, 'config set result schemaVersion must be 1.');
  assert(configSet.status === 'preview', 'config set package output should preview by default.');
  assertValid('configSet', configSet);
  assert(configMigration.schemaVersion === 1, 'config migrate result schemaVersion must be 1.');
  assertValid('configMigrate', configMigration);

  const packageFixture = await fixture('plugins');
  const pluginList = await plugin.listPlugins({ cwd: packageFixture });
  const pluginInstall = await plugin.installPlugin('contract-plugin', { cwd: packageFixture });
  const pluginRemove = await plugin.removePlugin('contract-plugin', { cwd: packageFixture });
  const pluginValidation = await plugin.validatePluginSource(pluginSourcePath);

  assertValid('pluginList', pluginList);
  assertValid('pluginInstall', pluginInstall);
  assertValid('pluginRemove', pluginRemove);
  assertValid('pluginValidate', pluginValidation);
  assert(pluginInstall.status === 'preview', 'plugin install package output should preview.');
  assert(pluginRemove.status === 'preview', 'plugin remove package output should preview.');

  const cliInitFixture = await fixture('init');
  const cliInitPreview = runCliJson(['init'], { cwd: cliInitFixture });
  const cliInitMismatch = runCliErrorJson(
    ['init', '--yes', '--plan-fingerprint', '0'.repeat(64)],
    'OPERATION_PLAN_MISMATCH',
    { cwd: cliInitFixture }
  );
  const cliInitCreated = runCliJson(
    ['init', '--yes', '--plan-fingerprint', cliInitPreview.operationPlan.fingerprint],
    { cwd: cliInitFixture }
  );
  const cliConfigPath = runCliJson(['config', 'path'], { cwd: cliInitFixture });
  const cliConfigShow = runCliJson(['config', 'show'], { cwd: cliInitFixture });
  const cliConfigGet = runCliJson(['config', 'get', 'project.name'], {
    cwd: cliInitFixture,
  });
  const cliConfigValidation = runCliJson(['config', 'validate'], { cwd: cliInitFixture });
  const cliConfigSet = runCliJson(['config', 'set', 'project.name', 'contract-cli'], {
    cwd: cliInitFixture,
  });
  const cliConfigMigration = runCliJson(['config', 'migrate'], { cwd: cliInitFixture });
  const cliPluginList = runCliJson(['plugin', 'list'], { cwd: cliInitFixture });
  const cliPluginInstall = runCliJson(['plugin', 'install', 'contract-plugin'], {
    cwd: cliInitFixture,
  });
  const cliPluginRemove = runCliJson(['plugin', 'remove', 'contract-plugin'], {
    cwd: cliInitFixture,
  });

  assertValid('init', cliInitPreview);
  assertValid('init', cliInitCreated);
  assertValid('configPath', cliConfigPath);
  assertValid('configShow', cliConfigShow);
  assertValid('configGet', cliConfigGet);
  assertValid('configSet', cliConfigSet);
  assertValid('configMigrate', cliConfigMigration);
  assertValid('configValidate', cliConfigValidation);
  assertValid('pluginList', cliPluginList);
  assertValid('pluginInstall', cliPluginInstall);
  assertValid('pluginRemove', cliPluginRemove);
  assert(cliInitPreview.schemaVersion === 1, 'CLI init preview schemaVersion must be 1.');
  assert(cliInitPreview.dryRun === true, 'CLI init preview should report dryRun true.');
  assert(
    cliInitPreview.operationPlan?.confirmationRequired === true,
    'CLI init preview should require confirmation.'
  );
  assert(
    /^[a-f0-9]{64}$/.test(cliInitPreview.operationPlan?.fingerprint ?? ''),
    'CLI init preview should expose a sha256 operation plan fingerprint.'
  );
  assert(
    cliInitPreview.operationPlan?.fingerprintAlgorithm === 'sha256-v2',
    'CLI init preview should expose the operation plan fingerprint algorithm.'
  );
  assert(
    cliInitPreview.operationPlan?.subjects?.some((subject) =>
      /^content-sha256:[a-f0-9]{64}$/.test(subject)
    ),
    'CLI init preview operation plan should bind the generated config content hash.'
  );
  assert(
    cliInitMismatch.error.code === 'OPERATION_PLAN_MISMATCH',
    'CLI init should reject mismatched operation plan fingerprints.'
  );
  assert(cliInitCreated.schemaVersion === 1, 'CLI init created schemaVersion must be 1.');
  assert(
    cliInitCreated.operationPlan?.confirmationRequired === false,
    'CLI init created output should not require further confirmation.'
  );
  assert(
    cliInitCreated.operationPlan?.fingerprint === cliInitPreview.operationPlan?.fingerprint,
    'CLI init confirmation should preserve the preview operation plan fingerprint.'
  );
  assert(cliConfigValidation.schemaVersion === 1, 'CLI config validate schemaVersion must be 1.');
  assert(cliConfigValidation.status === 'ok', 'CLI config validate should be ok after init.');
  assert(cliConfigSet.schemaVersion === 1, 'CLI config set schemaVersion must be 1.');
  assert(
    cliConfigSet.operationPlan?.confirmationRequired === true,
    'CLI config set preview should require confirmation.'
  );
  assert(
    /^[a-f0-9]{64}$/.test(cliConfigSet.operationPlan?.fingerprint ?? ''),
    'CLI config set preview should expose an operation plan fingerprint.'
  );
  assert(
    cliConfigSet.operationPlan?.subjects?.some((subject) =>
      /^content-sha256:[a-f0-9]{64}$/.test(subject)
    ),
    'CLI config set operation plan should bind the preview config content hash.'
  );
  assert(cliConfigMigration.schemaVersion === 1, 'CLI config migrate schemaVersion must be 1.');
  assert(
    cliConfigMigration.operationPlan?.confirmationRequired === false,
    'CLI config migrate unchanged output should not require confirmation.'
  );
  assert(cliConfigPath.schemaVersion === 1, 'CLI config path schemaVersion must be 1.');
  assert(cliConfigShow.schemaVersion === 1, 'CLI config show schemaVersion must be 1.');
  assert(cliConfigGet.schemaVersion === 1, 'CLI config get schemaVersion must be 1.');
  assert(
    cliPluginInstall.operationPlan?.confirmationRequired === true,
    'CLI plugin install preview should require confirmation.'
  );
  assert(
    cliPluginInstall.operationPlan?.subjects?.includes('target-state:missing'),
    'CLI plugin install preview should bind the plugin target state.'
  );
  assert(
    cliPluginInstall.operationPlan?.subjects?.includes(`plugin:${cliPluginInstall.plugin.id}`) &&
      cliPluginInstall.operationPlan?.subjects?.includes(
        `source:${cliPluginInstall.plugin.source}`
      ),
    'CLI plugin install preview should bind the actual installed id and source.'
  );
  assert(
    cliPluginInstall.plugin.installedAt === null &&
      cliPluginInstall.operationPlan?.notes?.some((note) =>
        note.includes('timestamp is generated at confirmation')
      ),
    'CLI plugin install preview should disclose its generated confirmation timestamp.'
  );
  const cliPluginInstalled = runCliJson(
    [
      'plugin',
      'install',
      'contract-plugin',
      '--yes',
      '--plan-fingerprint',
      cliPluginInstall.operationPlan.fingerprint,
    ],
    { cwd: cliInitFixture }
  );
  assertValid('pluginInstall', cliPluginInstalled);
  assert(
    cliPluginInstalled.plugin.installedAt !== null &&
      cliPluginInstalled.operationPlan.fingerprint === cliPluginInstall.operationPlan.fingerprint,
    'Confirmed plugin install should bind the same id/source/state plan while generating its timestamp.'
  );
  assert(
    cliPluginRemove.operationPlan?.confirmationRequired === true,
    'CLI plugin remove preview should require confirmation.'
  );
  assert(
    cliPluginRemove.operationPlan?.subjects?.includes('target-state:missing'),
    'CLI plugin remove preview should bind the missing plugin target state.'
  );

  const cliPluginValidation = runCliJson(['plugin', 'validate', pluginSourcePath]);

  assertValid('pluginValidate', cliPluginValidation);
}

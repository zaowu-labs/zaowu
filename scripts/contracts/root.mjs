import { ok as assert } from 'node:assert/strict';
import { URL } from 'node:url';
import { importBuiltPackage } from './runner.mjs';
import path from 'node:path';

/** @param {import("./runner.mjs").Contracts} context */
export async function verifyRoot({ schemas, assertValid, runCliJson, runCliErrorJson }) {
  const core = await importBuiltPackage('core');

  const { COMMAND_CONTRACTS } = await import(
    new URL('../../packages/cli/dist/command-contracts.js', import.meta.url).href
  );

  const search = runCliJson(['help', 'doc', '--search', 'links']);
  assertValid('help', search);
  assert(
    search.matches[0]?.helpCommand === 'zw help doc extract',
    'Scoped discovery should link to action help.'
  );

  for (const contract of COMMAND_CONTRACTS.filter((candidate) => candidate.id !== 'root.help')) {
    assert(
      typeof contract.schemaFile === 'string',
      `${contract.id} must register a result schema file.`
    );
    assert(
      Object.values(schemas).some(
        (schema) =>
          path.basename(contract.schemaFile) === path.basename(new URL(schema.$id).pathname)
      ),
      `${contract.id} schema file must be loaded by the JSON contract gate.`
    );
  }

  const cliVersion = runCliJson(['--version']);

  assertValid('version', cliVersion);
  assert(cliVersion.schemaVersion === 1, 'CLI version schemaVersion must be 1.');

  for (const contract of COMMAND_CONTRACTS) {
    const help = runCliJson([...contract.helpArgs]);

    assertValid('help', help);
    assert(help.schemaVersion === 1, `${contract.id} help schemaVersion must be 1.`);
  }

  const schemaErrorCodes = schemas.error.properties.error.properties.code.enum;
  assert(
    JSON.stringify([...schemaErrorCodes].sort()) ===
      JSON.stringify([...core.ZAOWU_ERROR_CODES].sort()),
    'Command error schema code enum must match the core error code registry.'
  );

  const cliDoctor = runCliJson(['doctor']);

  assertValid('doctor', cliDoctor);

  assert(cliDoctor.schemaVersion === 1, 'CLI doctor result schemaVersion must be 1.');
  assert(cliDoctor.operationPlan?.risk === 'low', 'CLI doctor should expose low-risk diagnostics.');

  assert(
    cliDoctor.operationPlan?.executes?.includes('corepack pnpm --version'),
    'CLI doctor operation plan should disclose the Corepack pnpm check.'
  );
  assert(
    ['Node.js', 'Git', 'pnpm', 'Config', 'AI provider', 'Command matrix'].every((name) =>
      cliDoctor.checks.some((check) => check.name === name)
    ),
    'CLI doctor should expose Node.js, Git, pnpm, Config, AI provider, and command matrix checks.'
  );

  runCliErrorJson(['unknown-command'], 'UNKNOWN_COMMAND');
}

import './isolate-fixture-git.mjs';
import process from 'node:process';
import { createRunner, withWorkspace } from './contracts/runner.mjs';
import { loadContracts } from './contracts/schemas.mjs';
import { verifyRoot } from './contracts/root.mjs';
import { verifyProject } from './contracts/project.mjs';
import { verifyAI } from './contracts/ai.mjs';
import { verifyAutomation } from './contracts/automation.mjs';
import { verifyTeachWeb } from './contracts/teach-web.mjs';
import { verifyDoc } from './contracts/doc.mjs';
import { verifyData } from './contracts/data.mjs';
import { verifyTables } from './contracts/tables.mjs';
import { verifyDevPackage } from './contracts/dev-package.mjs';
import { verifyDev } from './contracts/dev.mjs';

const suites = new Map([
  ['root', [verifyRoot]],
  ['project', [verifyProject]],
  ['ai', [verifyAI]],
  ['auto', [verifyAutomation]],
  ['teach-web', [verifyTeachWeb]],
  ['doc', [verifyDoc, verifyTables]],
  ['data', [verifyData, verifyTables]],
  ['dev', [verifyDevPackage, verifyDev]],
]);
async function main(requested) {
  const names = requested.length ? requested : [...suites.keys()];
  const checks = new Set();
  for (const name of names) {
    const group = suites.get(name);
    if (!group) {
      process.stderr.write(
        'Unknown contract suite ' +
          JSON.stringify(name) +
          '. Choose from ' +
          [...suites.keys()].join(', ') +
          '.\n'
      );
      process.exitCode = 2;
      return;
    }
    for (const check of group) checks.add(check);
  }

  const contracts = await loadContracts();
  await withWorkspace(async (root, fixture) => {
    const context = createRunner(root, fixture, contracts);
    for (const verify of checks) await verify(context);
    if (!requested.length) contracts.assertComplete();
  });
  process.stdout.write('ZaoWu JSON contracts: ok\n');
}

await main(process.argv.slice(2));

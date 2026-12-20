import { deepStrictEqual, ok as assert } from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { URL } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';

function verifySharedFragments(schemas) {
  const operationPlan = schemas.shared.$defs.operationPlan;
  for (const field of ['subjects', 'fingerprintAlgorithm', 'fingerprint']) {
    assert(operationPlan.required.includes(field), `shared operationPlan must require ${field}.`);
  }
  assert(
    operationPlan.properties.fingerprintAlgorithm.const === 'sha256-v2',
    'shared operationPlan fingerprint algorithm must be sha256-v2.'
  );
  function reference(fragment, value, name) {
    deepStrictEqual(
      value,
      { $ref: schemas.shared.$id + '#/$defs/' + fragment },
      name + ' must reference the shared ' + fragment + ' fragment.'
    );
  }
  const ask = schemas.aiAsk.properties;
  reference('aiProviderDescriptor', ask.provider, 'ai ask provider');
  reference('aiInput', ask.input, 'ai ask input');
  reference('aiProviderDescriptor', schemas.aiProviders.properties.providers.items, 'ai providers');
  for (const name of ['aiAsk', 'aiProviders'])
    reference('aiProviderValidation', schemas[name].properties.validation, name);
  for (const name of ['autoPlan', 'autoRun', 'autoValidate']) {
    reference('autoPolicy', schemas[name].properties.policy, name);
    reference('autoSandbox', schemas[name].properties.sandbox, name);
  }
  for (const name of ['devCommit', 'devReview']) {
    reference('devChangeSummary', schemas[name].properties.summary, name);
    reference('devReviewFinding', schemas[name].properties.findings.items, name);
  }
  for (const name of [
    'aiAsk',
    'autoRun',
    'devCommit',
    'devReview',
    'devStatus',
    'devSync',
    'doctor',
    'init',
    'configSet',
    'configMigrate',
    'docConvert',
    'dataClean',
    'pluginInstall',
    'pluginRemove',
    'webInspect',
    'webFetch',
  ]) {
    reference('operationPlan', schemas[name].properties.operationPlan, name);
  }
  reference(
    'operationPlan',
    schemas.autoPlan.properties.steps.items.properties.operationPlan,
    'auto plan step'
  );
}

export async function loadContracts() {
  const dir = new URL('../../schemas/', import.meta.url);
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const files = (await readdir(dir)).filter((file) =>
    /^zaowu\.command\..+\.schema\.json$/.test(file)
  );
  const schemas = Object.create(null);
  const pending = new Set();
  for (const file of ['zaowu.config.schema.json', 'zaowu.plugin.schema.json', ...files]) {
    const name = file
      .replace(/^zaowu\.(command\.)?/, '')
      .replace(/\.schema\.json$/, '')
      .replace(/-jsonl$/, '-lines')
      .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    assert(!(name in schemas), 'Duplicate schema key for ' + file);
    const schema = JSON.parse(await readFile(new URL(file, dir), 'utf8'));
    assert(
      schema.$schema === 'https://json-schema.org/draft/2020-12/schema',
      name + ' must use draft 2020-12.'
    );
    assert(
      schema.$id === 'https://schemas.zaowu.dev/' + file,
      file + ' must declare its own schema id.'
    );
    assert(ajv.validateSchema(schema), name + ' should be a valid JSON Schema.');
    schemas[name] = schema;
    ajv.addSchema(schema);
    if (files.includes(file) && name !== 'shared') pending.add(name);
  }
  verifySharedFragments(schemas);
  const validators = Object.fromEntries(
    [...pending].map((name) => [name, ajv.compile(schemas[name])])
  );
  const assertValid = (name, value) => {
    const validator = validators[name];
    assert(validator, 'No registered contract for ' + name);
    const jsonValue = JSON.parse(JSON.stringify(value));
    assert(
      validator(jsonValue),
      `${name} JSON contract errors: ${ajv.errorsText(validator.errors, { separator: '; ' })}`
    );
    pending.delete(name);
  };
  function assertComplete() {
    assert(!pending.size, 'No positive contract example for ' + [...pending].join(', '));
  }
  return { schemas, validators, assertValid, assertComplete };
}

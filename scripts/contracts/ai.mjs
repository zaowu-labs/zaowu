import { ok as assert } from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { importBuiltPackage } from './runner.mjs';
import path from 'node:path';

/** @param {import("./runner.mjs").Contracts} context */
export async function verifyAI({ fixture, assertValid, runCliJson, runCliErrorJson }) {
  const ai = await importBuiltPackage('ai');

  const localAIAsk = await ai.askAI({ prompt: 'Explain ZaoWu' });
  const aiProviders = {
    schemaVersion: 1,
    status: 'ok',
    providers: ai.listAIProviders({}),
  };

  assert(localAIAsk.schemaVersion === 1, 'ai ask result schemaVersion must be 1.');
  assert(localAIAsk.status === 'ok', 'ai ask local provider output should be ok.');
  assert(localAIAsk.endpoint === null, 'local ai ask should expose a null endpoint.');
  assert(localAIAsk.usage === null, 'local ai ask should expose null usage.');
  assertValid('aiAsk', localAIAsk);
  assertValid('aiProviders', aiProviders);

  const cliAIProviders = runCliJson(['ai', 'providers']);
  const cliAIAsk = runCliJson(['ai', 'ask', 'Explain', 'ZaoWu']);
  const cliAIStdinPreview = runCliJson(
    ['ai', 'ask', 'Summarize', '--stdin', '--provider', 'openai'],
    { input: 'contract fixture\n' }
  );
  const cliAIPreview = runCliJson([
    'ai',
    'ask',
    'Summarize',
    '--file',
    'examples/docs/report.md',
    '--provider',
    'openai',
  ]);
  const cliAIPreviewEnvModel = runCliJson(['ai', 'ask', 'Summarize', '--provider', 'openai'], {
    env: {
      OPENAI_MODEL: 'contract-env-model',
    },
  });

  assertValid('aiProviders', cliAIProviders);
  assertValid('aiAsk', cliAIAsk);
  assertValid('aiAsk', cliAIPreview);
  assertValid('aiAsk', cliAIStdinPreview);
  assert(cliAIStdinPreview.status === 'preview', 'piped network input should preview');
  assert(cliAIStdinPreview.input.source === 'prompt+stdin', 'schema should expose piped context');
  assert(cliAIStdinPreview.input.stdinCharacters === 17, 'piped input should report string length');

  assert(cliAIProviders.schemaVersion === 1, 'CLI ai providers schemaVersion must be 1.');
  assert(
    cliAIProviders.providers.some((provider) => provider.id === 'openai'),
    'CLI ai providers should expose the OpenAI provider.'
  );
  assert(cliAIAsk.schemaVersion === 1, 'CLI ai ask schemaVersion must be 1.');
  assert(cliAIAsk.status === 'ok', 'CLI local ai ask should be ok.');
  assert(cliAIAsk.endpoint === null, 'CLI local ai ask should expose a null endpoint.');
  assert(cliAIAsk.usage === null, 'CLI local ai ask should expose null usage.');
  assert(
    cliAIAsk.operationPlan?.network?.length === 0,
    'CLI local ai ask should not report network access.'
  );
  assert(cliAIPreview.status === 'preview', 'CLI network ai ask should preview by default.');
  assert(
    cliAIPreview.endpoint === 'https://api.openai.com/v1/responses',
    'CLI network ai preview should disclose the resolved endpoint.'
  );
  assert(cliAIPreview.output === null, 'CLI network ai preview should not expose provider output.');
  assert(cliAIPreview.usage === null, 'CLI network ai preview should expose null usage.');
  assert(
    cliAIPreview.operationPlan?.confirmationRequired === true,
    'CLI network ai preview should require confirmation.'
  );
  assertValid('aiAsk', cliAIPreviewEnvModel);
  assert(
    cliAIPreviewEnvModel.model === 'contract-env-model',
    'CLI network ai preview should use OPENAI_MODEL when --model is absent.'
  );
  assert(
    cliAIPreviewEnvModel.operationPlan?.subjects?.includes('model:contract-env-model'),
    'CLI network ai operation plan should disclose the resolved env model.'
  );

  const answerDir = await fixture('answer');
  const savedArgs = [
    'ai',
    'ask',
    'Fixture saved answer',
    '--provider',
    'echo',
    '--output',
    'answer.md',
  ];
  const savedPreview = runCliJson(savedArgs, { cwd: answerDir });
  assertValid('aiAsk', savedPreview);
  assert(
    savedPreview.status === 'preview' &&
      savedPreview.output === null &&
      savedPreview.wroteFile === false,
    'CLI saved answer must preview before even a local write.'
  );
  assert(
    path.isAbsolute(savedPreview.outputPath) &&
      savedPreview.operationPlan.writes.includes(savedPreview.outputPath),
    'CLI saved answer must disclose its absolute destination.'
  );
  const savedAnswer = runCliJson(
    [...savedArgs, '--yes', '--plan-fingerprint', savedPreview.operationPlan.fingerprint],
    { cwd: answerDir }
  );
  assertValid('aiAsk', savedAnswer);
  assert(
    savedAnswer.wroteFile === true &&
      savedAnswer.operationPlan.fingerprint === savedPreview.operationPlan.fingerprint,
    'CLI saved answer must retain confirmation scope and report a completed write.'
  );
  assert(
    (await readFile(savedAnswer.outputPath, 'utf8')) === savedAnswer.output,
    'The saved file must contain the complete raw answer without CLI headings.'
  );

  runCliErrorJson(['ai', 'ask'], 'AI_PROMPT_REQUIRED');
  runCliErrorJson(['ai', 'ask', '--stdin', '--provider', 'echo'], 'AI_INPUT_STDIN_REQUIRED');
  runCliErrorJson(['ai', 'providers', '--provider', 'missing'], 'AI_PROVIDER_NOT_FOUND');
  runCliErrorJson(
    ['ai', 'ask', 'Explain', 'ZaoWu', '--provider', 'missing'],
    'AI_PROVIDER_NOT_FOUND'
  );
  runCliErrorJson(
    ['ai', 'ask', 'Explain', 'ZaoWu', '--provider', 'openai', '--yes'],
    'AI_PROVIDER_CONFIG_MISSING',
    {
      env: {
        OPENAI_API_KEY: '',
      },
    }
  );
}

import { ok as assert } from 'node:assert/strict';
import { importBuiltPackage } from './runner.mjs';

/** @param {import("./runner.mjs").Contracts} context */
export async function verifyTeachWeb({ assertValid, runCliJson, runCliErrorJson }) {
  const teach = await importBuiltPackage('teach');
  const web = await importBuiltPackage('web');

  const teachingPlan = await teach.createTeachingPlan('TypeScript basics');
  const teachingQuiz = await teach.createTeachingQuiz(
    'Variables store values. Functions group behavior.'
  );

  assertValid('teachPlan', teachingPlan);
  assertValid('teachQuiz', teachingQuiz);

  const fetcher = async (_url, init) => ({
    status: 200,
    statusText: 'OK',
    headers: {
      forEach(callback) {
        callback(init?.method === 'HEAD' ? 'text/html' : 'text/plain', 'content-type');
      },
    },
    async text() {
      return 'Contract body';
    },
  });
  const webInspectionPreview = await web.inspectWebTarget('https://example.com');
  const webInspection = await web.inspectWebTarget('https://example.com', {
    yes: true,
    fetcher,
  });
  const webFetchPreview = await web.fetchWebTarget('https://example.com');
  const webFetch = await web.fetchWebTarget('https://example.com', {
    yes: true,
    fetcher,
  });

  assertValid('webInspect', webInspectionPreview);
  assertValid('webInspect', webInspection);
  assertValid('webFetch', webFetchPreview);
  assertValid('webFetch', webFetch);
  assert(webInspectionPreview.status === 'preview', 'web inspect should preview by default.');
  assert(webFetchPreview.status === 'preview', 'web fetch should preview by default.');

  const cliTeachPlan = runCliJson(['teach', 'plan', 'TypeScript basics']);
  const cliTeachQuiz = runCliJson([
    'teach',
    'quiz',
    'Variables store values. Functions group behavior.',
  ]);
  const cliWebInspect = runCliJson(['web', 'inspect', 'https://example.com']);
  const cliWebFetch = runCliJson(['web', 'fetch', 'https://example.com']);

  assertValid('teachPlan', cliTeachPlan);
  assertValid('teachQuiz', cliTeachQuiz);
  assertValid('webInspect', cliWebInspect);
  assertValid('webFetch', cliWebFetch);
  assert(
    cliWebInspect.operationPlan?.confirmationRequired === true,
    'CLI web inspect preview should require confirmation.'
  );
  assert(
    cliWebFetch.operationPlan?.confirmationRequired === true,
    'CLI web fetch preview should require confirmation.'
  );

  runCliErrorJson(['teach', 'quiz', 'TypeScript', '--count', '25'], 'OPTION_VALUE_INVALID');

  runCliErrorJson(['web', 'inspect', 'not-a-url'], 'WEB_URL_INVALID');
}

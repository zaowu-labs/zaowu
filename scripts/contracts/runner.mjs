import { withFixtureHome } from '../fixture-environment.mjs';
import { strictEqual } from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { checkDocumentComparison } from './doc-comparison.mjs';
import { checkWeightedAnalysis } from './weighted.mjs';
import { checkLineEvidence } from './review-locations.mjs';
import { readLines, checkStrictReview } from './semantics.mjs';

const project = fileURLToPath(new URL('../../', import.meta.url));
const cliEntry = path.join(project, 'packages/cli/dist/index.js');
export const importBuiltPackage = (name) =>
  import(new URL(`../../packages/${name}/dist/index.js`, import.meta.url).href);

/** Runs serially. In-process package calls also consult os.homedir and provider defaults. */
export async function withWorkspace(verify) {
  const scratch = await mkdtemp(path.join(tmpdir(), 'zw-contracts-'));
  const home = path.join(scratch, 'home');
  const root = path.join(scratch, 'project');
  try {
    await mkdir(home);
    await mkdir(root);
    for (const source of ['examples', 'README.md']) {
      await cp(path.join(project, source), path.join(root, source), { recursive: true });
    }
    await withFixtureHome(home, () =>
      verify(root, (prefix) => mkdtemp(path.join(scratch, prefix + '-')))
    );
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 3 });
  }
}

/** @typedef {{ cwd?: string, input?: string, env?: NodeJS.ProcessEnv, exit?: number }} Options */
/** @typedef {ReturnType<typeof createRunner>} Contracts */
/** @param {string} root
 * @param {(prefix:string)=>Promise<string>} fixture
 * @param {Awaited<ReturnType<typeof import('./schemas.mjs').loadContracts>>} contracts */
export function createRunner(root, fixture, contracts) {
  const { assertValid } = contracts;
  /** @param {string[]} args @param {Options} [options] */
  function run(args, options = {}, error = false) {
    const result = spawnSync(process.execPath, [cliEntry, ...args], {
      cwd: options.cwd ?? root,
      env: { ...process.env, ...options.env },
      encoding: 'utf8',
      input: options.input,
      stdio: [options.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      timeout: 90000,
    });
    const label = 'zw ' + args.join(' ');
    if (result.error) throw new Error(label + ' failed: ' + result.error.message);
    strictEqual(
      result.status,
      error ? 1 : (options.exit ?? 0),
      label + ' returned an unexpected exit code. ' + result.stderr
    );
    strictEqual(
      error ? result.stdout : result.stderr,
      '',
      label + ' wrote to the wrong output channel.'
    );
    return error ? result.stderr : result.stdout;
  }
  function runGit(cwd, args) {
    const result = spawnSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 30000,
    });
    if (result.error) throw result.error;
    strictEqual(result.status, 0, 'git ' + args.join(' ') + ' failed. ' + result.stderr);
    return result.stdout.trim();
  }
  function parse(args, raw) {
    try {
      return JSON.parse(raw);
    } catch (cause) {
      throw new Error('zw ' + args.join(' ') + ' returned invalid JSON.', { cause });
    }
  }
  /** @param {string[]} args @param {Options} [options] */
  function runCliJson(args, options = {}) {
    const report = parse(args, run([...args, '--json'], options));
    // Action help shares its command prefix but is validated as a help
    // document by the root suite, before any target is opened.
    const flags = args.includes('--') ? args.slice(0, args.indexOf('--')) : args;
    if (flags.includes('--help') || flags.includes('-h')) return report;
    if (
      args[0] === 'data' &&
      args[1] === 'analyze' &&
      flags.some((flag) => flag === '--weight' || flag.startsWith('--weight='))
    )
      checkWeightedAnalysis(report);
    if (args[0] === 'dev' && ['review', 'commit'].includes(args[1])) checkLineEvidence(report);
    if (args[0] === 'dev' && args[1] === 'review') {
      strictEqual(
        !!report.impact?.publicApi,
        flags.includes('--public-api'),
        'Public API scope mismatch.'
      );
    }
    if (args[0] === 'dev' && args[1] === 'review' && flags.includes('--strict'))
      checkStrictReview(report, options.exit ?? 0);
    if (args[0] === 'doc' && args[1] === 'compare')
      checkDocumentComparison(
        report,
        report.changes,
        report,
        flags.includes('--strict'),
        options.exit ?? 0
      );
    return report;
  }
  /** @param {string[]} args @param {string} expectedCode @param {Options} [options] */
  function runCliErrorJson(args, expectedCode, options = {}) {
    const parsed = parse(
      args,
      run(args.includes('--jsonl') ? args : [...args, '--json'], options, true)
    );
    assertValid('error', parsed);
    strictEqual(
      parsed.error.code,
      expectedCode,
      'zw ' + args.join(' ') + ' returned the wrong error.'
    );
    return parsed;
  }
  /** @param {string} name @param {string[]} args @param {Options} [options] */
  function runLines(name, args, options = {}) {
    const raw = run([...args, '--jsonl'], options);
    return readLines(raw, {
      strict: args.includes('--strict'),
      exit: options.exit ?? 0,
      validate: (row) => assertValid(name, row),
    });
  }
  return { root, fixture, ...contracts, runGit, runCliJson, runCliErrorJson, runLines };
}

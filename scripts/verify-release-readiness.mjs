/* global console */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageRoot = path.join(root, 'packages');

const readText = async (message, ...parts) => {
  try {
    return await readFile(path.join(root, ...parts), 'utf8');
  } catch {
    throw new Error(message);
  }
};

const readJson = async (...parts) =>
  JSON.parse(await readText(`Could not read ${parts.join('/')}.`, ...parts));

const assert = (condition, message) => {
  if (!condition) {
    throw new Error(message);
  }
};

const rootPackage = await readJson('package.json');

assert(rootPackage.private === true, 'Root package must stay private.');
assert(rootPackage.packageManager === 'pnpm@10.34.9', 'Root packageManager must pin pnpm.');
assert(rootPackage.engines?.node === '>=20.19.0', 'Root package must require Node.js >=20.19.0.');
assert(
  rootPackage.engines?.pnpm === '>=10.34.9 <11',
  'Root package must require pnpm >=10.34.9 <11.'
);
assert(
  rootPackage.repository?.url === 'https://github.com/zaowu-labs/zaowu.git',
  'Root repository URL must point to zaowu-labs/zaowu.'
);
assert(
  rootPackage.homepage === 'https://github.com/zaowu-labs/zaowu',
  'Root homepage must point to the org repo.'
);
assert(rootPackage.license === 'Apache-2.0', 'Root license must be Apache-2.0.');

// Copyable install commands should stay in sync with the release being packed.
for (const guide of ['README.md', 'packages/cli/README.md', 'docs/GETTING_STARTED.md']) {
  const text = await readText(`Missing ${guide}.`, guide);
  const versions = [...text.matchAll(/@zaowu-labs\/cli@([0-9A-Za-z.-]+)/g)];
  assert(
    versions.length && versions.every((match) => match[1] === rootPackage.version),
    `${guide} must use @zaowu-labs/cli@${rootPackage.version} in its installation instructions.`
  );
  for (const command of ['npm install -g', 'npx']) {
    assert(
      text.includes(
        `${command} --allow-remote=all ${command === 'npx' ? '--package ' : ''}@zaowu-labs/cli@${rootPackage.version}`
      ),
      `${guide} must document the npm 12 ${command} command.`
    );
  }
}

const releasePolicy = await readText(
  'Release policy must be documented before release work.',
  'docs',
  'RELEASE_POLICY.md'
);
for (const section of [
  '## Versioning',
  '## Changelog',
  '## Branches And Tags',
  '## npm Publish Rules',
  '## Provenance',
  '## Publish Permissions',
  '## Release Workflow Requirements',
  '## Rollback',
  '## Preflight',
]) {
  assert(releasePolicy.includes(section), `Release policy must include ${section}.`);
}
for (const requiredText of [
  'https://docs.npmjs.com/trusted-publishers/',
  'https://docs.github.com/en/actions/concepts/security/openid-connect',
  'corepack pnpm install --frozen-lockfile',
  'corepack pnpm verify',
  'The publishing workflow must preserve all of these rules',
  'Re-run the full release gate before publishing a corrective version',
]) {
  assert(
    releasePolicy.includes(requiredText),
    `Release policy must include release safety text: ${requiredText}.`
  );
}

const changelog = await readText('CHANGELOG.md must exist before release work.', 'CHANGELOG.md');
assert(changelog.includes('## Unreleased'), 'CHANGELOG.md must include an Unreleased section.');

const releaseWorkflow = await readText(
  'A protected release workflow must exist.',
  '.github',
  'workflows',
  'release.yml'
);
for (const requiredText of [
  'workflow_dispatch:',
  'environment: npm-production',
  'id-token: write',
  'node-version: 24.x',
  'package-manager-cache: false',
  'fetch-depth: 0',
  'corepack pnpm verify:release-candidate',
  'corepack pnpm verify',
  'npm publish "$RUNNER_TEMP/zaowu-npm/',
  '--access public --provenance',
  'node scripts/verify-publish-artifacts.mjs',
]) {
  assert(
    releaseWorkflow.includes(requiredText),
    `Release workflow must include protected publishing text: ${requiredText}.`
  );
}

const publishJob = releaseWorkflow.split('\n  publish:')[1] ?? '';
assert(
  publishJob.includes('corepack pnpm build'),
  'Publish job must build its own clean checkout.'
);

const securityPolicy = await readText('SECURITY.md must exist.', 'SECURITY.md');
assert(
  securityPolicy.includes('/security/advisories/new'),
  'SECURITY.md must link to private vulnerability reporting.'
);
const supportPolicy = await readText('SUPPORT.md must exist.', 'SUPPORT.md');
assert(supportPolicy.includes('zw doctor --json'), 'SUPPORT.md must request diagnostic output.');
for (const template of ['bug_report.yml', 'feature_request.yml', 'config.yml']) {
  await readText(`Issue template ${template} must exist.`, '.github', 'ISSUE_TEMPLATE', template);
}
const privacyPolicy = await readText('Privacy policy must exist.', 'docs', 'PRIVACY.md');
assert(
  privacyPolicy.includes('does not collect product analytics or telemetry by default'),
  'Privacy policy must disclose the telemetry default.'
);
const commercialization = await readText(
  'Commercialization boundary must exist.',
  'docs',
  'COMMERCIALIZATION.md'
);
assert(
  commercialization.includes('No cloud dependency for basic local CLI use.'),
  'Commercialization boundary must preserve local CLI use.'
);

const releaseChecklist = await readText(
  'Release checklist must be documented before release work.',
  'docs',
  'RELEASE_CHECKLIST.md'
);
for (const section of [
  '## Candidate Preparation',
  '## Local Preflight',
  '## Pull Request And CI',
  '## Tag And Publish',
  '## Post-Publish Verification',
  '## Rollback',
]) {
  assert(releaseChecklist.includes(section), `Release checklist must include ${section}.`);
}
for (const requiredText of [
  'https://github.com/zaowu-labs/zaowu.git',
  'corepack pnpm install --frozen-lockfile',
  'corepack pnpm verify',
  'npm Trusted Publishing',
  'Inspect npm provenance',
  'Never reuse a failed version number',
]) {
  assert(
    releaseChecklist.includes(requiredText),
    `Release checklist must include release procedure text: ${requiredText}.`
  );
}

const packageDirs = (await readdir(packageRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

assert(packageDirs.includes('cli'), 'Workspace packages must include cli.');

for (const dir of packageDirs) {
  const pkg = await readJson('packages', dir, 'package.json');
  const expectedName = `@zaowu-labs/${dir}`;

  assert(pkg.name === expectedName, `${dir} package name must be ${expectedName}.`);
  assert(pkg.version === rootPackage.version, `${pkg.name} version must match the root version.`);
  assert(pkg.type === 'module', `${pkg.name} must publish ESM.`);
  assert(pkg.license === rootPackage.license, `${pkg.name} license must match the root license.`);
  assert(pkg.files?.includes('dist'), `${pkg.name} package files must include dist.`);
  assert(pkg.files?.includes('README.md'), `${pkg.name} package files must include README.md.`);
  assert(pkg.main === './dist/index.js', `${pkg.name} main must point to dist/index.js.`);
  assert(pkg.types === './dist/index.d.ts', `${pkg.name} types must point to dist/index.d.ts.`);
  assert(
    pkg.exports?.['.']?.import === './dist/index.js',
    `${pkg.name} exports must expose dist/index.js.`
  );
  assert(
    pkg.exports?.['.']?.types === './dist/index.d.ts',
    `${pkg.name} exports must expose dist/index.d.ts types.`
  );
  assert(pkg.scripts?.build === 'tsc -b --pretty false', `${pkg.name} must define a build script.`);
  assert(
    pkg.scripts?.typecheck === 'tsc -b --pretty false',
    `${pkg.name} must define a typecheck script.`
  );
  assert(pkg.keywords?.includes('zaowu'), `${pkg.name} keywords must include zaowu.`);

  const packageReadme = await readText(
    `${pkg.name} must include a package-level README.md.`,
    'packages',
    dir,
    'README.md'
  );
  assert(
    packageReadme.startsWith(`# ${pkg.name}\n`),
    `${pkg.name} README.md must start with the package name.`
  );
  assert(
    packageReadme.includes('Safety:') || packageReadme.includes('Boundary:'),
    `${pkg.name} README.md must document a safety or boundary section.`
  );

  for (const [dependency, version] of Object.entries(pkg.dependencies ?? {})) {
    if (dependency.startsWith('@zaowu-labs/')) {
      assert(
        version === 'workspace:*',
        `${pkg.name} must reference ${dependency} through workspace:*.`
      );
    }
  }

  if (dir === 'cli') {
    assert(pkg.bin?.zw === 'dist/index.js', '@zaowu-labs/cli must expose the zw binary.');
  } else {
    assert(!pkg.bin, `${pkg.name} must not expose an accidental binary.`);
  }
}

console.log('ZaoWu release readiness: ok');

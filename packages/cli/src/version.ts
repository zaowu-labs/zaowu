import { ZaoWuError } from '@zaowu-labs/core';
import { createResult } from './output.js';
import type { ParsedArgs } from './args.js';
import { readFileSync } from 'node:fs';

export const getCliVersion = (): string => {
  try {
    const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    if (
      manifest?.name === '@zaowu-labs/cli' &&
      typeof manifest.version === 'string' &&
      /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(manifest.version)
    )
      return manifest.version;
  } catch {
    // Give incomplete installs and malformed manifests the same recovery path.
  }
  throw new ZaoWuError({
    code: 'INTERNAL_ERROR',
    message: 'Could not identify the installed ZaoWu CLI version.',
    why: 'The CLI package manifest is unreadable or has invalid package metadata.',
    fix: 'Reinstall @zaowu-labs/cli and run `zw --version` again.',
  });
};

// Only a well-formed standalone version query can bypass normal routing.
// Mixed commands and flag validation stay in the regular router.
export const isStandaloneVersion = (parsed: ParsedArgs): boolean =>
  parsed.positionals.length === 0 &&
  parsed.flags.has('--version') &&
  parsed.assignedBooleans.length === 0 &&
  !(parsed.flags.has('--human') && parsed.flags.has('--json')) &&
  [...parsed.options].every((option) => ['--version', '--human', '--json'].includes(option));

export const versionResult = (json: boolean) => {
  const version = getCliVersion();
  return createResult(
    0,
    json ? JSON.stringify({ schemaVersion: 1, status: 'ok', version }) : version
  );
};

import './isolate-fixture-git.mjs';
import { afterAll } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { enterFixtureHome } from './fixture-environment.mjs';

// Each Vitest file runs in a fork. Its global config and provider defaults
// must be isolated before any domain package is imported.
const home = mkdtempSync(path.join(tmpdir(), 'zw-test-home-'));
const restore = enterFixtureHome(home);
afterAll(() => {
  restore();
  rmSync(home, { recursive: true, force: true, maxRetries: 3 });
});

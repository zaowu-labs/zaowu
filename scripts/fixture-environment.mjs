import path from 'node:path';
import process from 'node:process';

// Fixture processes should never select credentials, a provider endpoint or
// presentation defaults from the developer's environment.
function settings(home) {
  const overrides = {
    HOME: home,
    USERPROFILE: home,
    APPDATA: home,
    XDG_CONFIG_HOME: path.join(home, '.config'),
  };
  const keys = Object.keys(process.env).filter(
    (key) =>
      /^(?:OPENAI|ANTHROPIC|OLLAMA|ZAOWU)_/i.test(key) ||
      Object.hasOwn(overrides, key.toUpperCase())
  );
  return { keys, overrides };
}

export function fixtureEnvironment(home) {
  const { keys, overrides } = settings(home);
  const env = { ...process.env };
  for (const key of keys) delete env[key];
  return Object.assign(env, overrides);
}

// Used only around serial package checks. Modify the actual environment
// so native os.homedir() calls see the same home as child processes.
export function enterFixtureHome(home) {
  const { keys, overrides } = settings(home);
  const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  Object.assign(process.env, overrides);
  return () => {
    for (const key of settings(home).keys) delete process.env[key];
    Object.assign(process.env, original);
  };
}

export async function withFixtureHome(home, run) {
  const restore = enterFixtureHome(home);
  try {
    return await run();
  } finally {
    restore();
  }
}

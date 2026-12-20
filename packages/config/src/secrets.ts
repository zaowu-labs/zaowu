import { ZaoWuError } from '@zaowu-labs/core';

export const SECRET_KEY_PATTERN = /(?:secret|token|password|api[_-]?key|private[_-]?key|recovery)/i;
const SECRET_VALUE_PATTERN = /(?:sk-[a-zA-Z0-9]{12,}|ghp_[a-zA-Z0-9]{12,})/i;

export const assertNoSecretValues = (value: string): void => {
  if (SECRET_VALUE_PATTERN.test(value)) {
    throw new ZaoWuError({
      code: 'CONFIG_SECRET_KEY_NOT_ALLOWED',
      message: 'Config value looks like a secret.',
      why: 'You attempted to write a sensitive API token or key directly to configuration. This poses a severe security risk.',
      fix: 'Set this key as an environment variable in your terminal instead (e.g. export OPENAI_API_KEY="your-token").',
    });
  }
};

export const assertNoSecretKeys = (
  value: unknown,
  pathParts: readonly string[] = [],
  visited = new WeakSet<object>()
): void => {
  if (!value || typeof value !== 'object' || visited.has(value)) {
    return;
  }

  visited.add(value);

  for (const [key, child] of Object.entries(value)) {
    if (SECRET_KEY_PATTERN.test(key)) {
      throw new ZaoWuError({
        code: 'CONFIG_SECRET_KEY_NOT_ALLOWED',
        message: 'Config contains a secret-like key.',
        why: `The key \`${[...pathParts, key].join('.')}\` looks like a secret and should not be stored in ZaoWu config.`,
        fix: 'Move secrets to environment variables or a future explicit secret provider.',
      });
    }

    assertNoSecretKeys(child, [...pathParts, key], visited);
  }
};

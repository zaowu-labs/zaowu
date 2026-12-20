import { ZaoWuError } from '@zaowu-labs/core';

export const assertOptionValue = (
  option: string,
  value: string | undefined,
  isValid: (value: string) => boolean,
  expected: string
): void => {
  if (value === undefined || isValid(value)) {
    return;
  }

  throw new ZaoWuError({
    code: 'OPTION_VALUE_INVALID',
    message: 'Option value is invalid.',
    why: `The option ${option} received \`${value}\`, but expected ${expected}.`,
    fix: `Use ${option} with ${expected}, or remove the option.`,
  });
};

export const isPositiveIntegerText = (value: string): boolean =>
  /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));

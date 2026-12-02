import type { ParsedArgs } from './args.js';
import { VALUE_OPTIONS } from './option-registry.js';

const quoteCliValue = (value: string): string => {
  const controls = /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u;
  if (controls.test(value)) {
    if (process.platform === 'win32') {
      // PowerShell expressions avoid embedding terminal-active characters.
      const pieces: string[] = [];
      let plain = '';
      for (const character of value) {
        if (controls.test(character)) {
          pieces.push(`'${plain.replaceAll("'", "''")}'`, `[char]${character.codePointAt(0)}`);
          plain = '';
        } else plain += character;
      }
      pieces.push(`'${plain.replaceAll("'", "''")}'`);
      return `(${pieces.join(' + ')})`;
    }
    // POSIX sh has no ANSI-C quotes. Encode active controls with printf while
    // keeping literal quoted newlines, including trailing ones, intact.
    let quoted = "'";
    for (const character of value) {
      if (controls.test(character) && character !== '\n' && character !== '\t') {
        const bytes = [...Buffer.from(character)]
          .map((byte) => `\\${byte.toString(8).padStart(3, '0')}`)
          .join('');
        quoted += `'"$(command printf '${bytes}')"'`;
      } else quoted += character === "'" ? "'\\''" : character;
    }
    return `${quoted}'`;
  }
  return value.length > 0 &&
    (process.platform === 'win32' ? /^[A-Za-z0-9._@:/\\=-]+$/ : /^[A-Za-z0-9._@:/=-]+$/).test(value)
    ? value
    : `'${value.replaceAll("'", process.platform === 'win32' ? "''" : "'\\''")}'`;
};

export const formatCommandLine = (parts: readonly string[]): string => {
  const tokens: string[] = [];
  let literal = false;
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    if (part === '--') literal = true;
    const value = parts[index + 1];
    if (
      !literal &&
      (VALUE_OPTIONS as readonly string[]).includes(part) &&
      value !== undefined &&
      (value.startsWith('--') || value === '-h' || value === '-V')
    ) {
      tokens.push(quoteCliValue(`${part}=${value}`));
      index += 1;
    } else {
      tokens.push(quoteCliValue(part));
    }
  }
  return tokens.join(' ');
};

export const formatConfirmation = (parsed: ParsedArgs, parts: readonly string[]): string => {
  if (!parsed.flags.has('--human')) return formatCommandLine(parts);
  const prefix = parts[1] === 'init' ? 2 : 3;
  return formatCommandLine([...parts.slice(0, prefix), '--human', ...parts.slice(prefix)]);
};

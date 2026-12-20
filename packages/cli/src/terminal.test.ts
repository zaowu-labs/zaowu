import { describe, expect, it } from 'vitest';
import { displayText, quoteText, escapeJSONControls, escapeTerminalText } from './terminal';

describe('terminal display text', () => {
  it('uses JSON unicode escapes without changing parsed values', () => {
    const value = { text: 'Keep \u009d and \u202e' };
    const rendered = escapeJSONControls(JSON.stringify(value));
    expect(rendered).not.toContain('\u009d');
    expect(rendered).toContain('\\u009d');
    expect(JSON.parse(rendered)).toEqual(value);
  });
  it('preserves readable Unicode, tabs, and line breaks', () => {
    expect(escapeTerminalText('造物 🛠️\nName\tValue')).toBe('造物 🛠️\nName\tValue');
  });
  it('exposes directional overrides rather than disguising a target name', () => {
    expect(escapeTerminalText('report\u202Etxt.exe\u2069')).toBe('report\\u202etxt.exe\\u2069');
  });
});

it('distinguishes literal escapes from invisible separators and keeps ordinary text readable', () => {
  const escaped = ['\u00a0', '\u2007', '\u2009', '\u202f', '\u205f', '\u3000', '\u034f', '\u180e'];
  for (const char of escaped) {
    const mixed = '单位' + char + '07';
    const literal = '单位\\u' + char.charCodeAt(0).toString(16).padStart(4, '0') + '07';
    expect(displayText(mixed)).toBe('"' + literal + '"');
    expect(displayText(literal)).not.toBe(displayText(mixed));
    for (const text of [literal, mixed]) expect(JSON.parse(quoteText(text))).toBe(text);
  }
  expect(displayText('造物 🛠️')).toBe('造物 🛠️');
});

// Unicode control category covers C0/C1 without enumerating executable bytes.
const DISPLAY_CONTROLS = /[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu;

/** Display untrusted text without giving it control of a user's terminal. */
export const escapeTerminalText = (text: string): string =>
  text.replace(DISPLAY_CONTROLS, (character) => {
    if (character === '\n' || character === '\t') return character;
    const code = character.codePointAt(0)!;
    if (code === 13) return '\\r';
    return code <= 159
      ? `\\x${code.toString(16).padStart(2, '0')}`
      : `\\u${code.toString(16).padStart(4, '0')}`;
  });

/** Unicode escapes keep parsed JSON values intact while making display inert. */
export const escapeJSONControls = (json: string): string =>
  json.replace(DISPLAY_CONTROLS, (character) => {
    const code = character.codePointAt(0)!;
    // JSON.stringify already escapes C0 inside strings. Preserve formatting
    // whitespace outside strings, including pretty-printed JSON newlines.
    return code < 127 ? character : `\\u${code.toString(16).padStart(4, '0')}`;
  });

// Quote one original value, before building the report. Non-ASCII spaces
// can render exactly like ASCII space. A literal backslash must remain
// distinguishable from a Unicode escape. JSON output keeps source values.
const invisible =
  /[\u034f\u007f-\u00a0\u00ad\u061c\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\ufeff]/g;
/** Apply only to serialized JSON literals or their displayed prefixes. */
export const displayJsonLiteral = (text: string) =>
  text.replace(invisible, (ch) => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));

export const quoteText = (value: string) => displayJsonLiteral(JSON.stringify(value));

export const displayText = (value: string): string =>
  !value || value.trim() !== value || /["\\\p{Cc}]/u.test(value) || value.search(invisible) >= 0
    ? quoteText(value)
    : value;

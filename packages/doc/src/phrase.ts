export const normalizePhrase = (text: string) =>
  text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();

// Inspect one complete Unicode neighbor. A trailing surrogate alone can
// make a supplementary letter look like punctuation.
const word = /^[\p{L}\p{M}\p{N}\p{Pc}\u200c\u200d]/u;
function wordAt(text: string, index: number) {
  const unit = text.charCodeAt(index);
  if (unit >= 0xdc00 && unit <= 0xdfff && index > 0) index--;
  return word.test(text.slice(index, index + 2));
}

export type Clip = { left: boolean; right: boolean };
export type Phrase = ReturnType<typeof phrase>;

// If a literal is embedded in a longer word, the next candidate can
// overlap it. Reuse matched prefixes (KMP) to keep repeated text linear.
function prefixes(needle: string) {
  const lengths = new Uint32Array(needle.length);
  for (let i = 1, k = 0; i < needle.length; i++) {
    while (k && needle[k] !== needle[i]) k = lengths[k - 1];
    if (needle[k] === needle[i]) k++;
    lengths[i] = k;
  }
  return lengths;
}

export function phrase(needle: string, wholeWord = false) {
  let fallback: Uint32Array | undefined;
  function find(text: string, start = 0, clip?: Clip) {
    const first = text.indexOf(needle, start);
    if (!wholeWord || first < 0 || !needle) return first;
    function boundary(hit: number) {
      const end = hit + needle.length;
      return (
        !(hit === 0 ? clip?.left : wordAt(text, hit - 1)) &&
        !(end === text.length ? clip?.right : wordAt(text, end))
      );
    }
    if (boundary(first)) return first;
    const lengths = (fallback ??= prefixes(needle));
    for (let i = first + needle.length, k = lengths[needle.length - 1]; i < text.length; i++) {
      while (k && needle[k] !== text[i]) k = lengths[k - 1];
      if (needle[k] === text[i]) k++;
      if (k === needle.length) {
        const hit = i + 1 - k;
        if (boundary(hit)) return hit;
        k = lengths[k - 1];
      }
    }
    return -1;
  }
  return { needle, find };
}

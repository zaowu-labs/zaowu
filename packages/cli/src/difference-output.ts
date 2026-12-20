import type { TextDifference, TextSpan } from '@zaowu-labs/core';
import { quoteText } from './terminal.js';

function snippet(part: TextSpan) {
  const omitted = part.count - Array.from(part.text).length;
  return quoteText(part.text) + (omitted > 0 ? '… (' + omitted + ' more)' : '');
}

export function describeDifference({ before, after }: TextDifference) {
  const where =
    before.start === after.start
      ? 'char ' + before.start
      : 'chars ' + before.start + ' → ' + after.start;
  return where + ' · ' + snippet(before) + ' → ' + snippet(after);
}

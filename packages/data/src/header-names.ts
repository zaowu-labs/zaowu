import { resolveTableHeaders, ZaoWuError } from '@zaowu-labs/core';
import type { TableReadContext } from './source.js';

// A repaired name is useful for one table, but cannot identify a column
// across two independent sources. Require unambiguous names on both sides.
export function normalizeHeaders(
  raw: readonly string[],
  comparison?: TableReadContext['comparison'],
  firstColumn = 1
) {
  const result = resolveTableHeaders(raw, firstColumn);
  if (!comparison) return result;
  const issue = result.headerAdjustments?.[0];
  const long = raw.findIndex((header) => header.trim().length > 256);
  if (issue || long !== -1) {
    const reason = !issue
      ? 'The header exceeds 256 characters'
      : issue.reason === 'blank'
        ? 'The header is empty'
        : `The header repeats column ${issue.keptColumn} after trimming`;
    throw new ZaoWuError({
      code: 'OPTION_VALUE_INVALID',
      message: `Cannot match column ${issue?.column ?? firstColumn + long} of the ${comparison.side}.`,
      why:
        reason +
        '. Comparison needs unique nonempty headers of at most 256 characters after trimming.',
      fix: 'Give each column a distinct, short name in the source and retry.',
    });
  }
  return result;
}

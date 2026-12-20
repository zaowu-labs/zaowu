import { prepareDocumentComparison } from '@zaowu-labs/doc';
import {
  getValue,
  hasFlag,
  requireSecondTarget,
  requireTarget,
  resolveFileTarget,
  type DomainActionHandler,
} from '../handler-utils.js';
import { jsonLines } from '../jsonl-output.js';
import { writeDocumentComparison } from '../doc-comparison-output.js';

export const handleDocCompare: DomainActionHandler = async (args, context) => {
  const baseline = resolveFileTarget(context, requireTarget(args, 'zw doc compare'));
  const revision = resolveFileTarget(
    context,
    requireSecondTarget(args, 'zw doc compare', 'revision path')
  );
  const radius = getValue(context.parsed, '--context');
  const prepared = await prepareDocumentComparison(baseline, revision, {
    context: radius === undefined ? undefined : Number(radius),
    ignoreSpaceChange: hasFlag(context.parsed, '--ignore-space-change'),
  });
  if (hasFlag(context.parsed, '--jsonl')) return jsonLines(context, 'doc compare', prepared);
  return writeDocumentComparison(context, prepared, hasFlag(context.parsed, '--strict'));
};

import { validateLimit } from './evidence.js';
import { alignLines } from './line-alignment.js';
import { comparisonSource, type DocumentSide } from './comparison-source.js';
import { comparisonHunks, type DocumentChange } from './comparison-hunks.js';

export interface DocumentComparisonOptions {
  context?: number;
  ignoreSpaceChange?: boolean;
}
interface Inputs {
  baseline: DocumentSide;
  revision: DocumentSide;
  context?: number;
  ignoreSpaceChange?: true;
}
interface Totals {
  identical: boolean;
  hunks: number;
  added: number;
  removed: number;
  unchanged: number;
}
export interface DocumentComparison extends Inputs, Totals {
  schemaVersion: 1;
  status: 'ok';
  changes: DocumentChange[];
}
export type DocumentComparisonRecord =
  | ({ type: 'start' } & Inputs)
  | DocumentChange
  | ({ type: 'summary' } & Totals);

export interface PreparedDocumentComparison {
  readonly inputs: Readonly<Inputs>;
  readonly summary: Readonly<Totals>;
  changes(): Generator<DocumentChange, void, unknown>;
  [Symbol.iterator](): Generator<DocumentComparisonRecord, void, unknown>;
}

// Both sides and alignment must succeed before the first byte reaches
// a streaming consumer. No replay reads either path a second time.
export async function prepareDocumentComparison(
  baseline: string,
  revision: string,
  { context, ignoreSpaceChange = false }: DocumentComparisonOptions = {}
): Promise<PreparedDocumentComparison> {
  if (context !== undefined) validateLimit('context', context, 5);
  const left = await comparisonSource(baseline, ignoreSpaceChange);
  const right = baseline === revision ? left : await comparisonSource(revision, ignoreSpaceChange);
  const inputs: Inputs = Object.freeze({
    baseline: left.info,
    revision: right.info,
    ...(context ? { context } : {}),
    ...(ignoreSpaceChange ? { ignoreSpaceChange: true as const } : {}),
  });
  const matches = alignLines(left.keys, right.keys);
  const { summary, changes } = comparisonHunks(
    matches,
    right.keys.length,
    context ?? 0,
    left.lookup,
    right.lookup,
    ignoreSpaceChange
  );
  return {
    inputs,
    summary,
    changes,
    *[Symbol.iterator](): Generator<DocumentComparisonRecord, void, unknown> {
      yield { type: 'start', ...inputs };
      yield* changes();
      yield { type: 'summary', ...summary };
    },
  };
}

export async function compareDocuments(
  baseline: string,
  revision: string,
  options?: DocumentComparisonOptions
): Promise<DocumentComparison> {
  const { inputs, summary, changes } = await prepareDocumentComparison(baseline, revision, options);
  return { schemaVersion: 1, status: 'ok', ...inputs, ...summary, changes: [...changes()] };
}

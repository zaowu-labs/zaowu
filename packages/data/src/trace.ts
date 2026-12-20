import { sourceLocation, type SourceLocation } from './source-location.js';
import type { AnalysisView } from './row-filter.js';
import type { DataAnalysisReport, WeightReason } from './contracts.js';
import { RECORD_LIMIT } from './statistics.js';

export type TraceReason =
  | WeightReason
  | 'duplicate'
  | 'outlier'
  | 'missing'
  | 'invalidNumber'
  | 'precision'
  | 'missingKey'
  | 'invalidKey';
export interface TraceItem {
  record: number;
  location: SourceLocation;
  reason: TraceReason;
  column?: string;
  comparison?: 'grouping' | 'trend' | 'correlation';
}
export interface RecordTrace {
  items: TraceItem[];
  omittedExamples: number;
}

type Sample = Omit<TraceItem, 'location'>;

// Capture the decision while parsing each column. A shared list of the first
// ten excluded records can hide every example of a later failure category.
export class TraceSamples {
  private readonly samples: (Sample & { column: string })[] = [];

  forColumn(column: string, comparison?: TraceItem['comparison']) {
    const counts = new Map<TraceReason, number>();
    return (record: number, reason: TraceReason) => {
      const count = counts.get(reason) ?? 0;
      if (count >= RECORD_LIMIT) return;
      counts.set(reason, count + 1);
      this.samples.push({ record, reason, column, ...(comparison ? { comparison } : {}) });
    };
  }

  build(
    table: AnalysisView,
    analysis: DataAnalysisReport,
    locations: SourceLocation[]
  ): RecordTrace {
    const examples: Sample[] = analysis.quality.duplicateRecords.map((record) => ({
      record,
      reason: 'duplicate',
    }));
    for (const d of analysis.distributions)
      for (const record of d.outlierRecords)
        examples.push({ record, reason: 'outlier', column: d.column });
    const numeric = new Set(analysis.distributions.map((d) => d.column));
    for (const sample of this.samples) {
      // Text-only columns have no numeric distribution. Still show missing
      // values and precision losses, without marking all text as invalid.
      if (sample.reason !== 'invalidNumber' || numeric.has(sample.column)) examples.push(sample);
    }
    examples.sort((a, b) => a.record - b.record);
    const items = examples.slice(0, 50).map((sample) => ({
      ...sample,
      location: sourceLocation(
        table.format,
        locations,
        sample.record,
        analysis.documentTable,
        sample.column !== undefined ? table.headers.indexOf(sample.column) + 1 : undefined
      ),
    }));
    return { items, omittedExamples: examples.length - items.length };
  }
}

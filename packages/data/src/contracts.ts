import type { MergeEvidence, HeaderAdjustment } from '@zaowu-labs/core';
import type { Distribution } from './statistics.js';

export type { HeaderAdjustment };

export interface CellEvidence {
  formulas: number;
  uncached: number;
  errors: number;
  examples: { address: string; kind: 'uncached' | 'error' | 'cached' }[];
}
type CellMode = 'stored' | 'display';

export interface TableSourceInfo {
  headerAdjustments?: HeaderAdjustment[];
  mergedHeader?: string;
  headerRows?: number;
  sheetName?: string;
  cellMode?: CellMode;
  cellEvidence?: CellEvidence;
}

export interface DataTable extends TableSourceInfo {
  headerGrid?: string[][];
  mergedCells?: MergeEvidence;
  filePath: string;
  format: 'csv' | 'tsv' | 'xlsx' | 'json' | 'jsonl';

  delimiter: ',' | '\t';
  headers: string[];
  rows: string[][];
  emptyLineCount: number;
  trimmedCellCount: number;
}

export interface DataInspectResult extends TableSourceInfo {
  headerGrid?: string[][];
  schemaVersion: 1;
  status: 'ok';
  filePath: string;

  rowCount: number;
  columnCount: number;
  columns: string[];
  missingByColumn: Record<string, number>;
}

export interface NumericColumnAnalysis {
  column: string;
  count: number;
  min: number;
  max: number;
  average: number;
  missingCount: number;
  nonNumericCount: number;
}

export interface DocumentTableSegment {
  number: number;
  page: number;
  firstRecord: number;
  rowCount: number;
  inferred?: true;
}
export interface DocumentTableSource {
  segments?: DocumentTableSegment[];
  inferred?: true;
  number: number;
  format: 'markdown' | 'html' | 'docx' | 'pdf';
  page?: number;
  line?: number;
  filledColumn?: string;
  headerRows?: number;
}
export type AnalysisGrid = Pick<DataTable, 'filePath' | 'headers' | 'rows' | 'mergedCells'> &
  TableSourceInfo & {
    format: DataTable['format'] | 'table';
  };

/** Includes earlier schema-v1 results saved before quality reporting. */
export interface DataAnalyzeResult extends Relationships, TableSourceInfo {
  mergedCells?: MergeEvidence;
  filter?: import('./row-filter.js').RowFilter;
  sequence?: {
    metric: string;
    observations: number;
    adjacentPairs: number;
    lag1: number | null;
    reason?: 'gaps' | 'constant' | 'insufficient';
  };
  documentTable?: DocumentTableSource;
  trace?: import('./trace.js').RecordTrace;
  inputFormat?: import('./pipe.js').PipeFormat;
  quality?: Quality;
  distributions?: Distribution[];
  schemaVersion: 1;
  status: 'ok';
  filePath: string;

  numericColumns: NumericColumnAnalysis[];
  precisionExcludedByColumn?: Record<string, number>;
}

/** Every current analysis runs the quality and distribution passes. */
export interface DataAnalysisReport extends DataAnalyzeResult {
  quality: Quality;
  distributions: Distribution[];
}

export interface DataCleanResult extends TableSourceInfo {
  schemaVersion: 1;
  status: 'ok' | 'preview';
  inputPath: string;

  outputPath?: string;
  content: string;
  wroteFile: boolean;
  removedEmptyRows: number;
  trimmedCells: number;
  missingByColumn: Record<string, number>;
}

export interface DataColumnSchema {
  column: string;
  index: number;
  type: 'number' | 'boolean' | 'date' | 'percent' | 'currency' | 'string' | 'empty' | 'mixed';
  nullable: boolean;
  examples: string[];
}

export interface DataSchemaResult extends TableSourceInfo {
  schemaVersion: 1;
  status: 'ok';
  filePath: string;

  columns: DataColumnSchema[];
}

export interface DataSampleResult extends TableSourceInfo {
  schemaVersion: 1;
  status: 'ok';
  filePath: string;

  rowCount: number;
  columns: string[];
  rows: Record<string, string>[];
}

export interface DataReadOptions {
  headerRows?: number;
  displayValues?: boolean;
  sheet?: string;
}

export interface DataSheetsResult {
  schemaVersion: 1;
  status: 'ok';
  filePath: string;
  sheets: string[];
}

export interface AnalysisOptions extends DataReadOptions {
  fillMerged?: string;
  where?: readonly import('./row-filter.js').RowCondition[];
  trace?: boolean;
  sequence?: boolean;
  metric?: string;
  weight?: string;
  groupBy?: string;
  trend?: string;
  correlate?: string;
}
export interface Endpoint {
  count: number;
  average: number;
  weightSum?: number | null;
  rowAverage?: number;
}
export interface SummaryPoint extends Endpoint {
  key: string;
}
export type WeightReason =
  | 'missingWeight'
  | 'invalidWeight'
  | 'precisionWeight'
  | 'zeroWeight'
  | 'negativeWeight';
export interface WeightedSummary extends Endpoint {
  metric: string;
  column: string;
  weightSum: number | null;
  rowAverage: number;
  excluded: number;
  excludedRecords: number[];
  exclusions: Record<WeightReason | 'missingMetric' | 'invalidMetric', number>;
}
export type Direction = 'up' | 'down' | 'flat';
export interface TrendChange {
  difference: number | null;
  relativePercent: number | null;
  percentUnavailable?: 'zeroBaseline' | 'negativeBaseline' | 'outOfRange';
  highestDay: string;
  lowestDay: string;
  elapsedDays: number;
  missingDays: number;
}
interface GroupChange {
  difference?: number | null;
  key: string;
  first: Endpoint | null;
  last: Endpoint | null;
  direction: Direction | 'insufficient';
}
export interface GroupTrend {
  column: string;
  firstDay: string;
  lastDay: string;
  groups: GroupChange[];
  missingLabels: { first: number; last: number };
  comparison: 'complete' | 'missingLabels' | 'changedGroups';
  mixChanged: boolean | null;
  fixedMixLastAverage: number | null;
  effects?: { withinGroups: number | null; mix: number | null };
  reversal: boolean | null;
}

export interface Selection {
  weight?: string;
  metric: string;
  column: string;
  excluded: number;
  exclusions: {
    missingMetric: number;
    invalidMetric: number;
    excludedWeight?: number;
    missingKey: number;
    invalidKey: number;
  };
  excludedRecords: number[];
}
export interface Relationships {
  weighted?: WeightedSummary;
  grouping?: Selection & { groups: SummaryPoint[] };
  trend?: Selection & {
    points: SummaryPoint[];
    direction: 'insufficient' | 'up' | 'down' | 'flat';
    rowDirection?: Direction | 'insufficient';
    change?: TrendChange;
    byGroup?: GroupTrend;
  };
  correlation?: Selection & {
    pairs: number;
    coefficient: number | null;
    rankCoefficient: number | null;
    reason?: 'insufficient' | 'constant';
  };
}
export interface Quality {
  recordCount: number;
  missingByColumn: Record<string, number>;
  duplicateCount: number;
  duplicateRecords: number[];
}

import { Readable } from 'node:stream';
import { expect, expectTypeOf, it } from 'vitest';
import {
  analyzeData,
  analyzeDocumentTable,
  analyzePipedData,
  type DataAnalysisReport,
  type DataAnalyzeResult,
} from './index.js';

it('preserves earlier v1 objects and guarantees statistics on fresh reports', async () => {
  const saved: DataAnalyzeResult = {
    schemaVersion: 1,
    status: 'ok',
    filePath: 'earlier.csv',
    numericColumns: [],
  };
  expect(saved).not.toHaveProperty('quality');
  expect(saved).not.toHaveProperty('distributions');
  expectTypeOf<DataAnalyzeResult>().not.toMatchTypeOf<DataAnalysisReport>();
  expectTypeOf<DataAnalysisReport>().toMatchTypeOf<DataAnalyzeResult>();
  expectTypeOf(analyzeData).returns.resolves.toEqualTypeOf<DataAnalysisReport>();
  expectTypeOf(analyzeDocumentTable).returns.toEqualTypeOf<DataAnalysisReport>();
  expectTypeOf(analyzePipedData).returns.resolves.toEqualTypeOf<DataAnalysisReport>();
  const report = await analyzePipedData(Readable.from(['day,value\nA,2\nB,5\n']));
  expect(report.quality.recordCount).toBe(2);
  expect(report.distributions[0].column).toBe('value');
});

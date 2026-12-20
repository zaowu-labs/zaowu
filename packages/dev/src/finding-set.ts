import type { DevReviewFinding } from './contracts.js';

// Local identity sets keep deduplication linear even for large staged patches.
export function findingWriter(findings: DevReviewFinding[]) {
  const key = (item: DevReviewFinding) =>
    JSON.stringify([item.title, item.filePath, item.hunkHeader, item.line]);
  const seen = new Set(findings.map(key));
  return (item: DevReviewFinding) => {
    const identity = key(item);
    if (seen.has(identity)) return;
    seen.add(identity);
    findings.push(item);
  };
}

// Keep the earliest examples and the last matching line, even in a large
// generated hunk. Callers visit added lines in source order.
export function matchingLines() {
  const examples: number[] = [];
  let total = 0;
  function record(line: number) {
    if (line === examples.at(-1)) return;
    total++;
    if (examples.length < 50) examples.push(line);
    else examples[49] = line;
  }
  function location() {
    if (!total) return;
    return {
      line: examples[0],
      ...(total > 1
        ? { lineEvidence: { total, lines: examples, omitted: total - examples.length } }
        : {}),
    };
  }
  return { record, location };
}

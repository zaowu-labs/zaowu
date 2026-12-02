// Use a grid for short cells with predictable terminal width. Other records
// keep every field in a vertical layout, independent of the terminal font.
const narrow = /^[\x20-\x7e]$/u;
const wide =
  /^[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}，。！？：；]$/u;

export const displayCell = (value: string): string =>
  !value || value.trim() !== value || /["\\\p{Cc}\u2028\u2029]/u.test(value)
    ? JSON.stringify(value)
    : value;

// Schema examples are previews. Full samples and JSON keep the source values.
export const displayExample = (value: string): string => {
  const limit = 60;
  if (value.length <= limit) return displayCell(value);
  const prefix = value.slice(0, limit).replace(/[\uD800-\uDBFF]$/u, '');
  return displayCell(prefix) + '… (full value in --json)';
};

const gridWidth = (text: string): number => {
  let width = 0;
  for (const char of text) {
    if (narrow.test(char)) width++;
    else if (wide.test(char)) width += 2;
    else return Infinity;
  }
  return width;
};

export const formatSample = (
  columns: readonly string[],
  rows: readonly Record<string, string>[],
  availableWidth = process.stdout.columns ?? 96
): string => {
  if (!rows.length) return 'No data rows to sample.';
  const labels = columns.map(displayCell);
  const records = rows.map((row) => columns.map((column) => displayCell(row[column])));
  const widths = labels.map(gridWidth);
  for (const record of records) {
    record.forEach((value, index) => {
      widths[index] = Math.max(widths[index], gridWidth(value));
    });
  }
  const width = widths.reduce((total, cell) => total + cell, 0) + 3 * (columns.length - 1);
  if (width > Math.min(availableWidth, 96) || columns.length === 0) {
    return records
      .map((record, index) =>
        [
          'Row ' + (index + 1),
          ...(columns.length
            ? record.map((value, col) => '  ' + labels[col] + ': ' + value)
            : ['  (no fields)']),
        ].join('\n')
      )
      .join('\n\n');
  }
  const line = (cells: string[]) =>
    cells
      .map((cell, index) =>
        index === cells.length - 1 ? cell : cell + ' '.repeat(widths[index] - gridWidth(cell))
      )
      .join(' | ');
  return [line(labels), widths.map((w) => '-'.repeat(w)).join('-+-'), ...records.map(line)].join(
    '\n'
  );
};

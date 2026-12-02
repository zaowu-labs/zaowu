export interface MarkdownScan {
  headings: Array<{ level: number; title: string; line: number }>;
  prose: string[];
  firstProseLine?: number;
  codeBlockCount: number;
}

/** Visit prose and heading text at zero-based source lines. A null visit marks
 * the underline of a Setext heading; metadata and literal code are skipped. */
export const scanMarkdown = (
  content: string,
  visitText?: (index: number, text: string | null) => void
): MarkdownScan => {
  const result: MarkdownScan = { headings: [], prose: [], codeBlockCount: 0 };
  const lines = content.split(/\r\n|[\r\n]/);
  const frontmatterEnd = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  let fence: { marker: string; length: number } | undefined;
  for (let index = 0; index < lines.length; index++) {
    if (frontmatterEnd > 0 && index <= frontmatterEnd) continue;
    const line = lines[index];
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (
        marker &&
        marker[1][0] === fence.marker &&
        marker[1].length >= fence.length &&
        !marker[2].trim()
      )
        fence = undefined;
      continue;
    }
    if (marker) {
      fence = { marker: marker[1][0], length: marker[1].length };
      result.codeBlockCount++;
      continue;
    }
    if (/^(?: {4}|\t)/.test(line)) continue;
    const heading = /^ {0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/.exec(line);
    if (heading) {
      const title = heading[2].trim();
      result.headings.push({ level: heading[1].length, title, line: index + 1 });
      visitText?.(index, title);
      continue;
    }
    if (!line.trim() || /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(line)) continue;

    const underline = /^ {0,3}(=+|-+)[ \t]*$/.exec(lines[index + 1] ?? '');
    if (underline && !/^ {0,3}(?:>|[-+*]\s|\d+[.)]\s)/.test(line)) {
      result.headings.push({
        level: underline[1][0] === '=' ? 1 : 2,
        title: line.trim(),
        line: index + 1,
      });
      visitText?.(index, line.trim());
      index++;
      visitText?.(index, null);
      continue;
    }
    result.firstProseLine ??= index + 1;
    result.prose.push(line.trim());
    visitText?.(index, line);
  }
  return result;
};

import { withPdfRuntime } from './pdf-runtime.js';

export const extractPdf = (buffer: Buffer) =>
  withPdfRuntime(
    () => import('pdf-parse'),
    async ({ PDFParse }) => {
      const parser = new PDFParse({ data: new Uint8Array(buffer) });
      try {
        const { pages: physical } = await parser.getText();
        // Own the separator and its line count together. Export retains the
        // historical layout while only source lines participate in search.
        const parts: string[] = [];
        let start = 1,
          hasText = false;
        const pages = physical.map(({ text, num }) => {
          const end = start + text.split(/\r\n|[\r\n]/).length - 1;
          const page = { start, end, num };
          if (text.trim()) hasText = true;
          parts.push(text, `\n\n-- ${num} of ${physical.length} --\n\n`);
          start = end + 4;
          return page;
        });
        return { content: hasText ? parts.join('') : '', pages };
      } finally {
        await parser.destroy();
      }
    }
  );

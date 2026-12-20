import type { TeachingSource } from './contracts.js';
import { ZaoWuError, readBoundedFile, decodeTextBytes, scanMarkdown } from '@zaowu-labs/core';
import path from 'node:path';
import { stat } from 'node:fs/promises';

const looksLikeFile = (input: string): boolean =>
  /^(?:\.{1,2}(?:[/\\]|$)|~[/\\]|[/\\]|[a-z]:[/\\])/i.test(input) ||
  (!/\s/.test(input) && /\.(?:md|markdown|txt|csv|json|ya?ml|html?|pdf|docx)$/i.test(input));

const readTopicOrFile = async (
  input: string,
  cwd = process.cwd()
): Promise<{ content: string; source: TeachingSource }> => {
  if (!input.trim()) {
    throw new ZaoWuError({
      code: 'TEACH_INPUT_REQUIRED',
      message: 'Teaching input is required.',
      why: '`zw teach` needs a topic, text, or readable file path.',
      fix: 'Run `zw teach plan "TypeScript basics"`.',
    });
  }

  const tooLarge = new ZaoWuError({
    code: 'TEACH_INPUT_TOO_LARGE',
    message: 'Teaching input is too large.',
    why: 'Teaching files are limited to one MiB and literal topics to one million characters.',
    fix: 'Choose a smaller text extract or a shorter topic.',
  });
  if (input.length > 1_000_000) throw tooLarge;
  const literal = { content: input, source: { kind: 'topic' } as const };
  if (/[\r\n]/.test(input)) return literal;
  const filePath = path.resolve(cwd, input);
  const pathError = (why: string) =>
    new ZaoWuError({
      code: 'TEACH_INPUT_READ_FAILED',
      message: 'Could not read teaching input.',
      why: filePath + ': ' + why,
      fix: 'Choose a readable text file, check the path and permissions, or supply a lesson topic.',
    });
  let info;
  try {
    info = await stat(filePath);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR' || code === 'ENAMETOOLONG' || code === 'EINVAL') {
      if (!looksLikeFile(input)) return literal;
      throw pathError('The specified teaching file could not be found or the path is invalid.');
    }
    throw pathError('The file could not be inspected.');
  }
  if (!info.isFile()) throw pathError('Expected a regular text file.');
  const bytes = await readBoundedFile(filePath, 1024 * 1024, {
    failed: {
      code: 'TEACH_INPUT_READ_FAILED',
      message: 'Could not read teaching input.',
      why: 'The selected file is not readable as a regular text file.',
      fix: 'Check the path and file permissions, or supply a literal topic.',
    },
    tooLarge,
  });
  const content = decodeTextBytes(bytes, {
    code: 'TEACH_INPUT_READ_FAILED',
    message: 'Could not decode teaching material.',
    why: 'The teaching file contains invalid text encoding or NUL characters.',
    fix: 'Export the material as UTF-8, or as UTF-16 with a byte-order mark.',
  });
  return { content, source: { kind: 'file', path: filePath } };
};

export const readTeachingMaterial = async (input: string, cwd?: string) => {
  const { content, source } = await readTopicOrFile(input, cwd);
  const scan = scanMarkdown(/[\r\n]/.test(content) ? content : content.trim());
  const heading = scan.headings[0];
  const fromHeading = heading && heading.line < (scan.firstProseLine ?? Infinity);
  const topic = fromHeading ? heading.title : scan.prose[0];
  if (!topic)
    throw new ZaoWuError({
      code: 'TEACH_INPUT_REQUIRED',
      message: 'Teaching material needs a topic.',
      why: 'No heading or prose was found outside metadata and code blocks.',
      fix: 'Add a title or an explanatory sentence to the material.',
    });
  return {
    topic,
    source,
    scan,
    sectionHeadings: fromHeading ? scan.headings.slice(1) : scan.headings,
  };
};

export const getSentences = (content: string): string[] =>
  content
    // Latin sentence enders only split when followed by whitespace or end of
    // text, so `Node.js`, `3.14`, and `v1.0` stay whole. CJK enders and
    // newlines split anywhere, since CJK text has no inter-word spaces.
    .split(/[.!?]+(?=\s|$)|[。！？]+|\r?\n/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

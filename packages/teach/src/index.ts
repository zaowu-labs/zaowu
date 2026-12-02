import { stat } from 'node:fs/promises';
import path from 'node:path';
import {
  createCapabilityLedger,
  decodeTextBytes,
  readBoundedFile,
  scanMarkdown,
  ZaoWuError,
  type DomainDefinition,
} from '@zaowu-labs/core';

type TeachingSource = { kind: 'topic' } | { kind: 'file'; path: string };

export interface TeachPlanResult {
  schemaVersion: 1;
  status: 'ok';
  topic: string;
  source: TeachingSource;
  outline: string[];
}

export interface TeachQuizResult {
  schemaVersion: 1;
  status: 'ok';
  topic: string;
  source: TeachingSource;
  requestedCount: number;
  questionCount: number;
  shortfallReason?: string;
  questions: string[];
  format?: string;
  content?: string;
}

const DEFAULT_QUIZ_COUNT = 3;
const MAX_QUIZ_COUNT = 20;

export const TEACH_DOMAIN: DomainDefinition = {
  name: 'teach',
  summary: 'Teaching workflows for lesson planning and practice materials',
  capabilities: createCapabilityLedger({
    readsFiles: true,
  }),
  commands: [
    {
      name: 'plan',
      summary: 'Create a teaching plan',
      status: 'available',
    },
    {
      name: 'quiz',
      summary: 'Create practice questions from provided material',
      status: 'available',
    },
  ],
};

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

const readTeachingMaterial = async (input: string, cwd?: string) => {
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

const getSentences = (content: string): string[] =>
  content
    // Latin sentence enders only split when followed by whitespace or end of
    // text, so `Node.js`, `3.14`, and `v1.0` stay whole. CJK enders and
    // newlines split anywhere, since CJK text has no inter-word spaces.
    .split(/[.!?]+(?=\s|$)|[。！？]+|\r?\n/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

export const createTeachingPlan = async (
  input: string,
  options: { cwd?: string } = {}
): Promise<TeachPlanResult> => {
  const { topic, source, sectionHeadings } = await readTeachingMaterial(input, options.cwd);

  // Build a richer outline when the content has discoverable section headings.
  const outline =
    sectionHeadings.length > 0
      ? [
          `Goal: understand ${topic}.`,
          'Warm-up: ask what the learner already knows.',
          ...sectionHeadings.map((h, i) => `Section ${i + 1}: ${h.title}`),
          'Practice: complete a short guided exercise.',
          'Check: summarize the key point and one common mistake.',
        ]
      : [
          `Goal: understand ${topic}.`,
          'Warm-up: ask what the learner already knows.',
          'Explain: introduce the core idea with one concrete example.',
          'Practice: complete a short guided exercise.',
          'Check: summarize the key point and one common mistake.',
        ];

  return {
    schemaVersion: 1,
    status: 'ok',
    topic,
    source,
    outline,
  };
};

export const createTeachingQuiz = async (
  input: string,
  options: { format?: string; count?: number; cwd?: string } = {}
): Promise<TeachQuizResult> => {
  const rawCount = options.count ?? DEFAULT_QUIZ_COUNT;

  if (!Number.isInteger(rawCount) || rawCount < 1 || rawCount > MAX_QUIZ_COUNT) {
    throw new ZaoWuError({
      code: 'TEACH_INPUT_REQUIRED',
      message: 'Quiz count is out of range.',
      why: `Question count must be a whole number between 1 and ${MAX_QUIZ_COUNT}, but got ${rawCount}.`,
      fix: 'Run `zw teach quiz --count 5 "your topic"` to request up to 5 questions.',
    });
  }

  const count = rawCount;
  const { topic, source, scan } = await readTeachingMaterial(input, options.cwd);
  const material = scan.prose.length ? scan.prose : scan.headings.map((heading) => heading.title);
  const sentences = [...new Set(getSentences(material.join('\n')))].slice(0, count);
  const questions =
    sentences.length > 0
      ? sentences.map(
          (sentence, index) => `Q${index + 1}: Explain this idea in your own words: ${sentence}.`
        )
      : [`Q1: What is the main idea of ${topic}?`];

  const format = options.format === 'canvas-csv' ? 'canvas-csv' : 'text';
  let resultCsv = '';
  if (format === 'canvas-csv') {
    const lines = [
      'Type,Question Text,Points',
      ...questions.map((q) => `E,"${q.replaceAll('"', '""')}",1`),
    ];
    resultCsv = lines.join('\n') + '\n';
  }

  return {
    schemaVersion: 1,
    status: 'ok',
    topic,
    source,
    requestedCount: count,
    questionCount: questions.length,
    ...(questions.length < count
      ? {
          shortfallReason:
            'The material provides too few distinct prompts. Add more sentences or section headings to a heading-only lesson.',
        }
      : {}),
    questions,
    format,
    content: format === 'canvas-csv' ? resultCsv : undefined,
  };
};

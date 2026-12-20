import type { TeachQuizResult } from './contracts.js';
import { ZaoWuError } from '@zaowu-labs/core';
import { readTeachingMaterial, getSentences } from './material.js';

const DEFAULT_QUIZ_COUNT = 3;
const MAX_QUIZ_COUNT = 20;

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

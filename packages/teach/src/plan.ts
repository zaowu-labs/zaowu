import type { TeachPlanResult } from './contracts.js';
import { readTeachingMaterial } from './material.js';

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

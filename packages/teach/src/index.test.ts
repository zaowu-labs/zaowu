import { TEACH_DOMAIN as metadata } from './domain.js';
import { describe, expect, it } from 'vitest';
import { createTeachingPlan, createTeachingQuiz, TEACH_DOMAIN } from './index';

describe('teach domain', () => {
  it('declares teaching workflow commands', () => {
    expect(TEACH_DOMAIN.name).toBe('teach');
    expect(TEACH_DOMAIN).toBe(metadata);
    expect(metadata.capabilities).toMatchObject({
      readsFiles: true,
      writesFiles: false,
      usesNetwork: false,
    });
    expect(TEACH_DOMAIN.commands.map((command) => command.name)).toEqual(['plan', 'quiz']);
  });

  it('creates a teaching plan from a topic', async () => {
    await expect(createTeachingPlan('TypeScript basics')).resolves.toMatchObject({
      status: 'ok',
      topic: 'TypeScript basics',
      outline: expect.arrayContaining(['Goal: understand TypeScript basics.']),
    });
  });

  it('creates a content-aware plan from markdown with multiple headings', async () => {
    const md = '# TypeScript\n\n## Variables\n\n## Functions\n\nSome text here.';
    const result = await createTeachingPlan(md);
    expect(result.status).toBe('ok');
    expect(result.topic).toBe('TypeScript');
    // Should include sections derived from the headings
    expect(result.outline).toContain('Section 1: Variables');
    expect(result.outline).toContain('Section 2: Functions');
  });

  it('keeps every heading as a section when the first line is plain text', async () => {
    const md = 'Intro paragraph about the course.\n\n# Variables\n\n# Functions';
    const result = await createTeachingPlan(md);

    expect(result.topic).toBe('Intro paragraph about the course.');
    // Neither heading may be dropped just because the topic came from plain text.
    expect(result.outline).toContain('Section 1: Variables');
    expect(result.outline).toContain('Section 2: Functions');
  });

  it('keeps decimals and dotted names whole when splitting sentences', async () => {
    const result = await createTeachingQuiz('Node.js uses V8. Pi is roughly 3.14. Use v1.0 now.');

    expect(result.questions).toEqual([
      'Q1: Explain this idea in your own words: Node.js uses V8.',
      'Q2: Explain this idea in your own words: Pi is roughly 3.14.',
      'Q3: Explain this idea in your own words: Use v1.0 now.',
    ]);
  });

  it('uses lesson headings and prose outside Markdown metadata and example code', async () => {
    const md = [
      '---',
      'author: ZaoWu',
      '---',
      '  # 课程 ###',
      '',
      '~~~sh',
      '# 示例',
      '~~~',
      '## 第一节',
      '先读教材。再做练习。',
    ].join('\n');
    const plan = await createTeachingPlan(md);
    expect(plan.topic).toBe('课程');
    expect(plan.outline.filter((line) => line.startsWith('Section'))).toEqual([
      'Section 1: 第一节',
    ]);
    expect((await createTeachingQuiz(md)).questions).toEqual([
      'Q1: Explain this idea in your own words: 先读教材.',
      'Q2: Explain this idea in your own words: 再做练习.',
    ]);
  });

  it('uses heading titles for outlines without prose and preserves literal hash prefixes', async () => {
    expect((await createTeachingQuiz('# Safety\n## Recovery')).questions).toEqual([
      'Q1: Explain this idea in your own words: Safety.',
      'Q2: Explain this idea in your own words: Recovery.',
    ]);
    expect((await createTeachingPlan('#include in C')).topic).toBe('#include in C');
  });

  it('creates quiz questions from material', async () => {
    await expect(
      createTeachingQuiz('Variables store values. Functions group behavior.')
    ).resolves.toMatchObject({
      status: 'ok',
      questionCount: 2,
      questions: [
        'Q1: Explain this idea in your own words: Variables store values.',
        'Q2: Explain this idea in your own words: Functions group behavior.',
      ],
    });
  });

  it('respects the --count option for quiz', async () => {
    const content = 'A. B. C. D. E. F.';
    const result = await createTeachingQuiz(content, { count: 2 });
    expect(result.questionCount).toBe(2);
    expect(result.questions).toHaveLength(2);
  });

  it('rejects invalid count values', async () => {
    await expect(createTeachingQuiz('some topic', { count: 0 })).rejects.toMatchObject({
      code: 'TEACH_INPUT_REQUIRED',
    });
    await expect(createTeachingQuiz('some topic', { count: 21 })).rejects.toMatchObject({
      code: 'TEACH_INPUT_REQUIRED',
    });
  });

  it('creates quiz in canvas-csv format', async () => {
    await expect(
      createTeachingQuiz('Variables store values. Functions group behavior.', {
        format: 'canvas-csv',
      })
    ).resolves.toMatchObject({
      status: 'ok',
      format: 'canvas-csv',
      content: [
        'Type,Question Text,Points',
        'E,"Q1: Explain this idea in your own words: Variables store values.",1',
        'E,"Q2: Explain this idea in your own words: Functions group behavior.",1',
        '',
      ].join('\n'),
    });
  });
});

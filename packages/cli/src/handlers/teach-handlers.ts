import { createTeachingPlan, createTeachingQuiz } from '@zaowu-labs/teach';
import {
  getValue,
  hasFlag,
  parsePositiveInteger,
  result,
  rawResult,
  type DomainActionHandler,
} from '../handler-utils.js';

export const handleTeachPlan: DomainActionHandler = async (args, context) => {
  const plan = await createTeachingPlan(args.join(' '), { cwd: context.cwd });
  const human = [
    'ZaoWu Teach Plan',
    '',
    'Source: ' + (plan.source.kind === 'file' ? plan.source.path : 'provided topic'),
    'Topic: ' + plan.topic,
    '',
    ...plan.outline.map((item) => `- ${item}`),
  ].join('\n');

  return result(context, plan, human);
};

export const handleTeachQuiz: DomainActionHandler = async (args, context) => {
  const format = getValue(context.parsed, '--format');
  const count = parsePositiveInteger(getValue(context.parsed, '--count'), 3);
  const quiz = await createTeachingQuiz(args.join(' '), { format, count, cwd: context.cwd });
  const shortfall = quiz.shortfallReason
    ? 'Generated ' +
      quiz.questionCount +
      ' of ' +
      quiz.requestedCount +
      ' requested questions. ' +
      quiz.shortfallReason
    : undefined;
  if (!context.json && !hasFlag(context.parsed, '--human') && quiz.format === 'canvas-csv') {
    return { ...rawResult(quiz.content ?? ''), stderr: shortfall ?? '' };
  }
  const human = [
    'ZaoWu Teach Quiz',
    '',
    'Source: ' + (quiz.source.kind === 'file' ? quiz.source.path : 'provided topic'),
    'Topic: ' + quiz.topic,
    'Questions: ' + quiz.questionCount,
    ...(shortfall ? [shortfall] : []),
    '',
    ...quiz.questions,
  ].join('\n');

  return result(context, quiz, human);
};

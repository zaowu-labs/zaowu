import type { ActionHelp } from '../domains.js';
import { COMMON_HELP } from '../option-registry.js';

export const teachHelp = {
  plan: `ZaoWu Teach Plan

Usage:
  zw teach plan <topic-or-file> [options]

Description:
  Create a local plan from a topic or text file. Use ./ to identify an explicit path.

Options:
${COMMON_HELP}`,
  quiz: `ZaoWu Teach Quiz

Usage:
  zw teach quiz <topic-or-file> [options]

Description:
  Create distinct questions from a topic or text file. Missing explicit paths fail.

Options:
  --format <value>   Output format (text or canvas-csv), defaults to text
  --count <number>   Maximum questions (1-20), defaults to 3. Shortfalls are reported
${COMMON_HELP}`,
} satisfies ActionHelp['teach'];

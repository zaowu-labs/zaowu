# @zaowu-labs/teach

Teaching workflow package for ZaoWu.

This package provides deterministic local teaching-plan and quiz generation for
the first CLI foundation.

Call `createTeachingQuiz("lesson.md")` from Node.js or run `zw teach quiz lesson.md`
with the [ZaoWu CLI](https://www.npmjs.com/package/@zaowu-labs/cli). A literal topic works too, for example
`zw teach plan "Git staging"`.

Plans and quizzes use Markdown headings and prose outside YAML frontmatter and
code blocks. A quiz draws questions from prose when available and uses heading
titles for a heading-only outline. Repeated prompts appear once. JSON reports `source`,
`requestedCount`, `questionCount` and, for a short quiz, `shortfallReason`.
Canvas CSV sends shortfall notices to stderr. Empty material needs a heading or a sentence.

Safety:

- It does not call external AI services.
- Future AI-backed teaching behavior should go through `@zaowu-labs/ai`.
- User-facing commands should keep output readable before adding complexity.
- File inputs resolve against the supplied working directory and are limited
  to one MiB. Unreadable/oversized files fail with recovery guidance.
  Explicit paths and missing filenames such as `lesson.md` report `TEACH_INPUT_READ_FAILED`.
  Use `./` for ambiguous paths or filenames with spaces. Literal topics such as
  `Node.js` and `CI/CD` are supported up to one million characters.
- Teaching files accept UTF-8 and BOM-marked UTF-16 in either byte order.
  The decoder strips the encoding mark and reports invalid bytes or NUL
  characters before generating a plan or quiz.

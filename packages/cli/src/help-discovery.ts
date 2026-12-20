import { COMMAND_CATALOG } from './command-catalog.js';
import { formatCommandLine } from './command-line.js';
import { DOMAIN_DEFINITIONS } from './domains.js';
import { COMMAND_OPTIONS } from './option-registry.js';

const rootSummaries: Record<string, string> = {
  init: 'Preview or create a project configuration',
  doctor: 'Check installation and environment health',
};

const exampleLine = (key: string, args: readonly string[]) =>
  formatCommandLine(['zw', ...key.split(':'), ...args]);

export const commandExamples = (key: string) => {
  const entry = COMMAND_CATALOG[key];
  return [entry.exampleArgs, ...entry.tasks.map((task) => task.args)].map((args) =>
    exampleLine(key, args)
  );
};

export const commandGuide = (key: string, query = '') => {
  const entry = COMMAND_CATALOG[key];
  const args = key.split(':');
  return {
    command: 'zw ' + args.join(' '),
    example: exampleLine(
      key,
      entry.tasks.find((task) => task.query.test(query))?.args ?? entry.exampleArgs
    ),
    helpCommand: 'zw help ' + args.join(' '),
    options: COMMAND_OPTIONS[key],
    summaryZh: entry.summaryZh,
  };
};

const candidates = [
  ...Object.entries(rootSummaries).map(([key, summary]) => ({ key, summary, domain: '' })),
  ...DOMAIN_DEFINITIONS.flatMap((domain) =>
    domain.commands
      .filter((action) => action.status === 'available')
      .map((action) => ({
        key: domain.name + ':' + action.name,
        summary: action.summary,
        domain: domain.name,
      }))
  ),
];

const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase();
const chinese = /\p{Script=Han}/u;
const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });

const searchTerms = (query: string): string[] =>
  query
    .replace(/^zw\s+/, '')
    .split(/\s+/u)
    .flatMap((word) =>
      chinese.test(word)
        ? [...segmenter.segment(word)].filter((part) => part.isWordLike).map((part) => part.segment)
        : [word]
    );

export const searchHelp = (query: string, scope?: string) => {
  const normalized = normalize(query);
  const terms = searchTerms(normalized);
  const matches = candidates
    .filter((c) => !scope || c.domain === scope)
    .flatMap(({ key, summary }) => {
      const guide = commandGuide(key, normalized);
      const name = guide.command.slice(3);
      const description = normalize(summary + ' ' + guide.summaryZh);
      const secondary = normalize(
        [COMMAND_CATALOG[key].keywords, guide.example, ...guide.options].join(' ')
      );
      if (!terms.length) return [];
      // A task-specific example is a stronger match than a shared option.
      let score = COMMAND_CATALOG[key].tasks.some((task) => task.query.test(normalized)) ? 1 : 0;
      for (const term of terms) {
        if (name.split(' ').includes(term)) score += 7;
        else if (description.includes(term)) score += 4;
        else if (secondary.includes(term)) score += 1;
        else return [];
      }
      return [{ score: score + (name === terms.join(' ') ? 20 : 0), match: { ...guide, summary } }];
    })
    .sort((a, b) => b.score - a.score || a.match.command.localeCompare(b.match.command, 'en'))
    .map((entry) => entry.match);
  const zh = chinese.test(query);
  const text = matches.length
    ? [
        zh ? '造物命令搜索' : 'ZaoWu Help Search',
        '',
        ...matches.flatMap((match) => [
          match.command + '  ' + (zh ? match.summaryZh : match.summary),
          '  ' + (zh ? '示例' : 'Example') + '  ' + match.example,
          '  ' + (zh ? '帮助' : 'Help') + '  ' + match.helpCommand,
          '',
        ]),
      ]
        .join('\n')
        .trimEnd()
    : zh
      ? '没有找到匹配的命令。换一个短关键词，例如「抽样」或「链接」，也可以运行 zw help 浏览命令。'
      : 'No matching commands. Try a shorter keyword such as "sample" or "links", or run zw help to browse.';
  return { query, ...(scope ? { domain: scope } : {}), matches, help: text };
};

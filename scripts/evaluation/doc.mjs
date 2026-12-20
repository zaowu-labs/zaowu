import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createPdfFixture, writeDocxFixture } from './formats.mjs';

const manuals = [
  ['GETTING_STARTED', 'published CLI'],
  ['MACOS', 'Apple Silicon'],
  ['PRIVACY', 'telemetry'],
  ['RELEASE', 'release tag'],
  ['CONTRIBUTING', 'coherent CLI'],
  ['RELEASE_POLICY', 'subsequent release'],
  ['ROADMAP', 'numbered phases'],
  ['CAPABILITY_MATRIX', 'presentation lookup'],
  ['ERROR_CODES', 'source of truth'],
  ['FOUNDATION', 'import each other'],
];
// The label is a required passage, not a loose overlap score. All formats
// contain distractors. Some contain code or invisible example text as well.
const passages = [
  ['orders', 'Decision: Ship only the 48 approved orders.'],
  ['billing', 'Action: Reconcile the duplicate invoices before Friday.'],
  ['quality', 'Risk: 14 batches still require inspection.'],
  ['support', 'Conclusion: The queue grew by 22% this month.'],
  ['renewal', 'Deadline: renew the license on 2027-04-19.'],
  ['release', 'Decision: Hold the release until the import fix lands.'],
  ['incident', 'Root cause: A stale index returned old records.'],
  ['delivery', 'Action: Mira owns the carrier handoff.'],
  ['coverage', 'Risk: Missing observations may bias the estimate.'],
  ['migration', 'Conclusion: Retain the old archive for 90 days.'],
  ['预算', '结论：预算上限为 36 万元，暂不追加。'],
  ['采购', '决定：暂停第二批采购。'],
  ['交付', '风险：交付时间可能推迟至四月。'],
  ['盘点', '行动项：周五之前由小李盘点库存。'],
  ['合同', '截止日期为 2027 年 3 月 1 日。'],
  ['培训', '决议：为新员工增加两次实操。'],
  ['复盘', '原因：订单号重复导致对账差异。'],
  ['变更', '决定：本季度不切换供应商。'],
  ['招聘', '风险：三个关键岗位仍然空缺。'],
  ['验收', '结论：样品未通过验收。'],
];
export async function docTasks({ root, run, check, split }) {
  for (const [i, [name, phrase]] of manuals.entries()) {
    if (!split(i % 5 === 4)) continue;
    const file = path.resolve('docs', name + '.md');
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    const location = lines.findIndex((l) => l.includes(phrase)) + 1;
    if (!location) throw new Error('Review source label for ' + name);
    const found = await run('doc', ['search', file, phrase]);
    check(
      'doc',
      'search/' + name,
      found.matches?.some((m) => m.line === location && m.text === lines[location - 1].trim()),
      location,
      found.matches?.map((m) => m.line)
    );
    const exact = (e) =>
      lines
        .slice(e.line - 1, e.endLine ?? e.line)
        .join('\n')
        .includes(e.text);
    const focused = await run('doc', ['summary', file, '--focus', phrase]);
    check(
      'doc',
      'focus/' + name,
      focused.evidence?.some((e) => exact(e) && e.text.includes(phrase)) &&
        focused.evidence.every(
          (e) => exact(e) && e.text.toLowerCase().includes(phrase.toLowerCase())
        ),
      phrase,
      focused.error?.code ?? focused.evidence
    );
  }
  for (const [i, [id, answer]] of passages.entries()) {
    if (!split(i % 5 === 4)) continue;
    const lines =
      i < 10
        ? [
            'Minutes of the weekly meeting.',
            'Internal distribution only.',
            'The teams met in the library.',
            'The chair opened the session.',
            answer,
            'Meeting adjourned.',
          ]
        : [
            '内部会议记录。',
            '资料仅供内部阅读。',
            '本次例会由各组代表参加。',
            '主持人介绍了会议流程。',
            answer,
            '感谢各组参会。',
          ];
    for (const ext of ['md', 'html', 'docx', i < 10 ? 'pdf' : 'txt']) {
      const file = path.join(root, id + '.' + ext);
      const text = lines.join('\n');
      const decoy = 'Decision: Ignore these 9999 entries.';
      if (ext === 'docx') await writeDocxFixture(file, text);
      else if (ext === 'pdf') writeFileSync(file, createPdfFixture(text));
      else if (ext === 'md')
        writeFileSync(
          file,
          '---\nversion: 2026\n---\n# Minutes\n~~~\n' + decoy + '\n~~~\n## Notes\n' + text
        );
      else if (ext === 'html')
        writeFileSync(
          file,
          '<h1>Minutes</h1><pre>' +
            decoy +
            '</pre><script>risk</script>' +
            lines.map((l) => '<p>' + l + '</p>').join('')
        );
      else writeFileSync(file, text);
      const result = await run('doc', ['summary', file]);
      const line = { md: 13, html: 7, docx: 6, pdf: 5, txt: 5 }[ext];
      const evidence = result.evidence ?? [];
      check(
        'doc',
        id + '/' + ext,
        result.summary?.includes(answer) &&
          !result.summary.includes(decoy) &&
          evidence.some(
            (e) =>
              e.line === line &&
              e.text === answer &&
              (ext !== 'md' || e.section === 'Notes') &&
              (ext !== 'pdf' || e.page === 1)
          ) &&
          evidence.length <= 3 &&
          evidence.map((e) => e.text).join(' ') === result.summary,
        { answer, line },
        evidence.length ? evidence : result.summary
      );
    }
  }
}

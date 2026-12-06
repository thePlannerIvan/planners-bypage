import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assert, jsonOutput, pass, runNode } from '../lib/assert.mjs';
import { moduleScript, resolveModule } from '../../scripts/lib/planners-modules.mjs';

const root = resolve(import.meta.dirname, '../..');
const skill = readFileSync(join(root, 'SKILL.md'), 'utf8');
assert(skill.includes('name: planners-bypage'), 'frontmatter 必须使用 planners-bypage');
assert(skill.includes('planners-board'), '必须明确交给下游 PPT Skill');
assert(skill.includes('planners-method-wiki') && skill.includes('slide-copy'), '方法与文案表达由独立 Skill 提供');
let hasMethodWiki = false;
try {
  resolveModule('planners-method-wiki');
  hasMethodWiki = true;
} catch {
  // planners-method-wiki 是可选增强，未安装时跳过不阻断
}
if (hasMethodWiki) {
  assert(existsSync(moduleScript('planners-method-wiki', 'scripts/query-wiki.mjs')), 'Wiki 查询入口可解析');
  assert(existsSync(moduleScript('planners-method-wiki', 'scripts/lint-wiki.mjs')), 'Wiki 校验入口可解析');
}
assert(skill.includes('.planners/storyline.md') && skill.includes('.planners/by-page.md'), '工作区统一收敛到 .planners/');
assert(skill.includes('阿祖不看 TVC · [demyth.info](https://demyth.info)') && skill.includes('Lawyif@163.com'),
  'SKILL 必须保留作者来源识别');
assert(skill.includes('中途重入'), 'SKILL 必须包含中途重入规则');

for (const deleted of [
  'GOTCHAS.md',
  'templates/source-index.json',
  'references/workbench.md',
  'scripts/lib/planners-modules-install.mjs',
  'scripts/lib/planners-modules-install.test.mjs',
  'scripts/validate-fact-audit.mjs',
  'scripts/validate-bypage-doc.mjs',
  'scripts/validate-diagrams.mjs',
]) {
  assert(!existsSync(join(root, deleted)), `已退役僵尸/冗余文件不得残留：${deleted}`);
}

for (const needle of [
  '.planners/storyline.md',
  '.planners/by-page.md',
  'import-storyline-doc.mjs',
  'prepare-audit-sources.mjs',
  'render-diagrams.mjs',
  'check.mjs',
  'validate-fact-audit.mjs --gate',
  'planners-note.mjs',
  'surface',
  'wait',
  'tasks',
  'suggest',
  'planners-note',
]) {
  assert(skill.includes(needle), `SKILL 必须指向现行入口：${needle}`);
}

for (const legacy of [
  'page_title',
  'main_message',
  'Page Content',
  'asset-manifest',
  'page-architecture',
  'references/workbench.md',
  'validate-bypage-doc.mjs',
  'validate-diagrams.mjs',
  'planners-modules-install',
  'planners-doc-workbench',
  'doc-workbench.mjs',
  'export --clean',
  'GOTCHAS.md',
  'templates/source-index.json',
]) {
  assert(!skill.includes(legacy), `SKILL 不得残留退役/历史内容：${legacy}`);
}

const checkSource = readFileSync(join(root, 'scripts/check.mjs'), 'utf8');
assert(!checkSource.includes('spawnSync') && !checkSource.includes('planners-doc-workbench') && !checkSource.includes('planners-note'),
  'check.mjs 必须单进程内解析且不耦合编辑器底座');
assert(jsonOutput(runNode(join(root, 'scripts/check.mjs'), [join(root, 'templates/by-page.md')])).valid,
  'By-page 文档模板必须通过 check.mjs');

const handoff = readFileSync(join(root, 'references/content-handoff.md'), 'utf8');
assert(handoff.includes('不要求 Proposal') && handoff.includes('恢复原目录'), 'planners-board 资料入口无需 Proposal 且须恢复原项目');
assert(handoff.includes('同一核查员续检') && handoff.includes('同一 Bypage 正式稿'), '返修必须使用同一活动稿件与核查上下文');

const temp = mkdtempSync(join(tmpdir(), 'planners-bypage-structure-'));
try {
  mkdirSync(join(temp, 'source'));
  const research = Buffer.from('# Research\n');
  writeFileSync(join(temp, 'source/research.md'), research);
  const sourceIndex = join(temp, 'source-index.json');
  writeFileSync(sourceIndex, JSON.stringify({
    contract_version: 'source-index/2.1.0',
    source_root: '.',
    sources: [{
      source_id: 'src-research',
      origin: { path: 'source/research.md', sha256: createHash('sha256').update(research).digest('hex'), bytes: research.length },
      kind: 'document',
      provenance: 'primary',
      role: '主要内容',
      audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
      coverage: { status: 'full', scope: null, reason: null, impact_if_incomplete: null, counts: null },
      anchors: [{ kind: 'section', value: '全文' }],
      conflicts: [],
      notes: '',
    }],
  }, null, 2));
  assert(!existsSync(join(root, 'scripts/validate-source-index.mjs')), '已移除多余薄包装 scripts/validate-source-index.mjs');
  const validateSourceIndex = moduleScript('planners-fact-check', 'scripts/validate-source-index.mjs');
  assert(jsonOutput(runNode(validateSourceIndex, [sourceIndex])).valid, 'Source Index 2.1.0 必须通过 planners-fact-check 校验真实文件');

  const sourceReading = readFileSync(join(root, 'references/source-reading.md'), 'utf8');
  for (const forbidden of ['derived', 'unverified']) {
    assert(!sourceReading.includes(forbidden), `source-reading.md 不应残留过期 provenance 取值：${forbidden}`);
  }
  for (const allowed of ['primary', 'secondary', 'press', 'summary']) {
    assert(sourceReading.includes(allowed), `source-reading.md 必须列出 provenance 取值：${allowed}`);
  }

  const prepareScript = join(root, 'scripts/prepare-audit-sources.mjs');
  const makeAuditSource = (id, pathRel, status, provenance, { hash = null, bytes = 0 } = {}) => ({
    source_id: id,
    origin: { path: pathRel, sha256: hash, bytes },
    kind: 'document',
    ...(provenance !== undefined ? { provenance } : {}),
    role: '测试材料',
    audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
    coverage: {
      status,
      scope: (status === 'partial' || status === 'sampled') ? '仅第 1 节' : null,
      reason: (status === 'unread' || status === 'excluded' || status === 'partial' || status === 'sampled') ? '范围/未读/排除说明' : null,
      impact_if_incomplete: (status === 'unread' || status === 'partial' || status === 'sampled') ? '边界影响说明' : null,
      counts: null,
    },
    anchors: [],
    conflicts: [],
    notes: '',
  });

  // 1) 缺省/非法 provenance 必须报错且不写盘
  for (const [label, badProv] of [['missing', undefined], ['invalid', 'derived']]) {
    const badIndexPath = join(temp, `bad-${label}-source-index.json`);
    const badRaw = JSON.stringify({
      contract_version: 'source-index/2.1.0',
      source_root: '.',
      sources: [makeAuditSource('src-bad', 'source/research.md', 'full', badProv)],
      blind_spots: [],
    }, null, 2);
    writeFileSync(badIndexPath, badRaw);
    const badRes = runNode(prepareScript, ['--source-index', badIndexPath], { allowFailure: true });
    assert(badRes.status !== 0, `非 unread 来源 provenance=${String(badProv)} 必须报错，实际退出 0`);
    assert(readFileSync(badIndexPath, 'utf8') === badRaw, '报错时不得把缺省 provenance 洗白写回磁盘');
  }

  // 2) unread/excluded 跳过；partial/sampled 补盲区后成功盖章，needs_blind_spots 仅包含 partial/sampled
  writeFileSync(join(temp, 'source/partial.md'), Buffer.from('# Partial\n'));
  writeFileSync(join(temp, 'source/sampled.md'), Buffer.from('# Sampled\n'));
  const excludedBytes = Buffer.from('# Excluded\n');
  writeFileSync(join(temp, 'source/excluded.md'), excludedBytes);
  const mixedIndexPath = join(temp, 'mixed-source-index.json');
  writeFileSync(mixedIndexPath, JSON.stringify({
    contract_version: 'source-index/2.1.0',
    source_root: '.',
    sources: [
      makeAuditSource('src-full', 'source/research.md', 'full', 'primary'),
      makeAuditSource('src-partial', 'source/partial.md', 'partial', 'secondary'),
      makeAuditSource('src-sampled', 'source/sampled.md', 'sampled', 'press'),
      makeAuditSource('src-excluded', 'source/excluded.md', 'excluded', 'summary', {
        hash: createHash('sha256').update(excludedBytes).digest('hex'),
        bytes: excludedBytes.length,
      }),
      makeAuditSource('src-unread', 'source/missing-huge-video.mp4', 'unread', undefined),
    ],
    blind_spots: [],
  }, null, 2));
  const prepOut = jsonOutput(runNode(prepareScript, ['--source-index', mixedIndexPath]));
  const updatedMixed = JSON.parse(readFileSync(mixedIndexPath, 'utf8'));
  const unreadEntry = updatedMixed.sources.find((s) => s.source_id === 'src-unread');
  assert(unreadEntry.origin.sha256 === null, 'unread 来源必须在读盘算哈希前跳过，sha256 保持 null');
  assert(!('provenance' in unreadEntry), 'unread 来源不应被补写 provenance');
  assert(JSON.stringify(prepOut.needs_blind_spots) === JSON.stringify(['src-partial', 'src-sampled']),
    `needs_blind_spots 只能包含 partial/sampled，实际：${JSON.stringify(prepOut.needs_blind_spots)}`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
pass('结构、source-index/2.1.0、SKILL 退役清扫与 check.mjs 契约对齐');

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assert, jsonOutput, pass, runNode } from '../lib/assert.mjs';
import { moduleScript, resolveModule } from '../../scripts/lib/planners-modules.mjs';

const root = resolve(import.meta.dirname, '../..');
const skill = readFileSync(join(root, 'SKILL.md'), 'utf8');
assert(skill.includes('name: planners-bypage'), 'frontmatter 必须使用 planners-bypage');
assert(skill.includes('planners-board'), '必须明确交给下游 PPT Skill');
assert(skill.includes('planners-methods') && skill.includes('slide-copy'), '方法与文案表达由独立 Skill 提供');
assert(skill.includes('methods.mjs list --applies-to bypage --optional --text'), 'SKILL 必须强提醒起稿前先拉取方法库目录');
let hasMethods = false;
try {
  resolveModule('planners-methods');
  hasMethods = true;
} catch {
  // planners-methods 是可选增强，未安装时跳过不阻断
}
if (hasMethods) {
  const methodsRoot = resolveModule('planners-methods');
  const methodsCli = moduleScript('planners-methods', 'scripts/methods.mjs');
  assert(existsSync(methodsCli), 'planners-methods 单入口 CLI 可解析');
  const cleanEnv = { ...process.env };
  delete cleanEnv.PLANNERS_METHODS_DIR;
  delete cleanEnv.PLANNERS_METHODS_CONFIG;
  const uncfgPath = join(tmpdir(), `planners-bypage-unconfigured-${process.pid}.json`);

  const listOptProbe = jsonOutput(runNode(methodsCli, [
    'list', '--applies-to', 'bypage', '--optional',
    '--config-path', uncfgPath,
  ], { env: cleanEnv }));
  assert(listOptProbe.ok === true && listOptProbe.configured === false && Array.isArray(listOptProbe.items) && listOptProbe.items.length === 0,
    'planners-methods list --optional 未配置时必须优雅返回空目录');

  const optProbe = jsonOutput(runNode(methodsCli, [
    'query', '页面表达', '--applies-to', 'bypage', '--optional',
    '--config-path', uncfgPath,
  ], { env: cleanEnv }));
  assert(optProbe.ok === true && optProbe.configured === false && Array.isArray(optProbe.results) && optProbe.results.length === 0,
    'planners-methods query --optional 未配置时必须优雅返回空结果集');

  const starterBundle = join(methodsRoot, 'examples', 'starter-bundle');
  if (existsSync(starterBundle)) {
    const listCfgProbe = jsonOutput(runNode(methodsCli, [
      'list', '--applies-to', 'bypage', '--optional',
      '--wiki-dir', starterBundle,
    ], { env: cleanEnv }));
    assert(listCfgProbe.ok === true && listCfgProbe.configured === true && listCfgProbe.items.length >= 1,
      '已配置知识包时 list --applies-to bypage --optional 应返回适用目录条目');

    const cfgProbe = jsonOutput(runNode(methodsCli, [
      'query', '论证链', '--applies-to', 'bypage', '--optional',
      '--wiki-dir', starterBundle,
    ], { env: cleanEnv }));
    assert(cfgProbe.ok === true && cfgProbe.configured === true && cfgProbe.results.length >= 1,
      '已配置知识包时 query --applies-to bypage --optional 应返回匹配活页');
  }
}

// 隔离验证可选增强 planners-methods 未安装分支：优雅跳过并退出 0
const absentDir = realpathSync(mkdtempSync(join(tmpdir(), 'bypage-methods-absent-')));
try {
  const isolatedModulesHome = join(absentDir, 'modules-home');
  const isolatedInstallDir = join(absentDir, 'empty-install');
  const isolatedHome = join(absentDir, 'empty-home');
  mkdirSync(isolatedInstallDir, { recursive: true });
  mkdirSync(isolatedHome, { recursive: true });
  for (const reqMod of ['planners-note', 'planners-fact-check', 'planners-review-core']) {
    mkdirSync(join(isolatedModulesHome, reqMod), { recursive: true });
    writeFileSync(join(isolatedModulesHome, reqMod, 'SKILL.md'), `# ${reqMod}\n`);
  }
  const isolatedAdapter = join(absentDir, 'skill', 'scripts', 'lib', 'planners-modules.mjs');
  mkdirSync(join(absentDir, 'skill', 'scripts', 'lib'), { recursive: true });
  copyFileSync(join(root, 'scripts/lib/planners-modules.mjs'), isolatedAdapter);
  const absentCheck = runNode(isolatedAdapter, ['--check'], {
    env: {
      ...process.env,
      HOME: isolatedHome,
      USERPROFILE: isolatedHome,
      PLANNERS_MODULES_HOME: isolatedModulesHome,
      PLANNERS_MODULES_INSTALL_DIR: isolatedInstallDir,
    },
  });
  assert(absentCheck.status === 0, `缺少可选 planners-methods 时 --check 必须退出 0，实际 ${absentCheck.status}`);
  assert(absentCheck.stdout.includes('planners-methods（可选增强，未安装；按需跳过）'),
    `未安装分支应显式报告跳过 planners-methods，实际输出：\n${absentCheck.stdout}`);
} finally {
  rmSync(absentDir, { recursive: true, force: true });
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
  'fact-check.mjs',
  'verified_analysis',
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
  'planners-method-wiki',
  'query-wiki.mjs',
  'lint-wiki.mjs',
  'source-index.mjs',
  'validate-source-index.mjs',
  'enumerate-surface.mjs',
  'validate-fact-audit.mjs',
  'fact-audit/1.0.0',
]) {
  assert(!skill.includes(legacy), `SKILL 不得残留退役/历史内容：${legacy}`);
}

for (const docRel of [
  'contracts/by-page.md',
  'references/verification.md',
  'references/architecture.md',
  'references/source-reading.md',
  'references/content-handoff.md',
  'README.md',
]) {
  const docText = readFileSync(join(root, docRel), 'utf8');
  for (const legacy of [
    'source-index.mjs',
    'validate-source-index.mjs',
    'enumerate-surface.mjs',
    'validate-fact-audit.mjs',
    'fact-audit/1.0.0',
    '兼容 `1.0.0`',
  ]) {
    assert(!docText.includes(legacy), `${docRel} 不得残留旧版入口或 1.0.0 兼容描述：${legacy}`);
  }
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
    contract_version: 'source-index/3.0.0',
    source_root: '.',
    sources: [{
      source_id: 'src-research',
      origin: { path: 'source/research.md', sha256: createHash('sha256').update(research).digest('hex'), bytes: research.length },
      kind: 'document',
      provenance: 'source',
      role: '主要内容',
      audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
      coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
      anchors: [{ kind: 'section', value: '全文' }],
      conflicts: [],
      notes: '',
    }],
    blind_spots: [],
  }, null, 2));
  assert(!existsSync(join(root, 'scripts/validate-source-index.mjs')), '已移除多余薄包装 scripts/validate-source-index.mjs');
  const factCheckCli = moduleScript('planners-fact-check', 'scripts/fact-check.mjs');
  assert(jsonOutput(runNode(factCheckCli, ['ledger', 'validate', sourceIndex])).valid, 'Source Index 3.0.0 必须通过 fact-check.mjs ledger validate 校验真实文件');

  const sourceReading = readFileSync(join(root, 'references/source-reading.md'), 'utf8');
  for (const forbidden of ['`primary`', '`secondary`', '`press`', '`summary`', '`derived`', '`unverified`']) {
    assert(!sourceReading.includes(forbidden), `source-reading.md 不应残留过期 provenance 取值：${forbidden}`);
  }
  for (const allowed of ['source-index/3.0.0', '`source`', '`verified_derived`', '`unverified_summary`', 'read_scope', 'gap_scope', 'verified_analysis', 'fact-check.mjs']) {
    assert(sourceReading.includes(allowed), `source-reading.md 必须列出：${allowed}`);
  }

  const prepareScript = join(root, 'scripts/prepare-audit-sources.mjs');
  const makeAuditSource = (id, pathRel, status, provenance, { hash = null, bytes = 0 } = {}) => ({
    source_id: id,
    origin: status === 'unread' || status === 'excluded'
      ? { path: pathRel, sha256: null }
      : { path: pathRel, sha256: hash, bytes },
    kind: 'document',
    ...(provenance !== undefined ? { provenance } : {}),
    role: '测试材料',
    audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
    coverage: {
      status,
      read_scope: (status === 'partial' || status === 'sampled') ? '仅第 1 节' : null,
      reason: (status === 'unread' || status === 'excluded' || status === 'partial' || status === 'sampled') ? '范围/未读/排除说明' : null,
      impact_if_incomplete: (status === 'unread' || status === 'excluded' || status === 'partial' || status === 'sampled') ? '边界影响说明' : null,
      counts: null,
    },
    anchors: [],
    conflicts: [],
    notes: '',
  });

  // 1) 缺省/非法 provenance（含 3.0.0 下的旧枚举 primary/summary）必须报错且不写盘
  for (const [label, badProv] of [['missing', undefined], ['invalid', 'derived'], ['legacy-primary', 'primary'], ['legacy-summary', 'summary']]) {
    const badIndexPath = join(temp, `bad-${label}-source-index.json`);
    const badRaw = JSON.stringify({
      contract_version: 'source-index/3.0.0',
      source_root: '.',
      sources: [makeAuditSource('src-bad', 'source/research.md', 'full', badProv)],
      blind_spots: [],
    }, null, 2);
    writeFileSync(badIndexPath, badRaw);
    const badRes = runNode(prepareScript, ['--source-index', badIndexPath], { allowFailure: true });
    assert(badRes.status !== 0, `非 unread 来源 provenance=${String(badProv)} 必须报错，实际退出 0`);
    assert(readFileSync(badIndexPath, 'utf8') === badRaw, '报错时不得把缺省或非法 provenance 洗白写回磁盘');
  }

  // 2) unread/excluded 跳过；partial/sampled 配齐 gap_scope 盲区后成功盖章，needs_blind_spots 仅包含 partial/sampled
  writeFileSync(join(temp, 'source/partial.md'), Buffer.from('# Partial\n'));
  writeFileSync(join(temp, 'source/sampled.md'), Buffer.from('# Sampled\n'));
  writeFileSync(join(temp, 'source/excluded.md'), Buffer.from('# Excluded\n'));
  const mixedIndexPath = join(temp, 'mixed-source-index.json');
  writeFileSync(mixedIndexPath, JSON.stringify({
    contract_version: 'source-index/3.0.0',
    source_root: '.',
    sources: [
      makeAuditSource('src-full', 'source/research.md', 'full', 'source'),
      makeAuditSource('src-partial', 'source/partial.md', 'partial', 'source'),
      makeAuditSource('src-sampled', 'source/sampled.md', 'sampled', 'source'),
      makeAuditSource('src-excluded', 'source/excluded.md', 'excluded', 'unverified_summary'),
      makeAuditSource('src-unread', 'source/missing-huge-video.mp4', 'unread', undefined),
    ],
    blind_spots: [
      { source_id: 'src-partial', gap_scope: '第 2-4 节未读', reason: '范围/未读/排除说明', impact: '边界影响说明' },
      { source_id: 'src-sampled', gap_scope: '未抽样部分', reason: '范围/未读/排除说明', impact: '边界影响说明' },
    ],
  }, null, 2));
  const prepOut = jsonOutput(runNode(prepareScript, ['--source-index', mixedIndexPath]));
  const updatedMixed = JSON.parse(readFileSync(mixedIndexPath, 'utf8'));
  assert(updatedMixed.contract_version === 'source-index/3.0.0', 'prepare-audit-sources 必须写出 source-index/3.0.0');
  const unreadEntry = updatedMixed.sources.find((s) => s.source_id === 'src-unread');
  assert(unreadEntry.origin.sha256 === null, 'unread 来源必须在读盘算哈希前跳过，sha256 保持 null');
  assert(!('provenance' in unreadEntry), 'unread 来源不应被补写 provenance');
  assert(JSON.stringify(prepOut.needs_blind_spots) === JSON.stringify([]),
    `已登记 blind_spots 的 partial/sampled 来源不应重复报入 needs_blind_spots，实际：${JSON.stringify(prepOut.needs_blind_spots)}`);

  // 当已计算哈希的 partial 来源尚未登记 blind_spots 时，needs_blind_spots 准确报出该来源
  updatedMixed.blind_spots = updatedMixed.blind_spots.filter((b) => b.source_id !== 'src-sampled');
  writeFileSync(mixedIndexPath, JSON.stringify(updatedMixed, null, 2));
  const prepMissingBs = jsonOutput(runNode(prepareScript, ['--source-index', mixedIndexPath]));
  assert(JSON.stringify(prepMissingBs.needs_blind_spots) === JSON.stringify(['src-sampled']),
    `needs_blind_spots 必须准确报出尚未登记 blind_spots 的 partial/sampled 来源，实际：${JSON.stringify(prepMissingBs.needs_blind_spots)}`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
pass('结构、source-index/3.0.0、fact-check.mjs 统一 CLI 退役清扫与 check.mjs 契约对齐');

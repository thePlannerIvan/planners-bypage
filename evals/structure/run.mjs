#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assert, jsonOutput, pass, runNode } from '../lib/assert.mjs';
import { moduleScript, resolveModule } from '../../scripts/lib/planners-modules.mjs';

const root = resolve(import.meta.dirname, '../..');
const skill = readFileSync(join(root, 'SKILL.md'), 'utf8');

// 1. SKILL.md 篇幅、来源识别与上下文指针卫生（不抄录兄弟 CLI 参数或硬编码兄弟契约版本号）
assert(skill.includes('name: planners-bypage'), 'frontmatter 必须使用 planners-bypage');
const skillLineCount = skill.trimEnd().split(/\r?\n/).length;
assert(skillLineCount >= 40 && skillLineCount <= 60, `SKILL.md 应保持 40–60 行紧凑篇幅，实际 ${skillLineCount} 行`);
assert(skill.includes('阿祖不看 TVC · [demyth.info](https://demyth.info)') && skill.includes('Lawyif@163.com'),
  'SKILL 必须保留作者来源识别');
assert(skill.includes('中途重入') && skill.includes('完成判据'), 'SKILL 必须包含中途重入与完成判据');

for (const pointer of [
  '.planners/storyline.md',
  '.planners/by-page.md',
  'project-memory.md',
  'source-index.json',
  'fact-audit.json',
  'scripts/check.mjs',
  'contracts/by-page.md',
  'templates/by-page.md',
  'references/architecture.md',
  'references/content-handoff.md',
  'references/source-reading.md',
  'references/verification.md',
  'planners-proposal',
  'planners-board',
  'planners-methods',
  'slide-copy',
  'planners-fact-check',
  'Planners-note',
  'Catalog-First',
  '强提醒',
  'expression',
  '可选增强',
  '不设门禁',
  'audit_companion',
  'verified_analysis',
  'mermaid',
  '独立核查上下文',
]) {
  assert(skill.includes(pointer), `SKILL.md 必须保留现行指针或核心术语：${pointer}`);
}

const playbook = skill.slice(skill.indexOf('## 执行路线'));
const methodsIdx = playbook.indexOf('planners-methods');
const slideCopyIdx = playbook.indexOf('slide-copy');
assert(methodsIdx !== -1 && slideCopyIdx !== -1 && methodsIdx < slideCopyIdx,
  'SKILL.md 的 Catalog-First 可选方法库强提醒必须位于 slide-copy 起稿之前');

for (const forbidden of [
  // 禁止抄录兄弟脚本入口、子命令参数与硬编码兄弟契约版本号
  'fact-check.mjs',
  'planners-note.mjs',
  'methods.mjs',
  'board.py',
  'planners-modules.mjs',
  '--applies-to',
  '--optional',
  '--strict-files',
  '--session',
  'tasks --take',
  '--complete',
  '--mermaid',
  'validate-assets',
  'source-index/2.1.0',
  'source-index/3.0.0',
  'source-index/4.0.0',
  'fact-audit/1.0.0',
  'fact-audit/1.1.0',
  'fact-audit/2.0.0',
  'fact-surface/2.0.0',
  // 禁止残留 v2.0 与历史退役子系统/参数/术语
  'import-storyline-doc',
  'prepare-audit-sources',
  'render-diagrams',
  'diagram-manifest',
  'diagram-lifecycle',
  'by-page.assets.json',
  'doc-assets/1',
  'copy-style-profile',
  'markdown-outline',
  'pele',
  'planners-review-core',
  '--assets',
  '--manifest',
  '--final',
  '--check-render',
  'page_title',
  'main_message',
  'Page Content',
  'asset-manifest',
  'page-architecture',
  'references/workbench.md',
  'validate-bypage-doc.mjs',
  'validate-diagrams.mjs',
  'validate-fact-audit.mjs',
  'validate-source-index.mjs',
  'enumerate-surface.mjs',
  'source-index.mjs',
  'planners-modules-install',
  'planners-doc-workbench',
  'doc-workbench.mjs',
  'export --clean',
  'GOTCHAS.md',
  'templates/source-index.json',
  'planners-method-wiki',
  'query-wiki.mjs',
  'lint-wiki.mjs',
]) {
  assert(!skill.includes(forbidden), `SKILL.md 不得抄录兄弟参数/契约版本号或残留退役项：${forbidden}`);
}

// 2. 所有已退役子系统、旁路清单、冗余模板与死脚本必须彻底删除
for (const deleted of [
  'GOTCHAS.md',
  'templates/source-index.json',
  'templates/copy-style-profile.md',
  'templates/diagram-manifest.json',
  'contracts/diagram-manifest.schema.json',
  'references/workbench.md',
  'references/diagram-lifecycle.md',
  'evals/diagrams',
  'evals/diagrams/run.mjs',
  'evals/fixtures/labbrand-by-page.assets.json',
  'scripts/render-diagrams.mjs',
  'scripts/render-diagrams.test.mjs',
  'scripts/import-storyline-doc.mjs',
  'scripts/import-storyline-doc.test.mjs',
  'scripts/prepare-audit-sources.mjs',
  'scripts/prepare-audit-sources.test.mjs',
  'scripts/validate-fact-audit.mjs',
  'scripts/validate-bypage-doc.mjs',
  'scripts/validate-diagrams.mjs',
  'scripts/validate-source-index.mjs',
  'scripts/lib/diagram-render.mjs',
  'scripts/lib/diagram-validate.mjs',
  'scripts/lib/markdown-outline.mjs',
  'scripts/lib/markdown-outline.test.mjs',
  'scripts/lib/bypage-rules.mjs',
  'scripts/lib/doc-assets.mjs',
  'scripts/lib/cli-utils.mjs',
  'scripts/lib/planners-modules-install.mjs',
  'scripts/lib/planners-modules-install.test.mjs',
]) {
  assert(!existsSync(join(root, deleted)), `已退役文件或目录不得残留：${deleted}`);
}

// 3. 现行文档指针解耦与退役清扫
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
    'import-storyline-doc',
    'prepare-audit-sources',
    'render-diagrams',
    'diagram-manifest',
    'diagram-lifecycle',
    'by-page.assets.json',
    'doc-assets/1',
    'validate-assets',
    'copy-style-profile',
    'planners-review-core',
    'pele@',
    'fact-check.mjs',
    'planners-note.mjs',
    'methods.mjs',
    'source-index.mjs',
    'validate-source-index.mjs',
    'enumerate-surface.mjs',
    'validate-fact-audit.mjs',
    'source-index/2.1.0',
    'source-index/3.0.0',
    'source-index/4.0.0',
    'fact-audit/1.0.0',
    'fact-audit/1.1.0',
    'fact-audit/2.0.0',
    '兼容 `1.0.0`',
  ]) {
    if (docRel === "README.md" && legacy === "planners-review-core") continue;
    assert(!docText.includes(legacy), `${docRel} 不得残留退役入口或抄录兄弟参数/版本号：${legacy}`);
  }
}

const handoff = readFileSync(join(root, 'references/content-handoff.md'), 'utf8');
assert(handoff.includes('不要求 Proposal') && handoff.includes('恢复原目录'),
  'planners-board 资料入口无需 Proposal 且须恢复原项目');
assert(handoff.includes('同一核查员续检') && handoff.includes('同一 Bypage 正式稿'),
  '返修必须使用同一活动稿件与核查上下文');
assert(handoff.includes('### 依据与边界') && handoff.includes('```mermaid') && handoff.includes('Callout'),
  '交接指引必须覆盖原生吸收依据与边界、行内 Mermaid 与 Callout');

const sourceReading = readFileSync(join(root, 'references/source-reading.md'), 'utf8');
for (const forbidden of ['`primary`', '`secondary`', '`press`', '`summary`', '`derived`', '`unverified`']) {
  assert(!sourceReading.includes(forbidden), `source-reading.md 不应残留过期 provenance 取值：${forbidden}`);
}
for (const allowed of ['planners-fact-check', '`source`', '`verified_derived`', '`unverified_summary`', 'read_scope', 'gap_scope', 'verified_analysis', 'audit_companion']) {
  assert(sourceReading.includes(allowed), `source-reading.md 必须列出：${allowed}`);
}

const verification = readFileSync(join(root, 'references/verification.md'), 'utf8');
for (const allowed of ['planners-fact-check', '独立核查上下文', '```mermaid', 'accepted_with_caveat', 'fact-audit.json']) {
  assert(verification.includes(allowed), `verification.md 必须列出：${allowed}`);
}

// 4. 可选增强 planners-methods 优雅降级（不依赖已退役 planners-review-core）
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

// 隔离验证：仅需 planners-note 与 planners-fact-check（无需 planners-review-core），缺少可选 planners-methods 仍优雅退出 0
const absentDir = realpathSync(mkdtempSync(join(tmpdir(), 'bypage-methods-absent-')));
try {
  const isolatedModulesHome = join(absentDir, 'modules-home');
  const isolatedInstallDir = join(absentDir, 'empty-install');
  const isolatedHome = join(absentDir, 'empty-home');
  mkdirSync(isolatedInstallDir, { recursive: true });
  mkdirSync(isolatedHome, { recursive: true });
  for (const reqMod of ['planners-note', 'planners-fact-check']) {
    mkdirSync(join(isolatedModulesHome, reqMod), { recursive: true });
    writeFileSync(join(isolatedModulesHome, reqMod, 'SKILL.md'), `# ${reqMod}\n`);
  }
  const isolatedAdapter = join(absentDir, 'skill', 'scripts', 'lib', 'planners-modules.mjs');
  mkdirSync(join(absentDir, 'skill', 'scripts', 'lib'), { recursive: true });
  copyFileSync(join(root, 'scripts/lib/planners-modules.mjs'), isolatedAdapter);
  const absentCheck = runNode(isolatedAdapter, ['--check'], {
    env: {
      PATH: process.env.PATH,
      HOME: isolatedHome,
      USERPROFILE: isolatedHome,
      PLANNERS_MODULES_HOME: isolatedModulesHome,
      PLANNERS_MODULES_INSTALL_DIR: isolatedInstallDir,
    },
  });
  assert(absentCheck.status === 0, `仅具 planners-note 与 planners-fact-check 且缺可选 planners-methods 时 --check 必须退出 0，实际 ${absentCheck.status}`);
  assert(absentCheck.stdout.includes('✓ planners-note →') && absentCheck.stdout.includes('✓ planners-fact-check →'),
    `--check 必须确认必需模块解析成功，实际输出：\n${absentCheck.stdout}`);
  assert(absentCheck.stdout.includes('- planners-methods（可选增强，未安装；按需跳过）'),
    `未安装分支应显式报告跳过 planners-methods，实际输出：\n${absentCheck.stdout}`);
  assert(!absentCheck.stdout.includes('planners-review-core'),
    `--check 不得依赖或输出已退役 planners-review-core，实际输出：\n${absentCheck.stdout}`);
} finally {
  rmSync(absentDir, { recursive: true, force: true });
}

// 5. 薄内核 check.mjs 独立性与模板/真实样例合规性
const checkScript = join(root, 'scripts/check.mjs');
const checkSource = readFileSync(checkScript, 'utf8');
assert(!checkSource.includes('spawnSync') && !checkSource.includes('planners-doc-workbench') && !checkSource.includes('planners-note') && !checkSource.includes('./lib/'),
  'check.mjs 必须单文件零子进程解析且不耦合编辑器或已退役 ./lib/ 模块');

const templateReceipt = jsonOutput(runNode(checkScript, [join(root, 'templates/by-page.md')]));
assert(
  templateReceipt.valid === true
  && templateReceipt.contract === 'planners-doc/2'
  && templateReceipt.checked.doc === 'by-page'
  && templateReceipt.checked.chapters === 2
  && templateReceipt.checked.pages === 2
  && templateReceipt.checked.pages_with_sections === 2
  && templateReceipt.checked.source_blocks === 1
  && templateReceipt.checked.images === 0
  && templateReceipt.errors.length === 0
  && templateReceipt.warnings.length === 0,
  `By-page 模板必须通过薄内核 check.mjs 校验：${JSON.stringify(templateReceipt)}`,
);

const sampleReceipt = jsonOutput(runNode(checkScript, [join(root, 'evals/fixtures/labbrand-by-page.md')]));
assert(
  sampleReceipt.valid === true
  && sampleReceipt.contract === 'planners-doc/2'
  && sampleReceipt.checked.doc === 'by-page'
  && sampleReceipt.checked.chapters === 4
  && sampleReceipt.checked.pages === 4
  && sampleReceipt.checked.pages_with_sections === 4
  && sampleReceipt.checked.source_blocks === 11
  && sampleReceipt.checked.images === 2
  && sampleReceipt.errors.length === 0
  && sampleReceipt.warnings.length === 0,
  `真实样例必须通过薄内核 check.mjs 校验：${JSON.stringify(sampleReceipt)}`,
);

const storylineFixture = readFileSync(join(root, 'evals/fixtures/labbrand-storyline.md'), 'utf8');
assert(storylineFixture.includes('contract: planners-doc/2') && storylineFixture.includes('doc: storyline'),
  'Storyline 样例必须声明 planners-doc/2 与 doc: storyline');
assert(!/^主张：/m.test(storylineFixture) && !storylineFixture.includes('<!-- b:'),
  'Storyline 样例必须升级为 v2.0 纯净 Action Title 格式（零「主张：」、零私有锚点）');
assert((storylineFixture.match(/^## /gm) || []).length === 10,
  'Storyline 样例应保留 10 页 Action Title');

// 6. 与 planners-fact-check v4.0 来源台账（source-index/4.0.0）最小契约连通性验证
const temp = mkdtempSync(join(tmpdir(), 'planners-bypage-structure-'));
try {
  mkdirSync(join(temp, 'source'));
  const research = Buffer.from('# Research\n');
  writeFileSync(join(temp, 'source/research.md'), research);
  const factCheckCli = moduleScript('planners-fact-check', 'scripts/fact-check.mjs');

  const sourceIndex = join(temp, 'source-index.json');
  writeFileSync(sourceIndex, JSON.stringify({
    contract_version: 'source-index/4.0.0',
    source_root: '.',
    sources: [{
      source_id: 'src-research',
      origin: { path: 'source/research.md', sha256: createHash('sha256').update(research).digest('hex'), bytes: research.length },
      provenance: 'source',
      coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null },
      audit_layer: { mode: 'source_file' },
      meta: { kind: 'document', role: '主要内容' },
    }],
    blind_spots: [],
  }, null, 2));
  const valV4 = jsonOutput(runNode(factCheckCli, ['ledger', 'validate', sourceIndex, '--strict-files']));
  assert(valV4.valid === true, `source-index/4.0.0 必须通过 planners-fact-check ledger validate：${JSON.stringify(valV4.errors)}`);

  const legacyIndex = join(temp, 'legacy-source-index.json');
  writeFileSync(legacyIndex, JSON.stringify({
    contract_version: 'source-index/3.0.0',
    source_root: '.',
    sources: [],
    blind_spots: [],
  }, null, 2));
  const valLegacy = runNode(factCheckCli, ['ledger', 'validate', legacyIndex], { allowFailure: true });
  assert(valLegacy.status !== 0, '已退役 source-index/3.0.0 必须被 planners-fact-check v4.0 拒收');
} finally {
  rmSync(temp, { recursive: true, force: true });
}

// 7. 独立 CI 工作流（validate.yml）精简卫生检查
const ciPath = join(root, '.github/workflows/validate.yml');
assert(existsSync(ciPath), '.github/workflows/validate.yml 必须存在');
const ciText = readFileSync(ciPath, 'utf8');
assert(ciText.includes('npm test') && ciText.includes('thePlannerIvan/planners-note') && ciText.includes('thePlannerIvan/planners-fact-check'),
  'validate.yml 必须检出 planners-note 与 planners-fact-check 并运行 npm test');
for (const retiredCi of ['planners-review-core', 'review_core_ref', 'pele', 'npm ci', 'test:diagrams', 'validate-assets']) {
  assert(!ciText.includes(retiredCi), `validate.yml 不得保留已退役依赖或冗余步骤：${retiredCi}`);
}

pass('结构、指针解耦卫生、退役清扫、可选 planners-methods 优雅降级、模板/样例薄内核门禁与精简 CI 全部通过');

#!/usr/bin/env node
/**
 * 事实核查接缝回归：bypage 直接调用公共底座 `planners-fact-check/scripts/fact-check.mjs`
 *（`ledger` / `surface` / `audit` / `gate`），强制 `fact-audit/1.1.0`、原始字节 SHA-256 口径、
 * `accepted_with_caveat` 人工确认放行，以及 `verified_analysis` 分析箱一等交接核查。
 *
 * 用法：node evals/fact-audit/run.mjs
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assert, jsonOutput, pass } from '../lib/assert.mjs';
import { moduleScript } from '../../scripts/lib/planners-modules.mjs';

const root = resolve(import.meta.dirname, '..', '..');
assert(!existsSync(join(root, 'scripts', 'validate-fact-audit.mjs')),
  '已退役门禁矛盾的包装脚本 scripts/validate-fact-audit.mjs');

const factCheckCli = moduleScript('planners-fact-check', 'scripts/fact-check.mjs');
const sha = (b) => createHash('sha256').update(b).digest('hex');

const temp = mkdtempSync(join(tmpdir(), 'planners-bypage-seam-'));
try {
  const sourceDir = join(temp, 'sources');
  mkdirSync(sourceDir, { recursive: true });
  writeFileSync(join(sourceDir, 'survey.md'), '样本 120 人，愿意复购 78 人，占比 65%。\nBOM 2.8–3.5 元。\n');
  writeFileSync(join(sourceDir, 'digest.md'), '二手摘要称复购 90%。\n');

  const sourceIndex = join(temp, 'source-index.json');
  const runOrThrow = (args) => {
    const res = spawnSync(process.execPath, [factCheckCli, ...args], { encoding: 'utf8' });
    if (res.status !== 0) throw new Error(`fact-check.mjs ${args[0]} failed: ${res.stdout}\n${res.stderr}`);
    return res;
  };
  runOrThrow(['ledger', 'init', sourceIndex, '--source-root', 'sources']);
  runOrThrow(['ledger', 'register', sourceIndex, '--id', 'src-survey', '--path', 'survey.md', '--kind', 'document', '--role', '原始调研', '--provenance', 'source']);
  runOrThrow(['ledger', 'register', sourceIndex, '--id', 'src-digest', '--path', 'digest.md', '--kind', 'document', '--role', '无原件摘要', '--provenance', 'unverified_summary', '--stamp']);
  const srcIdxDoc = JSON.parse(readFileSync(sourceIndex, 'utf8'));

  const copy = join(temp, 'by-page.md');
  const copyCleanText = [
    '---',
    'contract: planners-doc/2',
    'doc: by-page',
    'project: GateTest',
    '---',
    '',
    '# 一、结论',
    '',
    '## 复购率达到 65%',
    '',
    '### 正文',
    '',
    '样本 120 人，愿意复购 78 人，占比 65%。',
    '',
    '> survey.md',
    '',
  ].join('\n');
  writeFileSync(copy, copyCleanText);
  const copyHash = sha(Buffer.from(copyCleanText, 'utf8'));

  const surfacePath = join(temp, 'surface.json');
  runOrThrow(['surface', copy, '--source-index', sourceIndex, '--out', surfacePath]);
  const surfaceDoc = JSON.parse(readFileSync(surfacePath, 'utf8'));

  const auditWith = (suspects, over = {}) => {
    const p = join(temp, `audit-${Math.random().toString(36).slice(2)}.json`);
    const baseUnmatched = (surfaceDoc.unmatched_in_sources || []).map((u) => {
      if (suspects.some((s) => s.surface_id === u.id || s.id === u.id || numericTokensMatches(s, u))) return null;
      if (String(u.surface) === '65') {
        return {
          id: u.id, surface: u.surface, kind: 'miscalc', class: 'derived',
          check: { op: 'pct', numerator: 78, denominator: 120, reported: '65%', recomputed: '65%', agrees: true },
          evidence: { source_id: 'src-survey', anchor: { kind: 'line', value: '1' } },
          verdict: 'correct', decided_by: 'agent', finding: '78/120=65%',
        };
      }
      return {
        id: u.id, surface: u.surface, kind: 'unsourced', class: 'non_factual',
        verdict: 'correct', decided_by: 'agent', note: '示例模板编号/百分比占位',
      };
    }).filter(Boolean);
    writeFileSync(p, JSON.stringify({
      contract_version: 'fact-audit/1.1.0',
      artifact: { path: copy, sha256: copyHash },
      surface: { path: surfacePath, sha256: surfaceDoc.surface_sha256, unmatched_count: surfaceDoc.unmatched_in_sources.length },
      source_index: { path: sourceIndex, index_sha256: srcIdxDoc.index_sha256, read_at: '2026-12-07' },
      checker: 'evals/fact-audit/run.mjs',
      checked_at: '2026-12-07',
      blind_spots: [],
      suspects: [...suspects, ...baseUnmatched],
      ...over,
    }, null, 2));
    return p;
  };
  function numericTokensMatches(s, u) {
    return s?.location?.line === u.line && String(s?.surface || '').includes(String(u.surface).replace(/,/g, ''));
  }
  const gateRun = (audit, extra = []) => jsonOutput(spawnSync(
    process.execPath,
    [factCheckCli, 'gate', audit, ...extra],
    { encoding: 'utf8' },
  ));
  const suspect = (over) => ({
    id: 's1',
    surface: '占比 65%',
    kind: 'miscalc',
    class: 'derived',
    check: { op: 'pct', numerator: 78, denominator: 120, reported: '65%', recomputed: '65%', agrees: true },
    evidence: { source_id: 'src-survey', anchor: { kind: 'line', value: '1' } },
    verdict: 'correct',
    location: { page: 1, line: 13 },
    finding: '78/120=65%，与来源一致',
    decided_by: 'agent',
    note: '',
    ...over,
  });

  // ① 全部核过（fact-audit/1.1.0）：直接过公共 fact-check.mjs gate
  {
    const r = gateRun(auditWith([suspect({})]));
    assert(r.valid === true, `全正确应通过 gate：${JSON.stringify(r)}`);
    console.log('  ✓ 全部核过（fact-audit/1.1.0）→ 公共 gate 放行');
  }

  // ② 彻底退役 fact-audit/1.0.0：gate 严格拒收并返回 retired_fact_audit_contract
  {
    const legacyAudit = auditWith([suspect({})], { contract_version: 'fact-audit/1.0.0' });
    const legacyRes = gateRun(legacyAudit);
    assert(!legacyRes.valid && legacyRes.errors.some((e) => e.code === 'retired_fact_audit_contract'),
      `fact-audit/1.0.0 必须被 gate 硬拒：${JSON.stringify(legacyRes.errors)}`);
    console.log('  ✓ fact-audit/1.0.0 → 彻底退役并被 gate 硬拒');
  }

  // ③ 未裁定（pending）与已确认错误（confirmed）：公共 gate 硬阻断
  {
    const pend = gateRun(auditWith([suspect({ verdict: 'pending', note: '' })]));
    assert(!pend.valid && pend.errors.some((e) => e.code === 'pending_verdict'),
      `pending 必须被阻断：${JSON.stringify(pend.errors)}`);

    const conf = gateRun(auditWith([suspect({ verdict: 'confirmed', note: '改成 65%（78/120）' })]));
    assert(!conf.valid && conf.errors.some((e) => e.code === 'confirmed_unresolved'),
      `confirmed 必须被 confirmed_unresolved 阻断：${JSON.stringify(conf.errors)}`);
    console.log('  ✓ pending / confirmed → 公共 gate 硬阻断');
  }

  // ④ 人工确认 accepted_with_caveat：公共 gate 一致放行
  {
    const caveat = gateRun(auditWith([suspect({
      verdict: 'accepted_with_caveat',
      decided_by: 'human',
      note: '作者确认保留该口径并标注限定',
    })]));
    assert(caveat.valid === true,
      `人工确认 accepted_with_caveat 必须放行：${JSON.stringify(caveat.errors)}`);
    console.log('  ✓ accepted_with_caveat (human) → 公共 gate 一致放行');
  }

  // ⑤ unverified_summary 引用、no_source 与漏交待孤儿数字均被公共 gate 阻断
  {
    const badSum = gateRun(auditWith([suspect({ evidence: { source_id: 'src-digest', anchor: { kind: 'line', value: '1' } } })]));
    assert(!badSum.valid && badSum.errors.some((e) => e.code === 'summary_cited_as_evidence'),
      `引用 unverified_summary 作证据必须被拦：${JSON.stringify(badSum.errors)}`);

    const badNoSrc = gateRun(auditWith([suspect({ verdict: 'no_source', note: '无来源' })]));
    assert(!badNoSrc.valid && badNoSrc.errors.some((e) => e.code === 'no_source_unresolved'),
      `no_source 必须被 gate 阻断：${JSON.stringify(badNoSrc.errors)}`);

    const orphanDoc = join(temp, 'orphan-bypage.md');
    writeFileSync(orphanDoc, '---\ncontract: planners-doc/2\ndoc: by-page\nproject: OrphanTest\n---\n\n# 一、结论\n\n## 孤儿数字测试\n\n### 正文\n\n样本 120 人，新增预算 9999 元。\n\n> survey.md\n');
    const orphanSurfPath = join(temp, 'orphan-surface.json');
    runOrThrow(['surface', orphanDoc, '--source-index', sourceIndex, '--out', orphanSurfPath]);
    const orphanSurf = JSON.parse(readFileSync(orphanSurfPath, 'utf8'));
    const orphanAudit = join(temp, 'orphan-audit.json');
    writeFileSync(orphanAudit, JSON.stringify({
      contract_version: 'fact-audit/1.1.0',
      artifact: { path: orphanDoc, sha256: sha(readFileSync(orphanDoc)) },
      surface: { path: orphanSurfPath, sha256: orphanSurf.surface_sha256, unmatched_count: orphanSurf.unmatched_in_sources.length },
      source_index: { path: sourceIndex, index_sha256: srcIdxDoc.index_sha256, read_at: '2026-12-07' },
      checker: 'evals/fact-audit/run.mjs',
      blind_spots: [],
      suspects: [],
    }, null, 2));
    const orphanRes = gateRun(orphanAudit);
    assert(!orphanRes.valid && orphanRes.errors.some((e) => e.code === 'unmatched_number_unaccounted'),
      `漏交待孤儿数字 9999 必须被公共 gate 阻断：${JSON.stringify(orphanRes.errors)}`);
    console.log('  ✓ 1.1.0 门禁：unverified_summary 引用、no_source 与漏交待孤儿数字均阻断');
  }

  // ⑥ 统一标准原始字节 SHA-256 口径：任何磁盘字节变动（包括插入历史注释锚点或改字）立刻触发 artifact_changed
  {
    const auditPath = auditWith([suspect({})]);
    writeFileSync(copy, copyCleanText.replace('样本 120 人，愿意复购 78 人，占比 65%。', '样本 120 人，愿意复购 78 人，占比 65%。 <!-- b:123abc -->'));
    const anchoredRes = gateRun(auditPath);
    assert(!anchoredRes.valid && anchoredRes.errors.some((e) => e.code === 'artifact_changed'),
      `纯净文档时代统一使用标准原始字节 SHA-256，插入注释锚点必须触发 artifact_changed：${JSON.stringify(anchoredRes.errors)}`);

    writeFileSync(copy, copyCleanText.replace('占比 65%', '占比 70%'));
    const modifiedRes = gateRun(auditPath);
    assert(!modifiedRes.valid && modifiedRes.errors.some((e) => e.code === 'artifact_changed'),
      `修改正文实质内容必须触发 artifact_changed：${JSON.stringify(modifiedRes.errors)}`);
    console.log('  ✓ 标准原始字节 SHA-256 口径：任何磁盘字节变动均触发 artifact_changed');
  }

  // ⑦ 挂载分析箱 verified_analysis 参与独立事实核查：聚合统计量免孤儿误报 + 上游盲区强制透传
  {
    const analysisDir = join(temp, 'quanti-run');
    const rawDir = join(analysisDir, 'raw');
    mkdirSync(rawDir, { recursive: true });
    writeFileSync(join(rawDir, 'orders.csv'), 'order_id,amount\n1,100\n2,200\n3,300\n');
    const upIdx = join(analysisDir, 'source-index.json');
    runOrThrow(['ledger', 'init', upIdx, '--source-root', 'raw']);
    runOrThrow([
      'ledger', 'register', upIdx,
      '--id', 'src-orders',
      '--path', 'orders.csv',
      '--kind', 'workbook',
      '--role', '原始订单表',
      '--provenance', 'source',
      '--coverage', 'sampled',
      '--read-scope', 'Q1-Q3 线上订单',
      '--gap-scope', 'Q4 线下门店订单缺失',
      '--reason', '门店系统尚未导出',
      '--impact', '全年全渠道均值可能偏高',
      '--stamp',
    ]);
    writeFileSync(join(analysisDir, 'report.md'), '# 定量留存报告\n核心留存中位数 42.7%。\n');
    writeFileSync(join(analysisDir, 'analysis-results.json'), JSON.stringify({
      metrics: [{ id: 'retention_median', value: 0.427, unit: 'ratio' }],
    }, null, 2));
    writeFileSync(join(analysisDir, 'verified-analysis.json'), JSON.stringify({
      source_id: 'va-quanti-retention',
      report_path: 'report.md',
      source_index: 'source-index.json',
      method: 'planners-quanti-box/v3',
      role: '定量留存分析结果',
      derived_from_sources: ['src-orders'],
      analysis_artifacts: [{ path: 'analysis-results.json', role: 'results' }],
    }, null, 2));

    const vaProjectDir = join(temp, 'va-project');
    mkdirSync(vaProjectDir, { recursive: true });
    const vaSourceIdx = join(vaProjectDir, 'source-index.json');
    runOrThrow(['ledger', 'init', vaSourceIdx, '--source-root', '.']);
    runOrThrow(['ledger', 'import-analysis', vaSourceIdx, '--from-analysis', analysisDir, '--stamp', '--strict-files']);
    const vaIdxDoc = JSON.parse(readFileSync(vaSourceIdx, 'utf8'));
    assert(vaIdxDoc.contract_version === 'source-index/3.0.0', '导入后的来源台账应为 source-index/3.0.0');
    assert(vaIdxDoc.sources.find((s) => s.source_id === 'va-quanti-retention')?.provenance === 'verified_derived',
      '导入的 verified_analysis 血统等级必须为 verified_derived');

    const vaCopy = join(vaProjectDir, 'by-page.md');
    writeFileSync(vaCopy, [
      '---',
      'contract: planners-doc/2',
      'doc: by-page',
      'project: VerifiedAnalysisGate',
      '---',
      '',
      '# 一、复购诊断',
      '',
      '## 核心留存中位数达到 42.7%',
      '',
      '### 正文',
      '',
      '定量分析显示核心留存中位数达到 42.7%。',
      '',
      '> 定量留存分析结果（va-quanti-retention）。',
      '',
    ].join('\n'));
    const vaSurfPath = join(vaProjectDir, 'surface.json');
    runOrThrow(['surface', vaCopy, '--source-index', vaSourceIdx, '--out', vaSurfPath]);
    const vaSurfDoc = JSON.parse(readFileSync(vaSurfPath, 'utf8'));
    assert(vaSurfDoc.unmatched_in_sources.length === 0,
      `verified_analysis 结构化指标 42.7% 不应误报为孤儿数字，实际：${JSON.stringify(vaSurfDoc.unmatched_in_sources)}`);

    // Missing inherited blind_spots must be blocked by gate
    const vaAuditMissingSpot = join(vaProjectDir, 'fact-audit-missing-spot.json');
    writeFileSync(vaAuditMissingSpot, JSON.stringify({
      contract_version: 'fact-audit/1.1.0',
      artifact: { path: 'by-page.md', sha256: sha(readFileSync(vaCopy)) },
      surface: { path: 'surface.json', sha256: vaSurfDoc.surface_sha256, unmatched_count: 0 },
      source_index: { path: 'source-index.json', index_sha256: vaIdxDoc.index_sha256, read_at: '2026-12-07' },
      checker: 'evals/fact-audit/run.mjs',
      blind_spots: [],
      suspects: [],
    }, null, 2));
    const missingSpotRes = gateRun(vaAuditMissingSpot);
    assert(!missingSpotRes.valid && missingSpotRes.errors.some((e) => e.code === 'blind_spot_not_carried'),
      `漏抄 verified_analysis 继承盲区必须被 gate 阻断：${JSON.stringify(missingSpotRes.errors)}`);

    // Carrying inherited blind_spots passes gate
    const vaAuditOk = join(vaProjectDir, 'fact-audit.json');
    writeFileSync(vaAuditOk, JSON.stringify({
      contract_version: 'fact-audit/1.1.0',
      artifact: { path: 'by-page.md', sha256: sha(readFileSync(vaCopy)) },
      surface: { path: 'surface.json', sha256: vaSurfDoc.surface_sha256, unmatched_count: 0 },
      source_index: { path: 'source-index.json', index_sha256: vaIdxDoc.index_sha256, read_at: '2026-12-07' },
      checker: 'evals/fact-audit/run.mjs',
      blind_spots: vaIdxDoc.blind_spots,
      suspects: [],
    }, null, 2));
    const okVaRes = gateRun(vaAuditOk);
    assert(okVaRes.valid === true, `完整继承 verified_analysis 盲区后 gate 必须放行：${JSON.stringify(okVaRes.errors)}`);
    console.log('  ✓ verified_analysis 端到端：统计量免孤儿误报 + 继承盲区硬门禁通过');
  }

  // ⑧ 适配器只解析 planners-fact-check（不含已退役 planners-source-index）
  {
    const pub = spawnSync(process.execPath, [
      join(root, 'scripts', 'lib', 'planners-modules.mjs'), '--check',
    ], { encoding: 'utf8' });
    assert(pub.stdout.includes('✓ planners-fact-check →') && !pub.stdout.includes('planners-source-index'),
      `适配器必须解析 planners-fact-check 且不列 planners-source-index：\n${pub.stdout}`);
    console.log('  ✓ 适配器解析到 planners-fact-check（不含 planners-source-index）');
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}

pass('事实核查接缝：直调 fact-check.mjs gate、严格 1.1.0、原始字节 SHA-256、accepted_with_caveat 与 verified_analysis 全通过');

#!/usr/bin/env node
/**
 * 事实核查接缝回归（planners-fact-check v4.0）：
 *   · source-index/4.0.0 建账、登记与 ledger extract 二进制伴生核查底稿（audit_companion）抽取与缓存复用；
 *   · surface（fact-surface/2.0.0）消费抽取后的 audit_companion、排除 unverified_summary、屏蔽行内 Mermaid 围栏；
 *   · audit init 脚手架、audit 草稿校验与 gate 硬门禁（fact-audit/2.0.0：findings[] + orphan_notes[]）；
 *   · 彻底退役 fact-audit/1.0.0 与 1.1.0；
 *   · 原始字节 SHA-256 篡改检测（含插入历史锚点或改字）与 surface.json 篡改检测；
 *   · unverified_summary 引用拦截、漏交待孤儿数字拦截与人工 accepted_with_caveat 放行；
 *   · verified_analysis 端到端继承（source-index/4.0.0 + 结构化指标免孤儿 + 上游盲区硬门禁）。
 *
 * 用法：node evals/fact-audit/run.mjs
 */
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assert, jsonOutput, pass } from '../lib/assert.mjs';
import { moduleScript } from '../../scripts/lib/planners-modules.mjs';

const root = resolve(import.meta.dirname, '..', '..');
assert(!existsSync(join(root, 'scripts', 'validate-fact-audit.mjs')),
  '已退役门禁包装脚本 scripts/validate-fact-audit.mjs 不得残留');
assert(!existsSync(join(root, 'scripts', 'prepare-audit-sources.mjs')),
  '已退役重复抽取脚本 scripts/prepare-audit-sources.mjs 不得残留（已交由 planners-fact-check ledger extract）');

const checkScript = join(root, 'scripts', 'check.mjs');
const factCheckCli = moduleScript('planners-fact-check', 'scripts/fact-check.mjs');
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

const temp = mkdtempSync(join(tmpdir(), 'planners-bypage-fact-v4-'));
try {
  const sourceDir = join(temp, 'sources');
  const stubBinDir = join(temp, 'bin');
  mkdirSync(sourceDir, { recursive: true });
  mkdirSync(stubBinDir, { recursive: true });

  // 确定性 pdftotext 桩：零外部工具依赖，完整覆盖 ledger extract -layout 分页包裹与 companion 写入
  const stubPdfToText = join(stubBinDir, 'pdftotext');
  writeFileSync(
    stubPdfToText,
    [
      '#!/bin/sh',
      'if [ "$1" != "-layout" ] || [ "$3" != "-" ]; then',
      '  echo "unexpected pdftotext args: $*" >&2',
      '  exit 9',
      'fi',
      "printf '样本 120 人，愿意复购 78 人。\\fBOM 2.8–3.5 元。\\n'",
    ].join('\n') + '\n',
    'utf8',
  );
  chmodSync(stubPdfToText, 0o755);
  const extractEnv = { ...process.env, PATH: `${stubBinDir}:${process.env.PATH || ''}` };

  // 二进制 PDF 头（带 NUL 字节，未抽取 audit_companion 前会被 surface 判定为 binary_without_audit_companion）
  const fakePdfBytes = Buffer.concat([
    Buffer.from('%PDF-1.4\n'),
    Buffer.from([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a, 0x00, 0x00]),
    Buffer.from('binary-pdf-payload\n%%EOF\n'),
  ]);
  writeFileSync(join(sourceDir, 'survey.pdf'), fakePdfBytes);
  writeFileSync(join(sourceDir, 'digest.md'), '二手摘要称复购 90%。\n', 'utf8');

  const runFactCheck = (args, { env = process.env, allowFailure = false } = {}) => {
    const res = spawnSync(process.execPath, [factCheckCli, ...args], {
      encoding: 'utf8',
      env,
      maxBuffer: 16 * 1024 * 1024,
    });
    if (!allowFailure && res.status !== 0) {
      throw new Error(`fact-check.mjs ${args.join(' ')} 失败（exit ${res.status}）:\nstdout: ${res.stdout}\nstderr: ${res.stderr}`);
    }
    return res;
  };
  const runAudit = (auditPath, extra = []) => {
    const res = runFactCheck(['audit', auditPath, ...extra], { allowFailure: true });
    return { status: res.status, json: jsonOutput(res), stderr: res.stderr };
  };
  const runGate = (auditPath, extra = []) => {
    const res = runFactCheck(['gate', auditPath, ...extra], { allowFailure: true });
    return { status: res.status, json: jsonOutput(res), stderr: res.stderr };
  };

  // ① source-index/4.0.0 建账、登记与 ledger extract 伴生核查底稿抽取 + 缓存复用
  const sourceIndex = join(temp, 'source-index.json');
  runFactCheck(['ledger', 'init', sourceIndex, '--source-root', 'sources']);
  runFactCheck(['ledger', 'register', sourceIndex, '--id', 'src-survey', '--path', 'survey.pdf', '--provenance', 'source']);
  runFactCheck(['ledger', 'register', sourceIndex, '--id', 'src-digest', '--path', 'digest.md', '--provenance', 'unverified_summary', '--stamp']);

  const extractFirst = jsonOutput(runFactCheck(['ledger', 'extract', sourceIndex, '--stamp'], { env: extractEnv }));
  assert(
    extractFirst.ok === true
    && extractFirst.contract_version === 'source-index/4.0.0'
    && extractFirst.extracted === 1
    && extractFirst.reused === 0
    && extractFirst.changed === true,
    `ledger extract 首次应抽取 1 份 PDF 伴生稿并盖章：${JSON.stringify(extractFirst)}`,
  );

  const srcIdxDoc = JSON.parse(readFileSync(sourceIndex, 'utf8'));
  assert(srcIdxDoc.contract_version === 'source-index/4.0.0', `来源台账版本应为 source-index/4.0.0，实际 ${srcIdxDoc.contract_version}`);
  const surveyEntry = srcIdxDoc.sources.find((s) => s.source_id === 'src-survey');
  assert(
    surveyEntry?.audit_layer?.mode === 'audit_companion'
    && surveyEntry.audit_layer.method === 'pdftotext-layout'
    && surveyEntry.audit_layer.anchor_marks === '=== PAGE n ==='
    && existsSync(join(temp, surveyEntry.audit_layer.path)),
    `src-survey 必须登记有效的 audit_companion 路径与页码锚标记：${JSON.stringify(surveyEntry)}`,
  );
  const companionText = readFileSync(join(temp, surveyEntry.audit_layer.path), 'utf8');
  assert(companionText.includes('=== PAGE 1 ===') && companionText.includes('样本 120 人') && companionText.includes('=== PAGE 2 ==='),
    `audit_companion 内容应包含分页锚标记与原文本：${companionText}`);

  const extractReuse = jsonOutput(runFactCheck(['ledger', 'extract', sourceIndex], { env: extractEnv }));
  assert(
    extractReuse.ok === true
    && extractReuse.extracted === 0
    && extractReuse.reused === 1
    && extractReuse.changed === false
    && extractReuse.index_sha256 === srcIdxDoc.index_sha256,
    `再次运行 ledger extract 应复用未变动伴生稿且保持 index_sha256：${JSON.stringify(extractReuse)}`,
  );
  console.log('  ✓ source-index/4.0.0 + ledger extract 抽取 audit_companion 与缓存复用通过');

  // ② surface（fact-surface/2.0.0）：消费 audit_companion、排除 unverified_summary、屏蔽行内 Mermaid 围栏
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
    '## 复购表现稳定（第 1 期）',
    '',
    '### 正文',
    '',
    '样本 120 人，愿意复购 78 人，占比 65%。',
    '',
    '```mermaid',
    'flowchart LR',
    '  A[样本 120 人] --> B[目标 888 人]',
    '```',
    '',
    '> survey.pdf',
    '',
  ].join('\n');
  writeFileSync(copy, copyCleanText, 'utf8');
  const copyHash = sha(Buffer.from(copyCleanText, 'utf8'));

  const checkCopy = jsonOutput(spawnSync(process.execPath, [checkScript, copy], { encoding: 'utf8' }));
  assert(checkCopy.valid === true, `核查样例 by-page.md 必须通过薄内核 check.mjs：${JSON.stringify(checkCopy.errors)}`);

  const surfacePath = join(temp, 'surface.json');
  runFactCheck(['surface', copy, '--source-index', sourceIndex, '--out', surfacePath]);
  const surfaceDoc = JSON.parse(readFileSync(surfacePath, 'utf8'));
  assert(surfaceDoc.contract_version === 'fact-surface/2.0.0', `surface 应输出 fact-surface/2.0.0，实际 ${surfaceDoc.contract_version}`);
  assert(surfaceDoc.artifact.sha256 === copyHash, 'surface 必须绑定成品原始字节 SHA-256');
  assert(surfaceDoc.source_index.readable_sources.includes('src-survey'),
    `surface 必须通过 audit_companion 读入 src-survey：${JSON.stringify(surfaceDoc.source_index)}`);
  assert(surfaceDoc.source_index.skipped_sources.some((s) => s.source_id === 'src-digest' && s.reason === 'unverified_summary_provenance'),
    `surface 必须跳过 unverified_summary 来源：${JSON.stringify(surfaceDoc.source_index.skipped_sources)}`);

  const orphanSurfaces = surfaceDoc.unmatched_in_sources.map((u) => u.surface);
  assert(!orphanSurfaces.includes('120') && !orphanSurfaces.includes('78'),
    `120 与 78 已在 PDF 伴生稿中出现，不应误报为孤儿：${JSON.stringify(surfaceDoc.unmatched_in_sources)}`);
  assert(!orphanSurfaces.includes('888'),
    `行内 Mermaid 围栏中的数字 888 应被 surface 屏蔽（由独立核查员逐段核读）：${JSON.stringify(surfaceDoc.unmatched_in_sources)}`);
  const uPeriod = surfaceDoc.unmatched_in_sources.find((u) => u.surface === '1');
  const uPct = surfaceDoc.unmatched_in_sources.find((u) => u.surface === '65' && u.unit === 'pct');
  assert(uPeriod && uPct && surfaceDoc.unmatched_in_sources.length === 2,
    `surface 应精确检出 2 个孤儿数字（1 与 65%），实际：${JSON.stringify(surfaceDoc.unmatched_in_sources)}`);
  console.log('  ✓ surface（fact-surface/2.0.0）消费 audit_companion、跳过摘要并屏蔽 Mermaid 围栏');

  // ③ audit init 脚手架 + fact-audit/2.0.0 正常放行（findings[] + orphan_notes[]）
  const scaffoldPath = join(temp, 'fact-audit.json');
  const initReceipt = jsonOutput(runFactCheck([
    'audit', 'init', copy,
    '--source-index', sourceIndex,
    '--surface', surfacePath,
    '--out', scaffoldPath,
    '--checker', 'evals/fact-audit/run.mjs',
  ]));
  assert(
    initReceipt.ok === true
    && initReceipt.command === 'audit-init'
    && initReceipt.contract_version === 'fact-audit/2.0.0'
    && initReceipt.artifact_sha256 === copyHash
    && initReceipt.index_sha256 === srcIdxDoc.index_sha256
    && initReceipt.surface_sha256 === surfaceDoc.surface_sha256
    && initReceipt.unmatched_count === 2,
    `audit init 应生成绑定三处 SHA-256 的 fact-audit/2.0.0 脚手架：${JSON.stringify(initReceipt)}`,
  );

  const scaffold = JSON.parse(readFileSync(scaffoldPath, 'utf8'));
  assert(
    scaffold.contract_version === 'fact-audit/2.0.0'
    && Array.isArray(scaffold.findings) && scaffold.findings.length === 0
    && Array.isArray(scaffold.orphan_notes) && scaffold.orphan_notes.length === 2
    && !('blind_spots' in scaffold)
    && !('suspects' in scaffold),
    `audit init 脚手架结构必须严格遵循 fact-audit/2.0.0：${JSON.stringify(scaffold)}`,
  );

  const reconciledOrphanNotes = [
    {
      surface_id: uPeriod.id,
      surface: uPeriod.surface,
      line: uPeriod.line,
      category: 'non_factual',
      note: '标题中的期次编号，非实证指标',
    },
    {
      surface_id: uPct.id,
      surface: uPct.surface,
      line: uPct.line,
      category: 'derived',
      check: { op: 'pct', numerator: 78, denominator: 120, reported: '65%' },
      evidence: { source_id: 'src-survey', anchor: { kind: 'page', value: '1' } },
      note: '78/120=65%，与 PDF 第 1 页一致',
    },
  ];

  const writeAuditVariant = (name, patch = {}) => {
    const outPath = join(temp, `${name}.json`);
    const doc = {
      ...structuredClone(scaffold),
      findings: [],
      orphan_notes: structuredClone(reconciledOrphanNotes),
      ...patch,
    };
    writeFileSync(outPath, `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
    return outPath;
  };

  const cleanAuditPath = writeAuditVariant('audit-clean');
  const cleanAuditRes = runAudit(cleanAuditPath);
  const cleanGateRes = runGate(cleanAuditPath);
  assert(
    cleanAuditRes.status === 0 && cleanAuditRes.json.valid === true
    && cleanGateRes.status === 0 && cleanGateRes.json.valid === true
    && cleanGateRes.json.findings === 0 && cleanGateRes.json.orphan_notes === 2,
    `全部孤儿交待清零后 audit 与 gate 均须放行：audit=${JSON.stringify(cleanAuditRes)} gate=${JSON.stringify(cleanGateRes)}`,
  );
  console.log('  ✓ audit init → audit & gate（fact-audit/2.0.0：findings[] + orphan_notes[]）放行');

  // ④ 彻底退役 fact-audit/1.0.0 与 1.1.0：audit 与 gate 均硬拒
  for (const legacyVer of ['fact-audit/1.0.0', 'fact-audit/1.1.0']) {
    const legacyPath = writeAuditVariant(`audit-legacy-${legacyVer.replace(/\W+/g, '-')}`, {
      contract_version: legacyVer,
    });
    const legAudit = runAudit(legacyPath);
    const legGate = runGate(legacyPath);
    assert(
      legAudit.status === 1 && legAudit.json.errors.some((e) => e.code === 'retired_fact_audit_contract')
      && legGate.status === 1 && legGate.json.errors.some((e) => e.code === 'retired_fact_audit_contract'),
      `${legacyVer} 必须被 audit 与 gate 双重硬拒：audit=${JSON.stringify(legAudit.json.errors)} gate=${JSON.stringify(legGate.json.errors)}`,
    );
  }
  console.log('  ✓ fact-audit/1.0.0 与 1.1.0 → 彻底退役并被 audit / gate 硬拒');

  // ⑤ 双终态收口：pending / confirmed / no_source 在 audit 草稿阶段合法，在 gate 交付阶段硬阻断
  const makeFinding = (over = {}) => ({
    id: 'f1',
    surface: '样本 120 人，愿意复购 78 人，占比 65%。',
    location: { page: 1, line: 13, section: '正文' },
    kind: 'drifting',
    finding: '原文样本仅限华东一线城市，正文未标注区域限定',
    evidence: { source_id: 'src-survey', anchor: { kind: 'page', value: '1' } },
    verdict: 'confirmed',
    decided_by: 'agent',
    note: '补全「华东一线城市」样本限定后再复核',
    ...over,
  });
  {
    const pendPath = writeAuditVariant('audit-pending', { findings: [makeFinding({ verdict: 'pending', note: '' })] });
    const pendAudit = runAudit(pendPath);
    const pendGate = runGate(pendPath);
    assert(pendAudit.status === 0 && pendAudit.json.warnings.some((w) => w.code === 'pending_in_draft'),
      `pending 在 audit 草稿阶段应告警放行：${JSON.stringify(pendAudit.json)}`);
    assert(pendGate.status === 1 && pendGate.json.errors.some((e) => e.code === 'pending_verdict'),
      `pending 在 gate 必须被 pending_verdict 阻断：${JSON.stringify(pendGate.json.errors)}`);

    const confPath = writeAuditVariant('audit-confirmed', { findings: [makeFinding({ verdict: 'confirmed' })] });
    const confAudit = runAudit(confPath);
    const confGate = runGate(confPath);
    assert(confAudit.status === 0 && confAudit.json.confirmed === 1,
      `confirmed（带修改说明）在 audit 终态 1 应合规返回作者返修：${JSON.stringify(confAudit.json)}`);
    assert(confGate.status === 1 && confGate.json.errors.some((e) => e.code === 'confirmed_unresolved'),
      `confirmed 在 gate 必须被 confirmed_unresolved 阻断：${JSON.stringify(confGate.json.errors)}`);

    const noSrcPath = writeAuditVariant('audit-nosource', {
      findings: [makeFinding({ kind: 'unsourced', verdict: 'no_source', evidence: null, note: '缺少可核查原件' })],
    });
    const noSrcAudit = runAudit(noSrcPath);
    const noSrcGate = runGate(noSrcPath);
    assert(noSrcAudit.status === 0, `no_source 在 audit 阶段应允许回传：${JSON.stringify(noSrcAudit.json)}`);
    assert(noSrcGate.status === 1 && noSrcGate.json.errors.some((e) => e.code === 'no_source_unresolved'),
      `no_source 在 gate 必须被 no_source_unresolved 阻断：${JSON.stringify(noSrcGate.json.errors)}`);
    console.log('  ✓ 双终态：pending / confirmed / no_source 在 audit 允许返修、在 gate 硬阻断');
  }

  // ⑥ 人工确认 accepted_with_caveat 放行（模型擅自裁定则被 caveat_not_human 拦下）
  {
    const humanCaveatPath = writeAuditVariant('audit-caveat-human', {
      findings: [makeFinding({
        verdict: 'accepted_with_caveat',
        decided_by: 'human',
        note: '作者与客户确认保留当前口径，并在口播中补充区域限定',
      })],
    });
    const humanAudit = runAudit(humanCaveatPath);
    const humanGate = runGate(humanCaveatPath);
    assert(humanAudit.status === 0 && humanGate.status === 0 && humanGate.json.valid === true,
      `人工确认 accepted_with_caveat 必须通过 audit 与 gate：audit=${JSON.stringify(humanAudit.json)} gate=${JSON.stringify(humanGate.json)}`);

    const agentCaveatPath = writeAuditVariant('audit-caveat-agent', {
      findings: [makeFinding({
        verdict: 'accepted_with_caveat',
        decided_by: 'agent',
        note: '模型不得擅自接受边界',
      })],
    });
    const agentGate = runGate(agentCaveatPath);
    assert(agentGate.status === 1 && agentGate.json.errors.some((e) => e.code === 'caveat_not_human'),
      `非人工裁定的 accepted_with_caveat 必须被 caveat_not_human 拦下：${JSON.stringify(agentGate.json.errors)}`);
    console.log('  ✓ accepted_with_caveat（human）放行，agent 越权裁定被阻断');
  }

  // ⑦ unverified_summary 引用拦截与漏交待孤儿数字拦截
  {
    const badSummaryPath = writeAuditVariant('audit-bad-summary', {
      orphan_notes: [
        reconciledOrphanNotes[0],
        {
          ...reconciledOrphanNotes[1],
          evidence: { source_id: 'src-digest', anchor: { kind: 'line', value: '1' } },
        },
      ],
    });
    const badSumAudit = runAudit(badSummaryPath);
    const badSumGate = runGate(badSummaryPath);
    assert(
      badSumAudit.status === 1 && badSumAudit.json.errors.some((e) => e.code === 'summary_cited_as_evidence')
      && badSumGate.status === 1 && badSumGate.json.errors.some((e) => e.code === 'summary_cited_as_evidence'),
      `引用 unverified_summary 作证据必须在 audit 与 gate 均触发 summary_cited_as_evidence：${JSON.stringify(badSumGate.json.errors)}`,
    );

    const missingOrphanPath = writeAuditVariant('audit-missing-orphan', {
      orphan_notes: [reconciledOrphanNotes[0]],
    });
    const missingOrphanGate = runGate(missingOrphanPath);
    assert(missingOrphanGate.status === 1 && missingOrphanGate.json.errors.some((e) => e.code === 'unmatched_number_unaccounted'),
      `漏交待孤儿数字 65%（${uPct.id}）必须在 gate 触发 unmatched_number_unaccounted：${JSON.stringify(missingOrphanGate.json.errors)}`);
    console.log('  ✓ unverified_summary 引用与漏交待孤儿数字均被硬阻断');
  }

  // ⑧ 原始字节 SHA-256 篡改检测（插入私有锚点 / 改字）与 surface.json 篡改检测
  {
    writeFileSync(copy, copyCleanText.replace('占比 65%。', '占比 65%。 <!-- b:123abc -->'), 'utf8');
    const anchoredRes = runGate(cleanAuditPath);
    assert(anchoredRes.status === 1 && anchoredRes.json.errors.some((e) => e.code === 'artifact_changed'),
      `插入历史锚点改动磁盘字节必须触发 artifact_changed：${JSON.stringify(anchoredRes.json.errors)}`);

    writeFileSync(copy, copyCleanText.replace('占比 65%', '占比 70%'), 'utf8');
    const mutatedRes = runGate(cleanAuditPath);
    assert(mutatedRes.status === 1 && mutatedRes.json.errors.some((e) => e.code === 'artifact_changed'),
      `修改正文数字必须触发 artifact_changed：${JSON.stringify(mutatedRes.json.errors)}`);

    // 恢复原稿并验证篡改 surface.json 内容触发 surface_sha256_mismatch
    writeFileSync(copy, copyCleanText, 'utf8');
    const tamperedSurfPath = join(temp, 'surface-tampered.json');
    const tamperedSurf = structuredClone(surfaceDoc);
    tamperedSurf.unmatched_in_sources = [];
    writeFileSync(tamperedSurfPath, `${JSON.stringify(tamperedSurf, null, 2)}\n`, 'utf8');
    const tamperedGate = runGate(cleanAuditPath, ['--surface', tamperedSurfPath]);
    assert(tamperedGate.status === 1 && tamperedGate.json.errors.some((e) => e.code === 'surface_sha256_mismatch'),
      `篡改 surface.json 清空孤儿清单必须触发 surface_sha256_mismatch：${JSON.stringify(tamperedGate.json.errors)}`);
    console.log('  ✓ 原始字节 SHA-256 与 surface.json 篡改检测通过');
  }

  // ⑨ verified_analysis 端到端继承（source-index/4.0.0 + 结构化指标免孤儿 + 上游盲区硬门禁）
  {
    const analysisDir = join(temp, 'quanti-run');
    const rawDir = join(analysisDir, 'raw');
    mkdirSync(rawDir, { recursive: true });
    writeFileSync(join(rawDir, 'orders.csv'), 'order_id,amount\n1,100\n2,200\n3,300\n', 'utf8');
    const upIdx = join(analysisDir, 'source-index.json');
    runFactCheck(['ledger', 'init', upIdx, '--source-root', 'raw']);
    runFactCheck([
      'ledger', 'register', upIdx,
      '--id', 'src-orders',
      '--path', 'orders.csv',
      '--provenance', 'source',
      '--coverage', 'sampled',
      '--read-scope', 'Q1-Q3 线上订单',
      '--gap-scope', 'Q4 线下门店订单缺失',
      '--reason', '门店系统尚未导出',
      '--impact', '全年全渠道均值可能偏高',
      '--stamp',
    ]);
    writeFileSync(join(analysisDir, 'report.md'), '# 定量留存报告\n\n核心留存中位数 42.7%。\n', 'utf8');
    writeFileSync(join(analysisDir, 'analysis-results.json'), JSON.stringify({
      metrics: [{ id: 'retention_median', value: 0.427, unit: 'ratio' }],
    }, null, 2));
    writeFileSync(join(analysisDir, 'verified-analysis.json'), JSON.stringify({
      contract_version: 'verified-analysis/1.0.0',
      source_id: 'va-quanti-retention',
      report_path: 'report.md',
      source_index: 'source-index.json',
      method: 'planners-quanti-box/v4',
      role: '定量留存分析结果',
      derived_from_sources: ['src-orders'],
      artifacts: [{ path: 'analysis-results.json', role: 'results' }],
    }, null, 2));

    const vaProjectDir = join(temp, 'va-project');
    mkdirSync(vaProjectDir, { recursive: true });
    const vaSourceIdx = join(vaProjectDir, 'source-index.json');
    runFactCheck(['ledger', 'init', vaSourceIdx, '--source-root', '.']);
    runFactCheck(['ledger', 'import-analysis', vaSourceIdx, '--from-analysis', analysisDir, '--stamp', '--strict-files']);
    const vaIdxDoc = JSON.parse(readFileSync(vaSourceIdx, 'utf8'));
    assert(vaIdxDoc.contract_version === 'source-index/4.0.0',
      `导入后的来源台账应为 source-index/4.0.0，实际 ${vaIdxDoc.contract_version}`);
    const vaEntry = vaIdxDoc.sources.find((s) => s.source_id === 'va-quanti-retention');
    assert(
      vaEntry?.provenance === 'verified_derived'
      && vaEntry?.audit_layer?.mode === 'verified_analysis'
      && vaIdxDoc.blind_spots.some((b) => b.gap_scope === 'Q4 线下门店订单缺失'),
      `导入 verified_analysis 必须继承 verified_derived 血统与上游盲区：${JSON.stringify(vaIdxDoc)}`,
    );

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
    ].join('\n'), 'utf8');
    const vaSurfPath = join(vaProjectDir, 'surface.json');
    runFactCheck(['surface', vaCopy, '--source-index', vaSourceIdx, '--out', vaSurfPath]);
    const vaSurfDoc = JSON.parse(readFileSync(vaSurfPath, 'utf8'));
    assert(vaSurfDoc.contract_version === 'fact-surface/2.0.0' && vaSurfDoc.unmatched_in_sources.length === 0,
      `verified_analysis 结构化指标 42.7% 不应误报为孤儿数字：${JSON.stringify(vaSurfDoc.unmatched_in_sources)}`);

    const vaAuditPath = join(vaProjectDir, 'fact-audit.json');
    runFactCheck([
      'audit', 'init', vaCopy,
      '--source-index', vaSourceIdx,
      '--surface', vaSurfPath,
      '--out', vaAuditPath,
      '--checker', 'evals/fact-audit/run.mjs',
    ]);
    const vaGateOk = runGate(vaAuditPath);
    assert(vaGateOk.status === 0 && vaGateOk.json.valid === true,
      `完整继承 verified_analysis 盲区后 gate 必须放行：${JSON.stringify(vaGateOk.json.errors)}`);

    // 丢弃下游 source-index.json 中继承的上游盲区时，gate 内部 validateSourceIndexDoc() 必须硬阻断
    const droppedIdxPath = join(vaProjectDir, 'source-index-dropped-bs.json');
    writeFileSync(droppedIdxPath, JSON.stringify({ ...vaIdxDoc, blind_spots: [] }, null, 2), 'utf8');
    const droppedAuditPath = join(vaProjectDir, 'fact-audit-dropped-bs.json');
    const droppedAuditDoc = JSON.parse(readFileSync(vaAuditPath, 'utf8'));
    droppedAuditDoc.source_index.path = 'source-index-dropped-bs.json';
    writeFileSync(droppedAuditPath, JSON.stringify(droppedAuditDoc, null, 2), 'utf8');
    const droppedGate = runGate(droppedAuditPath);
    assert(
      droppedGate.status === 1
      && droppedGate.json.errors.some((e) => e.code === 'source_index_invalid' && e.message.includes('verified_analysis_blind_spot_missing')),
      `丢弃 verified_analysis 继承盲区必须被 gate 阻断：${JSON.stringify(droppedGate.json.errors)}`,
    );
    console.log('  ✓ verified_analysis 端到端：4.0.0 血统继承 + 统计量免孤儿 + 丢弃盲区硬阻断通过');
  }

  // ⑩ 适配器解析检查（仅含 planners-fact-check 与 planners-note，不含已退役模块）
  {
    const pub = spawnSync(process.execPath, [
      join(root, 'scripts', 'lib', 'planners-modules.mjs'), '--check',
    ], { encoding: 'utf8' });
    assert(
      pub.status === 0
      && pub.stdout.includes('✓ planners-fact-check →')
      && pub.stdout.includes('✓ planners-note →')
      && !pub.stdout.includes('planners-source-index')
      && !pub.stdout.includes('planners-review-core'),
      `适配器必须解析 planners-fact-check 与 planners-note 且不列退役模块：\n${pub.stdout}`,
    );
    console.log('  ✓ 适配器解析到 planners-fact-check 与 planners-note（零已退役模块）');
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}

pass('事实核查接缝（v4.0）：source-index/4.0.0、ledger extract、fact-surface/2.0.0、audit init/audit/gate（fact-audit/2.0.0）、原始字节防篡改、accepted_with_caveat 与 verified_analysis 继承全通过');

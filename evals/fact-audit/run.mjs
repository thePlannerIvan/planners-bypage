#!/usr/bin/env node
/**
 * 事实核查接缝回归：bypage 已退役自建事实审计包装脚本，直接调用公共底座
 * `planners-fact-check/scripts/validate-fact-audit.mjs --gate`（支持纯净文本指纹与
 * `accepted_with_caveat` 人工确认放行）。
 *
 * 用法：node evals/fact-audit/run.mjs
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assert, jsonOutput, pass } from '../lib/assert.mjs';
import { moduleScript } from '../../scripts/lib/planners-modules.mjs';

const root = resolve(import.meta.dirname, '..', '..');
assert(!existsSync(join(root, 'scripts', 'validate-fact-audit.mjs')),
  '已退役门禁矛盾的包装脚本 scripts/validate-fact-audit.mjs');

const gateCli = moduleScript('planners-fact-check', 'scripts/validate-fact-audit.mjs');
const srcCli = moduleScript('planners-fact-check', 'scripts/source-index.mjs');
const enumCli = moduleScript('planners-fact-check', 'scripts/enumerate-surface.mjs');
const sha = (b) => createHash('sha256').update(b).digest('hex');

const temp = mkdtempSync(join(tmpdir(), 'planners-bypage-seam-'));
try {
  const sourceDir = join(temp, 'sources');
  mkdirSync(sourceDir, { recursive: true });
  writeFileSync(join(sourceDir, 'survey.md'), '样本 120 人，愿意复购 78 人，占比 65%。\nBOM 2.8–3.5 元。\n');
  writeFileSync(join(sourceDir, 'digest.md'), '二手摘要称复购 90%。\n');

  const sourceIndex = join(temp, 'source-index.json');
  const runOrThrow = (script, args) => {
    const res = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
    if (res.status !== 0) throw new Error(`${script} failed: ${res.stdout}\n${res.stderr}`);
    return res;
  };
  runOrThrow(srcCli, ['init', sourceIndex, '--source-root', 'sources']);
  runOrThrow(srcCli, ['register', sourceIndex, '--id', 'src-survey', '--path', 'survey.md', '--kind', 'document', '--role', '一手调研', '--provenance', 'primary']);
  runOrThrow(srcCli, ['register', sourceIndex, '--id', 'src-digest', '--path', 'digest.md', '--kind', 'document', '--role', '二手摘要', '--provenance', 'summary', '--stamp']);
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
  runOrThrow(enumCli, [copy, '--source-index', sourceIndex, '--out', surfacePath]);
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
      source_index: { path: sourceIndex, index_sha256: srcIdxDoc.index_sha256, read_at: '2026-11-24' },
      checker: 'evals/fact-audit/run.mjs',
      checked_at: '2026-11-24',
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
    [gateCli, audit, '--gate', ...extra],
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

  // ① 全部核过（fact-audit/1.1.0）：直接过公共 --gate
  {
    const r = gateRun(auditWith([suspect({})]));
    assert(r.valid === true, `全正确应通过 --gate：${JSON.stringify(r)}`);
    console.log('  ✓ 全部核过（fact-audit/1.1.0）→ 公共 --gate 放行');
  }

  // ② 未裁定（pending）与已确认错误（confirmed）：公共 --gate 硬阻断
  {
    const pend = gateRun(auditWith([suspect({ verdict: 'pending', note: '' })]));
    assert(!pend.valid && pend.errors.some((e) => e.code === 'pending_verdict'),
      `pending 必须被阻断：${JSON.stringify(pend.errors)}`);

    const conf = gateRun(auditWith([suspect({ verdict: 'confirmed', note: '改成 65%（78/120）' })]));
    assert(!conf.valid && conf.errors.some((e) => e.code === 'confirmed_unresolved'),
      `confirmed 必须被 confirmed_unresolved 阻断：${JSON.stringify(conf.errors)}`);
    console.log('  ✓ pending / confirmed → 公共 --gate 硬阻断');
  }

  // ③ 人工确认 accepted_with_caveat：公共 --gate 一致放行（不再被旧 wrapper 反向拦截）
  {
    const caveat = gateRun(auditWith([suspect({
      verdict: 'accepted_with_caveat',
      decided_by: 'human',
      note: '作者确认保留该口径并标注限定',
    })]));
    assert(caveat.valid === true,
      `人工确认 accepted_with_caveat 必须放行：${JSON.stringify(caveat.errors)}`);
    console.log('  ✓ accepted_with_caveat (human) → 公共 --gate 一致放行');
  }

  // ④ summary 引用、no_source 与漏交待孤儿数字均被公共 --gate 阻断
  {
    const badSum = gateRun(auditWith([suspect({ evidence: { source_id: 'src-digest', anchor: { kind: 'line', value: '1' } } })]));
    assert(!badSum.valid && badSum.errors.some((e) => e.code === 'summary_cited_as_evidence'),
      `引用 summary 作证据必须被拦：${JSON.stringify(badSum.errors)}`);

    const badNoSrc = gateRun(auditWith([suspect({ verdict: 'no_source', note: '无来源' })]));
    assert(!badNoSrc.valid && badNoSrc.errors.some((e) => e.code === 'no_source_unresolved'),
      `no_source 必须被 --gate 阻断：${JSON.stringify(badNoSrc.errors)}`);

    const orphanDoc = join(temp, 'orphan-bypage.md');
    writeFileSync(orphanDoc, '---\ncontract: planners-doc/2\ndoc: by-page\nproject: OrphanTest\n---\n\n# 一、结论\n\n## 孤儿数字测试\n\n### 正文\n\n样本 120 人，新增预算 9999 元。\n\n> survey.md\n');
    const orphanSurfPath = join(temp, 'orphan-surface.json');
    runOrThrow(enumCli, [orphanDoc, '--source-index', sourceIndex, '--out', orphanSurfPath]);
    const orphanSurf = JSON.parse(readFileSync(orphanSurfPath, 'utf8'));
    const orphanAudit = join(temp, 'orphan-audit.json');
    writeFileSync(orphanAudit, JSON.stringify({
      contract_version: 'fact-audit/1.1.0',
      artifact: { path: orphanDoc, sha256: sha(readFileSync(orphanDoc)) },
      surface: { path: orphanSurfPath, sha256: orphanSurf.surface_sha256, unmatched_count: orphanSurf.unmatched_in_sources.length },
      source_index: { path: sourceIndex, index_sha256: srcIdxDoc.index_sha256, read_at: '2026-11-24' },
      checker: 'evals/fact-audit/run.mjs',
      blind_spots: [],
      suspects: [],
    }, null, 2));
    const orphanRes = gateRun(orphanAudit);
    assert(!orphanRes.valid && orphanRes.errors.some((e) => e.code === 'unmatched_number_unaccounted'),
      `漏交待孤儿数字 9999 必须被公共 --gate 阻断：${JSON.stringify(orphanRes.errors)}`);
    console.log('  ✓ 1.1.0 护栏：summary 引用、no_source 与漏交待孤儿数字均阻断');
  }

  // ⑤ 纯净文本指纹口径：工作台补写入 <!-- b:... --> 块锚点不误报篡改，改实质正文立刻失效
  {
    const auditPath = auditWith([suspect({})]);
    writeFileSync(copy, copyCleanText.replace('样本 120 人，愿意复购 78 人，占比 65%。', '样本 120 人，愿意复购 78 人，占比 65%。 <!-- b:123abc -->'));
    const anchoredRes = gateRun(auditPath);
    assert(anchoredRes.valid === true, `仅添加块锚点不应触发 artifact_changed：${JSON.stringify(anchoredRes.errors)}`);

    writeFileSync(copy, copyCleanText.replace('占比 65%', '占比 70%'));
    const modifiedRes = gateRun(auditPath);
    assert(!modifiedRes.valid && modifiedRes.errors.some((e) => e.code === 'artifact_changed'),
      `修改正文实质内容必须触发 artifact_changed：${JSON.stringify(modifiedRes.errors)}`);
    console.log('  ✓ 纯净指纹口径：块锚点增删不误报，正文实质改写触发 artifact_changed');
  }

  // ⑥ 适配器只解析 planners-fact-check（不含已退役 planners-source-index）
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

pass('事实核查接缝：直调公共 --gate、accepted_with_caveat 放行、1.1.0 全护栏与纯净文本指纹一致性通过');

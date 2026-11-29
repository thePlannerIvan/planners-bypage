#!/usr/bin/env node
/**
 * 事实核查接缝的回归：bypage 侧不做核查，只把公共底座 planners-fact-check 的结论
 * （fact-audit/1.1.0，兼容 1.0.0 过渡）结合 `##` 页码与文稿字节哈希暴露给审阅与交付门。
 *
 * 用法：node evals/fact-audit/run.mjs
 */
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assert, jsonOutput, pass } from '../lib/assert.mjs';
import { moduleScript } from '../../scripts/lib/planners-modules.mjs';

const root = resolve(import.meta.dirname, '..', '..');
const seam = join(root, 'scripts/validate-fact-audit.mjs');
const srcCli = moduleScript('planners-fact-check', 'scripts/source-index.mjs');
const enumCli = moduleScript('planners-fact-check', 'scripts/enumerate-surface.mjs');
const sha = (b) => createHash('sha256').update(b).digest('hex');

const temp = mkdtempSync(join(tmpdir(), 'planners-bypage-seam-'));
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

const copy = join(temp, 'bypage.md');
writeFileSync(
  copy,
  Array.from({ length: 7 }, (_, index) => `---\ncontract_version: 1.0.0\npage_number: ${index + 1}\n---\n\n样本 120 人，愿意复购 78 人，占比 65%。\n`).join('\n'),
);
const copyHash = sha(readFileSync(copy));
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
const seamRun = (audit, extra = []) => jsonOutput(spawnSync(process.execPath, [seam, '--audit', audit, '--copy', copy, ...extra], { encoding: 'utf8' }));
const suspect = (over) => ({
  id: 's1',
  surface: '占比 65%',
  kind: 'miscalc',
  class: 'derived',
  check: { op: 'pct', numerator: 78, denominator: 120, reported: '65%', recomputed: '65%', agrees: true },
  evidence: { source_id: 'src-survey', anchor: { kind: 'line', value: '1' } },
  verdict: 'correct',
  location: { page: 2, line: 3 },
  finding: '78/120=65%，与来源一致',
  decided_by: 'agent',
  note: '',
  ...over,
});

// ① 全部核过（含 1.1.0 全护栏）：放行，不需要人看
{
  const auditPath = auditWith([suspect({}), suspect({ id: 's2', verdict: 'correct', location: { page: 5 } })]);
  const expectedTotal = JSON.parse(readFileSync(auditPath, 'utf8')).suspects.length;
  const r = seamRun(auditPath);
  assert(r.valid && r.reviewable && !r.requires_human_review, `全正确应放行且不需人工：${JSON.stringify(r)}`);
  assert(r.summary.suspects === expectedTotal && r.summary.correct === expectedTotal, 'summary 要报对条数');
  console.log('  ✓ 全部核过（fact-audit/1.1.0）→ 放行、不需人工');
}

// ② 未裁定：接缝必须把公共件的 pending_verdict 传上来并不放行
{
  const r = seamRun(auditWith([suspect({ verdict: 'pending', note: '' })]));
  assert(!r.reviewable && !r.valid, '未裁定不得放行');
  assert(r.errors.some((e) => e.includes('pending_verdict')), `硬错误必须带公共件的错误码：${JSON.stringify(r.errors)}`);
  console.log('  ✓ 未裁定 → 不放行，且错误码来自公共件');
}

// ③ 判为要改（confirmed）：审阅模式点名那一页；交付门禁以 confirmed_unresolved 拦住
{
  const audit = auditWith([suspect({ verdict: 'confirmed', note: '改成 65%（78/120）' })]);
  const withHuman = seamRun(audit, ['--allow-human-review', 'true']);
  assert(withHuman.valid && withHuman.requires_human_review, `允许人工审阅时应可继续并点名：${JSON.stringify(withHuman)}`);
  assert(withHuman.human_review_required[0].page_number === 2, '点名必须带页码');
  const delivery = seamRun(audit);
  assert(!delivery.valid && delivery.errors.some((e) => e.includes('confirmed_unresolved')),
    `交付路径遇到 confirmed 必须由 confirmed_unresolved 拦住：${JSON.stringify(delivery.errors)}`);
  console.log('  ✓ confirmed → 审阅页点名第 2 页；交付门禁硬阻断');
}

// ④ 带保留接受：必须人看，且页码来自 location.page
{
  const audit = auditWith([suspect({ verdict: 'accepted_with_caveat', decided_by: 'human', note: '作者同意保留', location: { page: 7 } })]);
  const r = seamRun(audit);
  const rHuman = seamRun(audit, ['--allow-human-review', 'true']);
  assert(r.requires_human_review && r.human_review_required[0].page_number === 7 && rHuman.valid, '带保留接受必须在审阅页点名');
  console.log('  ✓ accepted_with_caveat → 点名第 7 页');
}

// ⑤ summary 引用、无来源项与孤儿数字漏交待在 1.1.0 交付门禁必须拦住
{
  const badSum = seamRun(auditWith([suspect({ evidence: { source_id: 'src-digest', anchor: { kind: 'line', value: '1' } } })]));
  assert(!badSum.valid && badSum.errors.some((e) => e.includes('summary_cited_as_evidence')),
    `引用 summary 作证据必须被拦：${JSON.stringify(badSum.errors)}`);
  const badNoSrc = seamRun(auditWith([suspect({ verdict: 'no_source', note: '无来源' })]));
  assert(!badNoSrc.valid && badNoSrc.errors.some((e) => e.includes('no_source_unresolved')),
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
  const orphanRes = jsonOutput(spawnSync(process.execPath, [seam, '--audit', orphanAudit, '--copy', orphanDoc], { encoding: 'utf8' }));
  assert(!orphanRes.valid && orphanRes.errors.some((e) => e.includes('unmatched_number_unaccounted')),
    `漏交待孤儿数字 9999 必须被接缝阻断：${JSON.stringify(orphanRes.errors)}`);
  console.log('  ✓ 1.1.0 护栏透传：summary 引用、no_source 与漏交待孤儿数字均阻断');
}

// ⑥ 审计绑的不是这份稿
{
  const audit = auditWith([], { artifact: { path: copy, sha256: '0'.repeat(64) } });
  const r = seamRun(audit);
  assert(!r.reviewable && r.errors.some((e) => e.includes('绑定的不是这份稿')), `稿对不上必须拦住：${JSON.stringify(r.errors)}`);
  console.log('  ✓ 审计绑的不是这份稿 → 拦住');
}

// ⑦ 契约版本不对
{
  const audit = auditWith([], { contract_version: 'fact-audit/0.9.0' });
  const bad = spawnSync(process.execPath, [seam, '--audit', audit, '--copy', copy], { encoding: 'utf8' });
  assert(bad.status !== 0, '旧版本契约必须拒掉');
  console.log('  ✓ 契约版本不对 → 拒掉');
}

// ⑧ 适配器只解析 planners-fact-check（不再列出已退役 planners-source-index）
{
  const pub = spawnSync(process.execPath, [
    join(root, 'scripts', 'lib', 'planners-modules.mjs'), '--check',
  ], { encoding: 'utf8' });
  assert(pub.stdout.includes('✓ planners-fact-check →') && !pub.stdout.includes('planners-source-index'),
    `适配器必须解析 planners-fact-check 且不列 planners-source-index：\n${pub.stdout}`);
  console.log('  ✓ 适配器解析到 planners-fact-check（不含 planners-source-index）');
}

// ⑨ planners-doc/2 的 by-page：页码来自 `##` 页的顺序，不再有页级 frontmatter。
{
  const docDir = join(temp, 'doc-binding');
  mkdirSync(join(docDir, '.planners'), { recursive: true });
  cpSync(join(root, 'evals', 'fixtures', 'assets'), join(docDir, '.planners', 'assets'), { recursive: true });
  const docPath = join(docDir, '.planners', 'by-page.md');
  writeFileSync(docPath, readFileSync(join(root, 'evals', 'fixtures', 'labbrand-by-page.md')));
  const docHash = sha(readFileSync(docPath));
  const docSurfPath = join(docDir, '.planners', 'surface.json');
  runOrThrow(enumCli, [docPath, '--source-index', sourceIndex, '--out', docSurfPath]);
  const docSurf = JSON.parse(readFileSync(docSurfPath, 'utf8'));

  const auditForDoc = (suspects) => {
    const p = join(docDir, `doc-audit-${Math.random().toString(36).slice(2)}.json`);
    const unmatchedFill = (docSurf.unmatched_in_sources || []).map((u) => ({
      id: u.id, surface: u.surface, kind: 'unsourced', class: 'non_factual',
      verdict: 'correct', decided_by: 'agent', note: '示例稿设定/时间/引用数值',
    }));
    writeFileSync(p, JSON.stringify({
      contract_version: 'fact-audit/1.1.0',
      artifact: { path: docPath, sha256: docHash },
      surface: { path: docSurfPath, sha256: docSurf.surface_sha256, unmatched_count: docSurf.unmatched_in_sources.length },
      source_index: { path: sourceIndex, index_sha256: srcIdxDoc.index_sha256, read_at: '2026-11-24' },
      checker: 'evals/fact-audit/run.mjs',
      blind_spots: [],
      suspects: [...suspects, ...unmatchedFill],
    }, null, 2));
    return p;
  };
  const runForDoc = (audit, extra = []) => jsonOutput(spawnSync(process.execPath,
    [seam, '--audit', audit, '--copy', docPath, ...extra], { encoding: 'utf8' }));

  const third = runForDoc(auditForDoc([suspect({
    id: 'doc-1', surface: 'BOM 2.8–3.5 元', class: 'quoted', check: null, verdict: 'confirmed',
    location: { page: 3, line: 40 }, note: '改成与工程报告一致的区间',
  })]), ['--allow-human-review', 'true']);
  assert(third.valid && third.requires_human_review, `文档版 by-page 的页码要能定位：${JSON.stringify(third)}`);
  assert(third.human_review_required[0].page_number === 3,
    '文档版 by-page 的点名必须来自 ## 页的顺序', JSON.stringify(third.human_review_required));

  const outOfRange = runForDoc(auditForDoc([suspect({
    id: 'doc-2', surface: '不存在的页', class: 'quoted', check: null, verdict: 'confirmed',
    location: { page: 9 }, note: '改成真实页',
  })]), ['--allow-human-review', 'true']);
  assert(outOfRange.errors.some((error) => error.includes('suspect_page_missing')),
    '裁定指向不存在的页必须被拒', JSON.stringify(outOfRange.errors));

  writeFileSync(docPath, `${readFileSync(docPath, 'utf8')}\n<!-- 稿后改动 -->\n`);
  const changed = runForDoc(auditForDoc([]));
  assert(changed.errors.some((error) => error.includes('绑定的不是这份稿')),
    '文档版 by-page 改了之后旧核查必须失效', JSON.stringify(changed.errors));
  console.log('  ✓ planners-doc/2 的 by-page → 页码按 ## 页定位，改稿后旧核查失效');
}

rmSync(temp, { recursive: true, force: true });
pass('事实核查接缝：1.1.0 护栏透传、点名页码、稿绑定、契约版本、文档版 by-page 页码');

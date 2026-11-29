#!/usr/bin/env node
/**
 * 事实核查在 bypage 这一侧的**接缝**：核查规则与四条护栏全权交给公共底座 planners-fact-check，
 * 这里只把公共门禁结果结合 `##` 页码与文稿字节哈希暴露给审阅与交付流程。
 *
 * 用法：
 *   node scripts/validate-fact-audit.mjs --audit <fact-audit.json> --copy <.planners/by-page.md|旧逐页稿> [--surface <surface.json>] [--allow-human-review true]
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { moduleScript } from './lib/planners-modules.mjs';

function argsOf(argv) {
  const out = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key.startsWith('--')) continue;
    const val = argv[index + 1];
    if (val !== undefined && !val.startsWith('--')) {
      out[key] = val;
      index += 1;
    } else {
      out[key] = 'true';
    }
  }
  return out;
}
const emit = (payload, code) => { process.stdout.write(`${JSON.stringify(payload)}\n`); process.exit(code); };

const args = argsOf(process.argv.slice(2));
if (!args['--audit'] || !args['--copy']) {
  emit({ valid: false, error: '用法：--audit <fact-audit.json> --copy <.planners/by-page.md|旧逐页稿> [--surface <surface.json>] [--allow-human-review true]' }, 2);
}
const auditPath = resolve(args['--audit']);
const copyPath = resolve(args['--copy']);
if (!existsSync(auditPath)) emit({ valid: false, error: `事实审计不存在：${auditPath}` }, 2);

let audit;
let checked;
try {
  audit = JSON.parse(readFileSync(auditPath, 'utf8'));
  if (!['fact-audit/1.1.0', 'fact-audit/1.0.0'].includes(audit.contract_version)) {
    throw new Error('fact-audit.json 必须为 fact-audit/1.1.0（或兼容 1.0.0）');
  }
  const cli = moduleScript('planners-fact-check', 'scripts/validate-fact-audit.mjs');
  const gateArgs = [cli, auditPath, '--gate', ...(args['--surface'] ? ['--surface', resolve(args['--surface'])] : [])];
  const run = spawnSync(process.execPath, gateArgs, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  checked = JSON.parse(run.stdout);
} catch (error) {
  emit({ valid: false, error: error.message }, 2);
}

const allowHumanReview = args['--allow-human-review'] === 'true';
const gateErrors = (checked.errors || []).filter((e) => !(allowHumanReview && e.code === 'confirmed_unresolved'));
const errors = gateErrors.map((e) => `[${e.code}] ${e.message}`);

// 这份审计绑的是不是当前这份稿
const copyHash = createHash('sha256').update(readFileSync(copyPath)).digest('hex');
if (audit.artifact?.sha256 !== copyHash) {
  errors.push(`事实审计绑定的不是这份稿（审计绑 ${String(audit.artifact?.sha256 || '').slice(0, 12)}…，当前稿 ${copyHash.slice(0, 12)}…）`);
}

const suspects = audit.suspects || [];
const copyRaw = readFileSync(copyPath, 'utf8');
// 新文档（planners-doc/2）的页号按 `##` 页的顺序；旧逐页稿（页级 frontmatter）继续用旧解析。
const isDocument = /^---\r?\n(?:[^\n]*\r?\n)*?contract:\s*planners-doc\/2\s*\r?\n/.test(copyRaw.slice(0, 500));
let pages;
if (isDocument) {
  try {
    const { parseDocument } = await import(pathToFileURL(
      moduleScript('planners-doc-workbench', 'scripts/lib/doc-blocks.mjs')));
    // 页号按整份文档的交付顺序；`page.index` 只在章节内计数，不能直接拿来当页码。
    pages = parseDocument(copyRaw, { checkImages: false, profile: 'deck' }).pages.map((page, index) => index + 1);
  } catch (error) {
    emit({ valid: false, error: `无法读取 planners-doc/2 的页：${error.message}` }, 2);
  }
} else {
  pages = [...String(copyRaw).replace(/\r\n/g, '\n').matchAll(/^page_number:\s*(\d+)\s*$/gm)].map((m) => Number(m[1]));
}
for (const suspect of suspects) {
  if (['confirmed', 'accepted_with_caveat', 'no_source'].includes(suspect.verdict)
    && !pages.includes(suspect.location?.page)) {
    errors.push(`[suspect_page_missing] ${suspect.id} 必须定位到正式稿中的真实页码`);
  }
}
const pageOf = (s) => (Number.isInteger(s.location?.page) ? Number(s.location.page) : null);
const humanReviewRequired = suspects
  .filter((s) => ['confirmed', 'accepted_with_caveat', 'no_source'].includes(s.verdict))
  .map((s) => ({ id: s.id, page_number: pageOf(s), surface: s.surface, kind: s.kind, verdict: s.verdict, note: s.note || '' }));

const reviewable = errors.length === 0;
const valid = reviewable && (allowHumanReview || humanReviewRequired.length === 0);

emit({
  contract: audit.contract_version,
  valid,
  reviewable,
  requires_human_review: humanReviewRequired.length > 0,
  summary: {
    suspects: suspects.length,
    confirmed: suspects.filter((s) => s.verdict === 'confirmed').length,
    caveat: suspects.filter((s) => s.verdict === 'accepted_with_caveat').length,
    correct: suspects.filter((s) => s.verdict === 'correct').length,
    blind_spots: (audit.blind_spots || []).length,
  },
  errors,
  human_review_required: humanReviewRequired,
}, valid ? 0 : 1);

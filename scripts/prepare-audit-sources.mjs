#!/usr/bin/env node
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
  basename, dirname, extname, join, relative, resolve,
} from 'node:path';
import { spawnSync } from 'node:child_process';
import { moduleScript } from './lib/planners-modules.mjs';

function argsOf(argv) {
  const out = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key.startsWith('--')) continue;
    const value = argv[index + 1];
    if (value && !value.startsWith('--')) {
      out[key] = value;
      index += 1;
    } else out[key] = true;
  }
  return out;
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error?.code === 'ENOENT') throw new Error(`缺少转换工具：${command}`);
  if (result.status !== 0) throw new Error(`${command} 转换失败：${(result.stderr || result.stdout || '').trim()}`);
  return result.stdout;
}

function withPageMarkers(text) {
  const pages = String(text).replace(/\r\n/g, '\n').split('\f');
  while (pages.length && !pages[pages.length - 1].trim()) pages.pop();
  return `${pages.map((page, index) => `=== PAGE ${index + 1} ===\n${page.trimEnd()}`).join('\n\n')}\n`;
}

function pdfText(source) {
  const output = withPageMarkers(run('pdftotext', ['-layout', source, '-']));
  if (!output.replace(/=== PAGE \d+ ===/g, '').trim()) {
    throw new Error(`PDF 没有可用文本层：${source}；请先 OCR，并把 OCR 文本登记为 audit_companion`);
  }
  return { text: output, method: 'pdftotext-layout', anchorMarks: '=== PAGE n ===' };
}

function officeText(source, extension) {
  if (['.docx', '.odt', '.rtf'].includes(extension)) {
    try {
      const text = run('pandoc', [source, '-t', 'plain']);
      if (text.trim()) return { text: `=== DOCUMENT ===\n${text.trimEnd()}\n`, method: 'pandoc-plain', anchorMarks: '=== DOCUMENT ===' };
    } catch (error) {
      if (!String(error.message).includes('缺少转换工具')) throw error;
    }
  }
  const temp = mkdtempSync(join(tmpdir(), 'planners-bypage-audit-'));
  try {
    run('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', temp, source]);
    const pdf = readdirSync(temp).find(file => extname(file).toLowerCase() === '.pdf');
    if (!pdf) throw new Error(`LibreOffice 未生成 PDF：${basename(source)}`);
    const extracted = pdfText(join(temp, pdf));
    return { text: extracted.text, method: 'soffice-pdf+pdftotext-layout', anchorMarks: extracted.anchorMarks };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

const args = argsOf(process.argv.slice(2));
if (!args['--source-index']) throw new Error('用法：prepare-audit-sources.mjs --source-index <source-index.json> [--source-id src-id] [--force]');
const indexPath = resolve(args['--source-index']);
const indexDir = dirname(indexPath);
const index = JSON.parse(readFileSync(indexPath, 'utf8'));
const originalIndex = JSON.stringify(index);
const sourceRoot = resolve(indexDir, index.source_root || '.');
const outputDir = resolve(indexDir, 'audit-sources');
mkdirSync(outputDir, { recursive: true });
const supported = new Set(['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.odt', '.rtf']);
const VALID_PROVENANCE = new Set(['primary', 'secondary', 'press', 'summary']);
const selectedId = args['--source-id'] || null;
const sourceIndexCli = moduleScript('planners-fact-check', 'scripts/source-index.mjs');
const runSourceIndex = (cliArgs, { allowFailure = false } = {}) => {
  const res = spawnSync(process.execPath, [sourceIndexCli, ...cliArgs], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (!allowFailure && res.status !== 0) {
    throw new Error(`source-index CLI failed (${cliArgs[0]}): ${(res.stderr || res.stdout || '').trim()}`);
  }
  return res;
};

if (selectedId && !(index.sources || []).some(source => source.source_id === selectedId)) {
  throw new Error(`source-index 中不存在 ${selectedId}`);
}

const pending = [];
let processed = 0;
let reused = 0;

// 先验证全部选中条目并生成派生文本，确认无错后再通过唯一 CLI 写入 source-index.json
for (const source of index.sources || []) {
  if (selectedId && source.source_id !== selectedId) continue;
  // unread 来源尚未读取，必须在读盘与算哈希前跳过，避免耗时读取大文件
  if (source.coverage?.status === 'unread') continue;
  if (!VALID_PROVENANCE.has(source.provenance)) {
    throw new Error(`来源 ${source.source_id} 缺少合法 provenance（必须是 primary | secondary | press | summary，当前为 ${JSON.stringify(source.provenance ?? null)}）—— 拒绝静默设为 primary`);
  }
  const originPath = source.origin?.path || '';
  const fullPath = resolve(sourceRoot, originPath);
  if (!originPath || !existsSync(fullPath)) throw new Error(`来源文件不存在：${originPath || source.source_id}`);
  const sourceBytes = readFileSync(fullPath);
  const sourceHash = sha256(sourceBytes);
  const hashChanged = source.origin?.sha256 !== sourceHash || source.origin?.bytes !== sourceBytes.length;

  const extension = extname(fullPath).toLowerCase();
  if (!supported.has(extension)) {
    if (hashChanged || index.contract_version !== 'source-index/2.1.0') {
      pending.push({ source, mode: source.audit_layer?.mode || 'source_file', auditLayer: source.audit_layer });
    }
    continue;
  }
  const previousPath = source.audit_layer?.path ? resolve(indexDir, source.audit_layer.path) : null;
  const reusable = !args['--force'] && previousPath && existsSync(previousPath)
    && source.audit_layer.derived_from_sha256 === sourceHash
    && source.audit_layer.sha256 === sha256(readFileSync(previousPath));
  if (reusable) {
    reused += 1;
    if (hashChanged || index.contract_version !== 'source-index/2.1.0') {
      pending.push({ source, mode: 'audit_companion', auditLayer: source.audit_layer });
    }
    continue;
  }
  const extracted = extension === '.pdf' ? pdfText(fullPath) : officeText(fullPath, extension);
  const outputPath = resolve(outputDir, `${source.source_id}.txt`);
  writeFileSync(outputPath, extracted.text);
  pending.push({
    source,
    mode: 'audit_companion',
    auditLayer: {
      mode: 'audit_companion',
      path: relative(indexDir, outputPath).split('\\').join('/'),
      derived_from_sha256: sourceHash,
      method: extracted.method,
      anchor_marks: extracted.anchorMarks || null,
    },
  });
  processed += 1;
}

const changed = pending.length > 0 || index.contract_version !== 'source-index/2.1.0';
for (const { source, mode, auditLayer } of pending) {
  const cov = source.coverage || {};
  const regArgs = [
    'register', indexPath,
    '--id', source.source_id,
    '--path', source.origin.path,
    '--kind', source.kind || 'document',
    '--role', source.role || '',
    '--provenance', source.provenance,
    ...(source.evidence_role ? ['--evidence-role', source.evidence_role] : []),
    '--mode', mode,
    ...(mode !== 'source_file' && auditLayer?.path ? ['--audit-path', auditLayer.path] : []),
    ...(mode !== 'source_file' && auditLayer?.method ? ['--audit-method', auditLayer.method] : []),
    ...(mode !== 'source_file' && auditLayer?.anchor_marks ? ['--anchor-marks', auditLayer.anchor_marks] : []),
    ...(mode !== 'source_file' && auditLayer?.snapshot_sha256 ? ['--snapshot-sha256', auditLayer.snapshot_sha256] : []),
    ...(mode !== 'source_file' && auditLayer?.derived_from_sha256 ? ['--derived-from-sha256', auditLayer.derived_from_sha256] : []),
    '--coverage', cov.status || 'full',
    ...(cov.scope ? ['--scope', cov.scope] : []),
    ...(cov.reason ? ['--reason', cov.reason] : []),
    ...(cov.impact_if_incomplete ? ['--impact', cov.impact_if_incomplete] : []),
    ...(cov.counts ? ['--counts', JSON.stringify(cov.counts)] : []),
    ...(source.analysis_unit !== undefined && source.analysis_unit !== null ? ['--analysis-unit', source.analysis_unit] : []),
    ...(source.anchors !== undefined ? ['--anchors', JSON.stringify(source.anchors)] : []),
    ...(source.conflicts !== undefined ? ['--conflicts', JSON.stringify(source.conflicts)] : []),
    ...(source.notes !== undefined ? ['--notes', source.notes] : []),
  ];
  runSourceIndex(regArgs);
}
if (changed) {
  runSourceIndex(['stamp', indexPath], { allowFailure: true });
}
const refreshed = JSON.parse(readFileSync(indexPath, 'utf8'));
// 提示：仅 partial / sampled 覆盖必须在 blind_spots 里各自有一条（匹配 validate-source-index.mjs）
const needsBlindSpots = (refreshed.sources || [])
  .filter(source => source.coverage && (source.coverage.status === 'partial' || source.coverage.status === 'sampled'))
  .map(source => source.source_id);
process.stdout.write(`${JSON.stringify({ valid: true, processed, reused, changed, needs_blind_spots: needsBlindSpots, source_index: indexPath, audit_sources_dir: outputDir })}\n`);

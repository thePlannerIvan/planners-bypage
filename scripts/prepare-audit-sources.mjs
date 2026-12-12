#!/usr/bin/env node
/**
 * 批量校验来源元数据并并行抽取 PDF / Office 纯文本核查底稿（audit_companion），
 * 保留可继承的分析结果（verified_analysis），最后单次调用 `planners-fact-check/scripts/fact-check.mjs`
 * 的 `ledger register-batch` 与 `ledger stamp`。
 *
 * 用法：node prepare-audit-sources.mjs --source-index <source-index.json> [--source-id <id>] [--force] [--help]
 */
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import {
  createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { moduleScript } from './lib/planners-modules.mjs';

const SUPPORTED_EXTENSIONS = new Set(['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.odt', '.rtf']);
const TEXT_OR_TABLE_EXTENSIONS = new Set([
  '.md', '.markdown', '.txt', '.csv', '.tsv', '.json', '.jsonl', '.yaml', '.yml',
  '.html', '.htm', '.xml', '.xlsx', '.xls', '.ods', '.sql', '.log', '.py', '.js', '.mjs', '.ts',
]);
const TEXT_OR_TABLE_KINDS = new Set(['document', 'workbook', 'table', 'dataset', 'webpage']);
const CURRENT_CONTRACT_VERSION = 'source-index/3.0.0';
const VALID_PROVENANCES = new Set(['source', 'verified_derived', 'unverified_summary']);
const LEGACY_PROVENANCE_SET = new Set(['primary', 'secondary', 'press', 'summary']);
const SAFE_SOURCE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const EXTRACTION_CONCURRENCY = 4;

const HELP_TEXT = `用法：
  node prepare-audit-sources.mjs --source-index <source-index.json> [--source-id <id>] [--force]
  node prepare-audit-sources.mjs --help

参数：
  --source-index <path>   source-index/3.0.0 台账文件路径（写入命令仅接受 source-index/3.0.0 新枚举；旧版 2.1.0 请先迁移）
  --source-id <id>        仅处理指定 source_id
  --force                 强制重新抽取（忽略已有 audit_companion 缓存）
  -h, --help              显示本帮助信息并退出

退出码：
  0  完成并成功盖章
  1  校验、抽取或盖章失败
  2  参数或文件错误
`;

function parseCliArgs(argv) {
  const valueFlags = new Set(['--source-index', '--source-id']);
  const boolFlags = new Set(['--force', '--help', '-h']);
  const flags = {};
  const positionals = [];
  let afterDoubleDash = false;

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!afterDoubleDash && token === '--') {
      afterDoubleDash = true;
      continue;
    }
    if (!afterDoubleDash && token.startsWith('-')) {
      const eq = token.indexOf('=');
      const name = eq >= 0 ? token.slice(0, eq) : token;
      if (boolFlags.has(name)) {
        flags[name] = eq >= 0 ? token.slice(eq + 1) !== 'false' : true;
        continue;
      }
      if (valueFlags.has(name)) {
        if (eq >= 0) {
          flags[name] = token.slice(eq + 1);
        } else {
          const next = argv[i + 1];
          if (next === undefined || next.startsWith('--')) return { ok: false, error: `${name} 缺少参数值` };
          flags[name] = next;
          i += 1;
        }
        continue;
      }
      return { ok: false, error: `未知参数：${token}` };
    }
    positionals.push(token);
  }
  return { ok: true, flags, positionals };
}

function sha256Stream(filePath) {
  return new Promise((resolvePromise, rejectPromise) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', rejectPromise);
    stream.on('end', () => resolvePromise(hash.digest('hex')));
  });
}

function runCommandAsync(command, args) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const stdoutChunks = [];
    const stderrChunks = [];
    child.stdout.on('data', (chunk) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk) => stderrChunks.push(chunk));
    child.on('error', (err) => {
      if (err?.code === 'ENOENT') rejectPromise(new Error(`缺少转换工具：${command}`));
      else rejectPromise(err);
    });
    child.on('close', (code) => {
      const stdout = Buffer.concat(stdoutChunks).toString('utf8');
      const stderr = Buffer.concat(stderrChunks).toString('utf8');
      if (code !== 0) {
        rejectPromise(new Error(`${command} 转换失败：${(stderr || stdout || `exit ${code}`).trim()}`));
        return;
      }
      resolvePromise(stdout);
    });
  });
}

function withPageMarkers(text) {
  const pages = String(text).replace(/\r\n/g, '\n').split('\f');
  while (pages.length && !pages[pages.length - 1].trim()) pages.pop();
  return `${pages.map((page, index) => `=== PAGE ${index + 1} ===\n${page.trimEnd()}`).join('\n\n')}\n`;
}

async function pdfTextAsync(source) {
  const output = withPageMarkers(await runCommandAsync('pdftotext', ['-layout', source, '-']));
  if (!output.replace(/=== PAGE \d+ ===/g, '').trim()) {
    throw new Error(`PDF 没有可用文本层：${source}；请先 OCR，并把 OCR 文本登记为 audit_companion`);
  }
  return { text: output, method: 'pdftotext-layout', anchorMarks: '=== PAGE n ===' };
}

async function officeTextAsync(source, extension) {
  if (['.docx', '.odt', '.rtf'].includes(extension)) {
    try {
      const text = await runCommandAsync('pandoc', [source, '-t', 'plain']);
      if (text.trim()) {
        return { text: `=== DOCUMENT ===\n${text.trimEnd()}\n`, method: 'pandoc-plain', anchorMarks: '=== DOCUMENT ===' };
      }
    } catch (error) {
      if (!String(error.message).includes('缺少转换工具')) throw error;
    }
  }
  const temp = mkdtempSync(join(tmpdir(), 'planners-bypage-audit-'));
  try {
    await runCommandAsync('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', temp, source]);
    const pdf = readdirSync(temp).find((file) => extname(file).toLowerCase() === '.pdf');
    if (!pdf) throw new Error(`LibreOffice 未生成 PDF：${basename(source)}`);
    const extracted = await pdfTextAsync(join(temp, pdf));
    return { text: extracted.text, method: 'soffice-pdf+pdftotext-layout', anchorMarks: extracted.anchorMarks };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function runNext() {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await worker(items[idx], idx);
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => runNext());
  await Promise.all(workers);
  return results;
}

function assertSafeSourceId(sourceId, outputDir) {
  if (typeof sourceId !== 'string' || !SAFE_SOURCE_ID_RE.test(sourceId) || sourceId.includes('..')) {
    throw new Error(`非法 source_id（拒绝路径穿越或特殊字符）：${JSON.stringify(sourceId ?? null)}`);
  }
  const target = resolve(outputDir, `${sourceId}.txt`);
  if (!target.startsWith(outputDir + sep)) {
    throw new Error(`source_id 解析越出输出目录：${sourceId}`);
  }
  return target;
}

function assertWritableContractV3(index) {
  const reasons = [];
  if (index?.contract_version !== CURRENT_CONTRACT_VERSION) {
    reasons.push(`contract_version=${JSON.stringify(index?.contract_version ?? null)}`);
  }
  for (const source of index?.sources || []) {
    if (typeof source?.provenance === 'string' && LEGACY_PROVENANCE_SET.has(source.provenance)) {
      reasons.push(`sources[${source.source_id}].provenance=${source.provenance}`);
    }
    if (Array.isArray(source?.audit_layer?.upstream_provenance)) {
      for (const rawProv of source.audit_layer.upstream_provenance) {
        if (typeof rawProv === 'string' && LEGACY_PROVENANCE_SET.has(rawProv)) {
          reasons.push(`sources[${source.source_id}].audit_layer.upstream_provenance=${rawProv}`);
        }
      }
    }
  }
  if (reasons.length > 0) {
    throw new Error(
      `legacy_ledger_write_forbidden (deprecated_provenance_enum): prepare-audit-sources 仅接受并写出 ${CURRENT_CONTRACT_VERSION} 新枚举（source | verified_derived | unverified_summary），拒绝直接改写旧版台账（${reasons.join('；')}）；只读校验请用 fact-check ledger validate / surface / gate，写入前请先手动迁移至 ${CURRENT_CONTRACT_VERSION}`,
    );
  }
}

function resolveSourceProvenance(source) {
  const isVa = source.audit_layer?.mode === 'verified_analysis';
  const raw = source.provenance;
  if (VALID_PROVENANCES.has(raw)) {
    if (raw === 'verified_derived' && !isVa) {
      throw new Error(
        `来源 ${source.source_id} 的 provenance=verified_derived 仅允许配对 audit_layer.mode=verified_analysis 使用`,
      );
    }
    if (isVa && raw === 'source') {
      throw new Error(
        `来源 ${source.source_id} 的 mode=verified_analysis 严禁声明 provenance=source，仅允许 verified_derived 或 unverified_summary`,
      );
    }
    return raw;
  }
  throw new Error(
    `来源 ${source.source_id} 缺少合法 provenance（必须是 source | verified_derived | unverified_summary，当前为 ${JSON.stringify(raw ?? null)}）—— 拒绝静默伪造`,
  );
}

function toBatchItem(source, mode, auditLayer, blindSpotBySource = new Map()) {
  const cov = source.coverage || {};
  const bs = blindSpotBySource.get(source.source_id) || {};
  const readScope = cov.read_scope ?? cov.scope ?? null;
  const gapScope = cov.gap_scope ?? bs.gap_scope ?? bs.scope ?? null;
  const reason = cov.reason || bs.reason || null;
  const impact = cov.impact_if_incomplete || bs.impact || null;
  return {
    id: source.source_id,
    path: source.origin.path,
    ...(source.origin?.url ? { url: source.origin.url } : {}),
    ...(source.acquisition !== undefined ? { acquisition: source.acquisition } : {}),
    kind: source.kind || 'document',
    role: source.role || '',
    ...(source.provenance !== undefined ? { provenance: source.provenance } : {}),
    ...(source.evidence_role ? { evidence_role: source.evidence_role } : {}),
    mode,
    ...(mode !== 'source_file' && auditLayer?.path ? { audit_path: auditLayer.path } : {}),
    ...(mode !== 'source_file' && auditLayer?.method ? { audit_method: auditLayer.method } : {}),
    ...(mode !== 'source_file' && auditLayer?.anchor_marks ? { anchor_marks: auditLayer.anchor_marks } : {}),
    ...(mode !== 'source_file' && auditLayer?.snapshot_sha256 ? { snapshot_sha256: auditLayer.snapshot_sha256 } : {}),
    ...(mode !== 'source_file' && auditLayer?.derived_from_sha256 ? { derived_from_sha256: auditLayer.derived_from_sha256 } : {}),
    ...((mode === 'verified_analysis' || mode === 'normalized_corpus' || mode === 'normalized_table')
      && auditLayer?.analysis_artifacts
      ? { analysis_artifacts: auditLayer.analysis_artifacts }
      : {}),
    ...(mode === 'verified_analysis' && auditLayer?.derived_from_sources ? { derived_from_sources: auditLayer.derived_from_sources } : {}),
    ...(mode === 'verified_analysis' && auditLayer?.upstream_source_index ? { upstream_source_index: auditLayer.upstream_source_index } : {}),
    ...(mode === 'verified_analysis' && auditLayer?.upstream_provenance ? { upstream_provenance: auditLayer.upstream_provenance } : {}),
    ...(mode === 'verified_analysis' && auditLayer?.upstream_blind_spots ? { upstream_blind_spots: auditLayer.upstream_blind_spots } : {}),
    coverage: cov.status || 'full',
    ...(readScope ? { read_scope: readScope } : {}),
    ...(gapScope ? { gap_scope: gapScope } : {}),
    ...(reason ? { reason } : {}),
    ...(impact ? { impact } : {}),
    ...(cov.counts ? { counts: cov.counts } : {}),
    ...(source.analysis_unit !== undefined && source.analysis_unit !== null ? { analysis_unit: source.analysis_unit } : {}),
    ...(source.anchors !== undefined ? { anchors: source.anchors } : {}),
    ...(source.conflicts !== undefined ? { conflicts: source.conflicts } : {}),
    ...(source.notes !== undefined ? { notes: source.notes } : {}),
  };
}

function writeAtomic(filePath, content) {
  mkdirSync(dirname(filePath), { recursive: true });
  const temp = `${filePath}.tmp-${process.pid}`;
  writeFileSync(temp, content);
  renameSync(temp, filePath);
}

async function main() {
  const parsedArgs = parseCliArgs(process.argv.slice(2));
  if (!parsedArgs.ok) {
    console.error(`${parsedArgs.error}\n用法：node prepare-audit-sources.mjs --source-index <source-index.json> [--source-id <id>] [--force]`);
    process.exit(2);
  }
  const { flags } = parsedArgs;
  if (flags['--help'] || flags['-h']) {
    process.stdout.write(HELP_TEXT);
    process.exit(0);
  }
  if (!flags['--source-index']) {
    console.error('用法：node prepare-audit-sources.mjs --source-index <source-index.json> [--source-id <id>] [--force]');
    process.exit(2);
  }

  const indexPath = resolve(flags['--source-index']);
  if (!existsSync(indexPath) || !statSync(indexPath).isFile()) {
    console.error(`找不到来源台账文件：${indexPath}`);
    process.exit(2);
  }

  const indexDir = dirname(indexPath);
  const index = JSON.parse(readFileSync(indexPath, 'utf8'));
  const sourceRoot = resolve(indexDir, index.source_root || '.');
  const outputDir = resolve(indexDir, 'audit-sources');
  const selectedId = flags['--source-id'] || null;
  const force = Boolean(flags['--force']);
  const factCheckCli = moduleScript('planners-fact-check', 'scripts/fact-check.mjs');

  assertWritableContractV3(index);

  if (selectedId && !(index.sources || []).some((source) => source.source_id === selectedId)) {
    throw new Error(`source-index 中不存在 ${selectedId}`);
  }

  const pending = [];
  const extractJobs = [];
  const warnings = [];
  let reused = 0;

  // Phase 1：全量校验安全标识与元数据、跳过 unread/excluded 与无需重算的不支持格式（零 readFileSync 读大文件）
  for (const source of index.sources || []) {
    const outputPath = assertSafeSourceId(source.source_id, outputDir);
    const covStatus = source.coverage?.status || 'full';
    const isSkipped = covStatus === 'unread' || covStatus === 'excluded';

    if (selectedId && source.source_id !== selectedId) continue;
    if (isSkipped) continue;

    resolveSourceProvenance(source);
    const auditLayer = source.audit_layer;

    const originPath = source.origin?.path || '';
    const fullPath = resolve(sourceRoot, originPath);
    if (!originPath || !existsSync(fullPath) || !statSync(fullPath).isFile()) {
      throw new Error(`来源文件不存在：${originPath || source.source_id}`);
    }

    const extension = extname(fullPath).toLowerCase();
    const fileSize = statSync(fullPath).size;
    if (auditLayer?.mode === 'verified_analysis') {
      const sourceHash = await sha256Stream(fullPath);
      const hashChanged = source.origin?.sha256 !== sourceHash || source.origin?.bytes !== fileSize;
      if (hashChanged || force) {
        pending.push({ source, mode: 'verified_analysis', auditLayer });
      }
      continue;
    }
    if (!SUPPORTED_EXTENSIONS.has(extension)) {
      const isTextOrTable = TEXT_OR_TABLE_EXTENSIONS.has(extension)
        || TEXT_OR_TABLE_KINDS.has(String(source.kind || '').trim().toLowerCase());
      const alreadyCurrent = !force
        && !isTextOrTable
        && Boolean(source.origin?.sha256)
        && source.origin?.bytes === fileSize;
      if (alreadyCurrent) continue;
      const sourceHash = await sha256Stream(fullPath);
      const hashChanged = source.origin?.sha256 !== sourceHash || source.origin?.bytes !== fileSize;
      if (hashChanged || force) {
        pending.push({ source, mode: auditLayer?.mode || 'source_file', auditLayer });
      }
      continue;
    }

    const sourceHash = await sha256Stream(fullPath);
    const hashChanged = source.origin?.sha256 !== sourceHash || source.origin?.bytes !== fileSize;
    const previousPath = auditLayer?.path ? resolve(indexDir, auditLayer.path) : null;
    const reusable = !force && previousPath && existsSync(previousPath) && statSync(previousPath).isFile()
      && auditLayer.derived_from_sha256 === sourceHash
      && auditLayer.sha256 === await sha256Stream(previousPath);

    if (reusable) {
      reused += 1;
      if (hashChanged) {
        pending.push({ source, mode: 'audit_companion', auditLayer });
      }
      continue;
    }

    extractJobs.push({ source, fullPath, extension, sourceHash, outputPath });
  }

  for (const w of warnings) {
    console.error(`WARN [${w.code}] ${w.message}`);
  }

  // Phase 2：并发抽取，全部成功才落盘任何 .txt 文件
  const extractedItems = await mapWithConcurrency(extractJobs, EXTRACTION_CONCURRENCY, async (job) => {
    const extracted = job.extension === '.pdf'
      ? await pdfTextAsync(job.fullPath)
      : await officeTextAsync(job.fullPath, job.extension);
    return { ...job, extracted };
  });

  // Phase 3：一次性写入全部提取文本，并单次调用 register-batch 与 stamp（stamp 失败如实退出）
  for (const item of extractedItems) {
    writeAtomic(item.outputPath, item.extracted.text);
    pending.push({
      source: item.source,
      mode: 'audit_companion',
      auditLayer: {
        mode: 'audit_companion',
        path: relative(indexDir, item.outputPath).split('\\').join('/'),
        derived_from_sha256: item.sourceHash,
        method: item.extracted.method,
        anchor_marks: item.extracted.anchorMarks || null,
      },
    });
  }

  const blindSpotBySource = new Map();
  for (const bs of index.blind_spots || []) {
    if (bs?.source_id && !blindSpotBySource.has(bs.source_id)) {
      blindSpotBySource.set(bs.source_id, bs);
    }
  }

  const changed = pending.length > 0 || index.contract_version !== CURRENT_CONTRACT_VERSION;
  if (pending.length > 0) {
    const batchDir = mkdtempSync(join(tmpdir(), 'planners-bypage-batch-'));
    const batchFile = join(batchDir, 'batch.json');
    try {
      const batchPayload = pending.map(({ source, mode, auditLayer }) => toBatchItem(source, mode, auditLayer, blindSpotBySource));
      writeFileSync(batchFile, JSON.stringify(batchPayload));
      const regRes = spawnSync(
        process.execPath,
        [factCheckCli, 'ledger', 'register-batch', `--batch-file=${batchFile}`, '--', indexPath],
        { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
      );
      if (regRes.status !== 0) {
        throw new Error(`fact-check ledger register-batch 失败：${(regRes.stderr || regRes.stdout || '').trim()}`);
      }
    } finally {
      rmSync(batchDir, { recursive: true, force: true });
    }
  }

  if (changed) {
    const stampRes = spawnSync(
      process.execPath,
      [factCheckCli, 'ledger', 'stamp', '--', indexPath],
      { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
    );
    if (stampRes.status !== 0) {
      throw new Error(`fact-check ledger stamp 失败：${(stampRes.stderr || stampRes.stdout || '').trim()}`);
    }
  }

  const refreshed = JSON.parse(readFileSync(indexPath, 'utf8'));
  const recordedBlindSpotSources = new Set(
    (refreshed.blind_spots || [])
      .filter((bs) => bs && typeof bs.source_id === 'string' && String(bs.gap_scope ?? bs.scope ?? '').trim() !== '')
      .map((bs) => bs.source_id),
  );
  const needsBlindSpots = (refreshed.sources || [])
    .filter((source) =>
      source.coverage
      && (source.coverage.status === 'partial' || source.coverage.status === 'sampled')
      && !recordedBlindSpotSources.has(source.source_id))
    .map((source) => source.source_id);

  process.stdout.write(`${JSON.stringify({
    valid: true,
    contract_version: refreshed.contract_version,
    processed: extractedItems.length,
    reused,
    changed,
    needs_blind_spots: needsBlindSpots,
    warnings,
    source_index: indexPath,
    audit_sources_dir: outputDir,
  })}\n`);
}

main().catch((error) => {
  console.error(error?.message || String(error));
  process.exit(1);
});

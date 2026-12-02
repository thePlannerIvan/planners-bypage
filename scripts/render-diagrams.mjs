#!/usr/bin/env node
/**
 * 把 diagram-manifest 里的 Mermaid 文字源渲染成 SVG 文件，并同步登记到 doc-assets/1 清单。
 * 在全部校验（含 source_id 存在性与全量渲染）零错误后才写盘，绝不留半成品。
 *
 * 用法：
 *   node scripts/render-diagrams.mjs --manifest <.planners/diagram-manifest.json> \
 *        [--assets <.planners/by-page.assets.json>] [--copy <.planners/by-page.md>] \
 *        [--source-index <.planners/source-index.json>] [--check] [--keep-visual-check] [--types] [--help]
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, relative, resolve, sep } from 'node:path';
import { loadSourceIds, parseCliArgs, sha256, writeAtomic } from './lib/cli-utils.mjs';
import {
  DIAGRAM_CONTRACT,
  DIAGRAM_TYPES,
  DIAGRAM_TYPES_NOTE,
  PELE_VERSION,
  loadPele,
  parseCopyPages,
  renderDiagram,
} from './lib/diagram-render.mjs';
import { validateDiagramHeader } from './lib/diagram-validate.mjs';
import { ASSET_CONTRACT } from './lib/doc-assets.mjs';
import { imageReferences, parseMarkdownOutline } from './lib/markdown-outline.mjs';

const HELP_TEXT = `用法：
  node scripts/render-diagrams.mjs --manifest <diagram-manifest.json> [选项]
  node scripts/render-diagrams.mjs --types
  node scripts/render-diagrams.mjs --help

参数：
  --manifest <path>       diagram-manifest/1.0.0 清单路径
  --assets <path>         可选：创建或同步同级 doc-assets/1 清单（如 by-page.assets.json）
  --copy <path>           可选：by-page.md 正文路径，用于同步 alt/锚点并检查引用
  --source-index <path>   可选：校验 diagram.source_id 存在于 source-index.json
  --project-dir <path>    可选：pele 解析起点的项目目录
  --check                 只渲染比对，不写盘
  --keep-visual-check     图字节变化时不重置 visual_check
  --types                 输出支持图型词表并退出
  -h, --help              显示本帮助信息并退出

退出码：
  0  成功
  1  清单校验或渲染失败
  2  参数或文件错误
`;

function validateDiagramOptions(options, label, errors) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    if (options !== undefined) errors.push({ code: 'options_type', asset_id: label, message: 'options 必须是对象' });
    return;
  }
  const allowed = new Set(['max_width', 'font_size', 'padding', 'wrap', 'auto_direction', 'frame', 'fit']);
  for (const key of Object.keys(options)) {
    if (!allowed.has(key)) {
      errors.push({ code: 'options_unknown', asset_id: label, message: `options 包含未定义字段：${key}` });
    }
  }
  if (options.padding !== undefined && (typeof options.padding !== 'number' || options.padding < 0 || options.padding > 120)) {
    errors.push({ code: 'options_padding', asset_id: label, message: 'options.padding 必须是 0–120 之间的数字' });
  }
}

function collectCopyReferences(copyPath) {
  const raw = readFileSync(copyPath, 'utf8').replace(/^\uFEFF/, '');
  const copyDir = dirname(copyPath);
  const refsByAbs = new Map();
  if (/^---\r?\n(?:[^\n]*\r?\n)*?contract:\s*["']?planners-doc\/2["']?\s*(?:#.*)?\r?\n/.test(raw.slice(0, 500))) {
    const parsed = parseMarkdownOutline(raw, { checkImages: false });
    for (const block of parsed.blocks) {
      if (block.type === 'code') continue;
      for (const ref of imageReferences(block.raw)) {
        const abs = resolve(copyDir, ref.path);
        const existing = refsByAbs.get(abs) ?? { alt: '' };
        if (!existing.alt && ref.alt) existing.alt = ref.alt;
        refsByAbs.set(abs, existing);
      }
    }
    const copyPages = parsed.pages.map((page, index) => ({
      page_number: index + 1,
      imageAbsPaths: new Set(
        page.blocks
          .filter((block) => block.type !== 'code')
          .flatMap((block) => imageReferences(block.raw).map((ref) => resolve(copyDir, ref.path))),
      ),
    }));
    return { refsByAbs, copyPages };
  }
  const legacyPages = parseCopyPages(copyPath);
  return {
    refsByAbs,
    copyPages: legacyPages.map((p) => ({
      page_number: p.page_number,
      imageAbsPaths: new Set(imageReferences(p.body).map((ref) => resolve(copyDir, ref.path))),
    })),
  };
}

async function main() {
  const parsedArgs = parseCliArgs(process.argv.slice(2), {
    valueFlags: new Set(['--manifest', '--assets', '--copy', '--source-index', '--project-dir']),
    boolFlags: new Set(['--check', '--keep-visual-check', '--types', '--help', '-h']),
    collectPositionals: false,
  });
  if (!parsedArgs.ok) {
    process.stdout.write(`${JSON.stringify({ valid: false, errors: [{ code: 'arg_error', message: parsedArgs.error }] })}\n`);
    process.exit(2);
  }
  const { flags } = parsedArgs;
  if (flags['--help'] || flags['-h']) {
    process.stdout.write(HELP_TEXT);
    process.exit(0);
  }
  if (flags['--types']) {
    const lines = DIAGRAM_TYPES.map(([job, syntax, use]) => `  ${job.padEnd(10, ' ')} ${syntax.padEnd(28, ' ')} ${use}`);
    process.stdout.write(`图型词表（pele@${PELE_VERSION}，Mermaid 12.1 语法）\n${lines.join('\n')}\n\n注意：${DIAGRAM_TYPES_NOTE}\n`);
    process.exit(0);
  }

  const check = flags['--check'] === true;
  const manifestPath = flags['--manifest'] ? resolve(flags['--manifest']) : null;
  if (!manifestPath) {
    process.stdout.write(`${JSON.stringify({
      valid: false,
      errors: [{ code: 'arg_error', message: '用法：render-diagrams.mjs --manifest <diagram-manifest.json> [--assets <by-page.assets.json>] [--copy <by-page.md>] [--source-index <source-index.json>] [--check]' }],
    })}\n`);
    process.exit(2);
  }
  if (!existsSync(manifestPath) || !statSync(manifestPath).isFile()) {
    process.stdout.write(`${JSON.stringify({ valid: false, errors: [{ code: 'file_error', message: `找不到图表清单：${manifestPath}` }] })}\n`);
    process.exit(2);
  }

  const manifestDir = dirname(manifestPath);
  const errors = [];
  const warnings = [];
  const resetVisual = [];

  let doc;
  try {
    doc = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ valid: false, errors: [{ code: 'parse_error', message: error.message }] })}\n`);
    process.exit(2);
  }

  validateDiagramHeader(doc, errors);
  const diagrams = Array.isArray(doc.diagrams) ? doc.diagrams : [];
  if (!Array.isArray(doc.diagrams) || !diagrams.length) {
    errors.push({ code: 'no_diagrams', message: 'diagrams 不能为空' });
  }

  // 校验 source-index.json（显式传参或同目录存在时校验 source_id 真实存在）
  const sourceRes = loadSourceIds({
    explicitPath: flags['--source-index'] || null,
    fallbackDir: manifestDir,
  });
  if (!sourceRes.ok) {
    errors.push({ code: sourceRes.code, message: sourceRes.message });
  }
  const sourceIds = sourceRes.sourceIds;

  // 校验或准备 doc-assets/1 清单（传了 --assets 但不存在时，校验通过后自动创建）
  const assetsPath = flags['--assets'] ? resolve(flags['--assets']) : null;
  const copyPath = flags['--copy'] ? resolve(flags['--copy']) : null;
  let assets = null;
  let assetRootAbs = null;
  if (assetsPath) {
    assetRootAbs = dirname(assetsPath);
    if (existsSync(assetsPath)) {
      try {
        assets = JSON.parse(readFileSync(assetsPath, 'utf8'));
        if (assets.contract !== ASSET_CONTRACT || !Array.isArray(assets.assets)) {
          errors.push({ code: 'asset_manifest_shape', message: '资产清单必须为 doc-assets/1（含 assets 数组）' });
          assets = null;
        }
      } catch (error) {
        errors.push({ code: 'asset_manifest_parse', message: `资产清单不是合法 JSON：${error.message}` });
      }
    } else {
      assets = {
        contract: ASSET_CONTRACT,
        doc: copyPath ? basename(copyPath) : 'by-page.md',
        assets: [],
      };
    }
  }

  let copyRefsByAbs = new Map();
  let copyPages = null;
  if (copyPath) {
    if (!existsSync(copyPath) || !statSync(copyPath).isFile()) {
      warnings.push({ code: 'copy_missing', message: `找不到正文：${copyPath}` });
    } else {
      const collected = collectCopyReferences(copyPath);
      copyRefsByAbs = collected.refsByAbs;
      copyPages = collected.copyPages;
      if (assets && !assets.doc) assets.doc = basename(copyPath);
    }
  }

  // 全量校验每条 diagram 元数据（在任何写盘或渲染前）
  const seenIds = new Set();
  for (const [index, diagram] of diagrams.entries()) {
    const label = diagram?.asset_id || `#${index}`;
    if (!diagram || typeof diagram !== 'object') {
      errors.push({ code: 'diagram_shape', index, message: 'diagram 条目必须是对象' });
      continue;
    }
    if (!diagram.asset_id || !/^asset-[a-z0-9][a-z0-9-]{1,63}$/.test(diagram.asset_id)) {
      errors.push({ code: 'asset_id', index, message: 'asset_id 无效' });
    } else if (seenIds.has(diagram.asset_id)) {
      errors.push({ code: 'asset_id_duplicate', index, message: `asset_id 重复：${diagram.asset_id}` });
    } else {
      seenIds.add(diagram.asset_id);
    }
    if (!String(diagram.intent || '').trim()) {
      errors.push({ code: 'intent_empty', asset_id: label, message: '缺少 intent' });
    }
    if (diagram.syntax !== 'mermaid') {
      errors.push({ code: 'syntax', asset_id: label, message: 'syntax 目前只支持 mermaid' });
    }
    const sid = String(diagram.source_id || '').trim();
    if (!sid) {
      errors.push({
        code: 'source_id_required',
        asset_id: label,
        message: '图必须声明 source_id（图内事实来自哪条来源），否则等于开了核查后门',
      });
    } else if (sourceIds && !sourceIds.has(sid)) {
      errors.push({
        code: 'asset_source_id_unknown',
        asset_id: label,
        message: `source_id「${sid}」在 source-index.json 中不存在`,
      });
    }
    if (!diagram.source || !String(diagram.source).trim()) {
      errors.push({ code: 'source_empty', asset_id: label, message: '缺少 Mermaid 文字源' });
    }
    if (!diagram.output) {
      errors.push({ code: 'output_missing', asset_id: label, message: '缺少 output 路径' });
    }
    validateDiagramOptions(diagram.options, label, errors);
  }

  if (errors.length > 0) {
    process.stdout.write(`${JSON.stringify({ valid: false, check, warnings, errors })}\n`);
    process.exit(1);
  }

  const theme = doc.theme || { preset: 'paper' };
  const projectDir = flags['--project-dir'] ? resolve(flags['--project-dir']) : resolve(manifestDir, '..');
  let pele;
  try {
    pele = await loadPele({ projectDir, log: (message) => warnings.push({ code: 'install', message }) });
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ valid: false, errors: [{ code: 'renderer_unavailable', message: error.message }] })}\n`);
    process.exit(1);
  }

  // 全量在内存渲染，全部成功才写盘
  const planned = [];
  for (const diagram of diagrams) {
    const outputAbs = resolve(manifestDir, diagram.output);
    const source = String(diagram.source).replace(/^\s*```[a-zA-Z]*\r?\n/, '').replace(/\r?\n```\s*$/, '');
    let result;
    try {
      result = renderDiagram(pele, { source, options: diagram.options || {}, theme });
    } catch (error) {
      errors.push({
        code: 'render_failed',
        asset_id: diagram.asset_id,
        message: String(error.message || error).split('\n')[0],
      });
      continue;
    }
    const hash = sha256(result.svg);
    const changed = !existsSync(outputAbs) || sha256(readFileSync(outputAbs)) !== hash;
    planned.push({ diagram, outputAbs, result, hash, changed });
  }

  if (errors.length > 0) {
    process.stdout.write(`${JSON.stringify({ valid: false, check, warnings, errors })}\n`);
    process.exit(1);
  }

  const receipt = [];
  for (const { diagram, outputAbs, result, hash, changed } of planned) {
    if (!check) {
      if (changed) writeAtomic(outputAbs, result.svg);
      if (changed && diagram.visual_check?.status === 'passed' && !flags['--keep-visual-check']) {
        resetVisual.push(diagram.asset_id);
        diagram.visual_check = { status: 'pending', method: '', notes: '' };
      }
      diagram.rendered_sha256 = hash;
      diagram.width = result.width;
      diagram.height = result.height;
      diagram.type = result.type;

      if (assets) {
        const relFromAssetRoot = relative(assetRootAbs, outputAbs).split(sep).join('/');
        const existingIdx = assets.assets.findIndex((item) => item.path === relFromAssetRoot);
        const existing = existingIdx >= 0 ? assets.assets[existingIdx] : null;
        const copyRef = copyRefsByAbs.get(outputAbs);
        const anchors = [];
        const alt = copyRef ? copyRef.alt : (existing?.alt || diagram.intent || `第 ${diagram.page_number ?? '?'} 页示意图`);

        const nextEntry = {
          path: relFromAssetRoot,
          kind: 'svg',
          sha256: hash,
          bytes: Buffer.byteLength(result.svg, 'utf8'),
          anchors,
          alt,
        };
        if (existing && typeof existing.sha256 === 'string' && /^[0-9a-f]{64}$/.test(existing.sha256) && existing.sha256 !== hash) {
          nextEntry.replaced_from_sha256 = existing.sha256;
        } else if (existing && typeof existing.replaced_from_sha256 === 'string'
          && /^[0-9a-f]{64}$/.test(existing.replaced_from_sha256)
          && existing.replaced_from_sha256 !== hash) {
          nextEntry.replaced_from_sha256 = existing.replaced_from_sha256;
        }

        if (existingIdx >= 0) assets.assets[existingIdx] = nextEntry;
        else assets.assets.push(nextEntry);
      }
    }

    receipt.push({
      asset_id: diagram.asset_id,
      page_number: diagram.page_number ?? null,
      output: outputAbs,
      sha256: hash,
      width: result.width,
      height: result.height,
      type: result.type,
      changed,
      frame: result.frame,
      wrapped: result.wrapped,
    });
  }

  if (check) {
    for (const item of receipt) {
      if (item.changed) {
        errors.push({
          code: 'render_drift',
          asset_id: item.asset_id,
          message: '重新渲染的字节与记录不一致（源/主题/渲染器版本变了，或文件被手改过）',
        });
      }
    }
  } else {
    writeAtomic(manifestPath, `${JSON.stringify(doc, null, 2)}\n`);
    if (assets && assetsPath) {
      if (copyPath) assets.doc = basename(copyPath);
      writeAtomic(assetsPath, `${JSON.stringify(assets, null, 2)}\n`);
    }
  }

  let copyReport = null;
  if (copyPages) {
    const missing = [];
    for (const diagram of diagrams) {
      if (!diagram.page_number) continue;
      const page = copyPages.find((item) => item.page_number === diagram.page_number);
      const outputAbs = resolve(manifestDir, diagram.output);
      const expected = relative(dirname(copyPath), outputAbs).split(sep).join('/');
      if (!page) {
        missing.push({ asset_id: diagram.asset_id, page_number: diagram.page_number, reason: '正文里没有这一页' });
      } else if (!page.imageAbsPaths.has(outputAbs)) {
        missing.push({
          asset_id: diagram.asset_id,
          page_number: diagram.page_number,
          reason: `第 ${diagram.page_number} 页没有引用 ${expected}`,
        });
      }
    }
    copyReport = { path: copyPath, missing };
    if (missing.length) {
      warnings.push({
        code: 'copy_reference',
        message: `有图没被正文引用：${missing.map((item) => item.asset_id).join('、')}`,
      });
    }
  }

  const valid = errors.length === 0;
  process.stdout.write(`${JSON.stringify({
    contract: DIAGRAM_CONTRACT,
    valid,
    check,
    renderer: { name: 'pele', version: pele.version, path: pele.path, action: pele.action },
    rendered: receipt,
    assets_synced: assets ? receipt.length : 0,
    copy: copyReport,
    visual_check_reset: resetVisual,
    warnings,
    errors,
  })}\n`);
  process.exit(valid ? 0 : 1);
}

main();

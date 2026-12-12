#!/usr/bin/env node
/**
 * Bypage 统一深模块校验门禁：单进程一次读盘解析，合并完成结构、逐页规则、
 * 同级 `doc-assets/1` 清单与（可选）`diagram-manifest/1.0.0` 示意图校验。
 *
 * 用法：
 *   node scripts/check.mjs <by-page.md> [--assets <by-page.assets.json>] [--manifest <diagram-manifest.json>] [--source-index <source-index.json>] [--final] [--check-render] [--text]
 *   node scripts/check.mjs --manifest <diagram-manifest.json> [--copy <by-page.md>] [--assets <by-page.assets.json>] [--source-index <source-index.json>] [--final] [--check-render] [--text]
 */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateByPageRules } from './lib/bypage-rules.mjs';
import { loadSourceIds, parseCliArgs } from './lib/cli-utils.mjs';
import { DIAGRAM_CONTRACT, parseCopyPages } from './lib/diagram-render.mjs';
import { pageImageAbsPaths, validateDiagramsInMemory } from './lib/diagram-validate.mjs';
import {
  collectDocumentImageRefs,
  loadStandaloneAssetsManifest,
  manifestPathFor,
  validateDocAssetsInMemory,
} from './lib/doc-assets.mjs';
import { parseMarkdownOutline, VERSION } from './lib/markdown-outline.mjs';

const HELP_TEXT = `用法：
  node scripts/check.mjs <by-page.md> [选项]
  node scripts/check.mjs --manifest <diagram-manifest.json> [--copy <by-page.md>] [选项]
  node scripts/check.mjs --help

参数：
  <by-page.md>              待校验的逐页正文纯净文档（planners-doc/2，doc: by-page）
  --copy <path>             显式指定 By-page 正文路径（等同位置参数）
  --assets <path>           显式指定同级 doc-assets/1 资产清单（即使零图也校验）
  --manifest <path>         可选：校验 diagram-manifest/1.0.0 示意图清单与 SVG 一致性
  --source-index <path>     可选：校验 diagram.source_id 是否存在于 source-index.json
  --final                   终审模式（配合 --manifest）：要求全部示意图 visual_check=passed
  --check-render            重渲染比对（配合 --manifest）：调用 pele 重渲染校验字节一致
  --text                    以可读文本输出告警与错误（默认输出 JSON 回执）
  -h, --help                显示本帮助信息并退出

退出码：
  0  合规（允许非阻断警告）
  1  不合规（至少存在 1 项错误）
  2  参数或文件错误
`;

const USAGE_LINE = '用法：node scripts/check.mjs <by-page.md> [--assets <path>] [--manifest <path>] [--source-index <path>] [--final] [--check-render] [--text]';

function resolveExistingFile(rawPath, missingLabel) {
  if (!rawPath) return null;
  const abs = resolve(rawPath);
  if (!existsSync(abs) || !statSync(abs).isFile()) {
    console.error(`${missingLabel}：${abs}`);
    process.exit(2);
  }
  return abs;
}

function dedupeAndSort(items) {
  return [...new Map(items.map((item) => [JSON.stringify(item), item])).values()]
    .sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || String(a.code).localeCompare(String(b.code)));
}

function formatTextReport({ valid, docPath, checked, diagramRecords, errors, warnings }) {
  for (const warning of warnings) {
    const where = [warning.line ? `行 ${warning.line}` : null, warning.page, warning.block, warning.asset_id].filter(Boolean).join(' · ');
    console.log(`WARN  [${warning.code}] ${where ? `${where}：` : ''}${warning.message}`);
  }
  for (const error of errors) {
    const where = [error.line ? `行 ${error.line}` : null, error.page, error.block, error.asset_id, error.path].filter(Boolean).join(' · ');
    console.log(`ERROR [${error.code}] ${where ? `${where}：` : ''}${error.message}`);
  }
  console.log(valid
    ? (docPath
      ? `\n合规：${checked.chapters} 章 ${checked.pages} 页；${checked.pages_with_sections} 页分节合规、${checked.source_blocks} 条页末出处；${warnings.length} 个警告`
      : `\n合规：${diagramRecords} 张示意图校验通过；${warnings.length} 个警告`)
    : `\n不合规：${errors.length} 个错误、${warnings.length} 个警告`);
}

async function main() {
  const parsedArgs = parseCliArgs(process.argv.slice(2), {
    valueFlags: new Set(['--assets', '--manifest', '--source-index', '--copy']),
    boolFlags: new Set(['--final', '--check-render', '--text', '--help', '-h']),
  });
  if (!parsedArgs.ok) {
    console.error(`${parsedArgs.error}\n${USAGE_LINE} [--help]`);
    process.exit(2);
  }

  const { flags, positionals } = parsedArgs;
  if (flags['--help'] || flags['-h']) {
    process.stdout.write(HELP_TEXT);
    process.exit(0);
  }
  if (positionals.length > 1 || (positionals.length === 1 && flags['--copy'])) {
    console.error(USAGE_LINE);
    process.exit(2);
  }

  const docArg = positionals[0] || flags['--copy'] || null;
  const manifestArg = flags['--manifest'] || null;
  const assetsArg = flags['--assets'] || null;
  const sourceIndexArg = flags['--source-index'] || null;
  const finalMode = Boolean(flags['--final']);
  const checkRender = Boolean(flags['--check-render']);
  const textOutput = Boolean(flags['--text']);

  if (!docArg && !manifestArg) {
    console.error(USAGE_LINE);
    process.exit(2);
  }

  const docPath = resolveExistingFile(docArg, '找不到文档');
  const manifestPath = resolveExistingFile(manifestArg, '找不到图表清单');
  const sourceRes = loadSourceIds({
    explicitPath: sourceIndexArg,
    fallbackDir: manifestPath ? dirname(manifestPath) : null,
  });
  if (!sourceRes.ok) {
    console.error(sourceRes.message);
    process.exit(2);
  }

  const errors = [];
  const warnings = [];
  let parsed = null;
  let bypageMetrics = null;
  let docImages = { unique: [], occurrences: 0 };
  let assetsReceipt = null;
  let loadedAssetsManifest = null;
  let loadedAssetsRoot = null;

  if (docPath) {
    const raw = readFileSync(docPath, 'utf8');
    parsed = parseMarkdownOutline(raw, { docDir: dirname(docPath), checkImages: true, expectedDoc: 'by-page' });
    errors.push(...parsed.errors);
    warnings.push(...parsed.warnings);
    bypageMetrics = validateByPageRules(parsed, errors, warnings);
    docImages = collectDocumentImageRefs(parsed);

    if (docImages.unique.length > 0 || assetsArg !== null) {
      const targetAssets = assetsArg ? resolve(assetsArg) : manifestPathFor(docPath);
      assetsReceipt = validateDocAssetsInMemory(docPath, parsed, targetAssets);
      errors.push(...assetsReceipt.errors);
      loadedAssetsManifest = assetsReceipt.manifest;
      loadedAssetsRoot = dirname(targetAssets);
    }
  } else if (assetsArg) {
    const targetAssets = resolve(assetsArg);
    loadedAssetsManifest = loadStandaloneAssetsManifest(targetAssets, errors);
    if (loadedAssetsManifest) loadedAssetsRoot = dirname(targetAssets);
  }

  let diagramRecords = 0;
  if (manifestPath) {
    let copyPages = null;
    let copyDir = null;
    if (parsed && docPath) {
      copyDir = dirname(docPath);
      copyPages = parsed.pages.map((page, index) => ({
        page_number: index + 1,
        imagePaths: pageImageAbsPaths(page.blocks, copyDir),
      }));
    } else if (docPath) {
      copyDir = dirname(docPath);
      copyPages = parseCopyPages(docPath).map((p) => ({
        page_number: p.page_number,
        imagePaths: pageImageAbsPaths(p.blocks ?? [], copyDir),
      }));
    }

    const diagResult = await validateDiagramsInMemory({
      manifestPath,
      assetsManifest: loadedAssetsManifest,
      assetRootAbs: loadedAssetsRoot,
      copyPages,
      copyDir,
      sourceIds: sourceRes.sourceIds,
      ineligibleSources: sourceRes.ineligibleSources,
      finalMode,
      checkRender,
      errors,
      warnings,
    });
    if (diagResult.fatalParse) {
      console.error(`图表清单不是合法 JSON：${diagResult.fatalParse}`);
      process.exit(2);
    }
    diagramRecords = diagResult.records;
  }

  const dedupedErrors = dedupeAndSort(errors);
  const dedupedWarnings = dedupeAndSort(warnings);
  const valid = dedupedErrors.length === 0;
  const checked = docPath
    ? {
        path: docPath,
        profile: 'deck',
        contract: parsed.front.contract ?? null,
        doc: parsed.front.doc ?? null,
        project: parsed.front.project ?? null,
        chapters: parsed.chapters.length,
        pages: parsed.pages.length,
        blocks: parsed.blocks.length,
        sources: parsed.pages.reduce((total, page) => total + page.sources.length, 0),
        pages_with_sections: bypageMetrics.pagesWithSections,
        body_blocks: bypageMetrics.bodyBlocks,
        source_blocks: bypageMetrics.sourceBlocks,
        images: docImages.occurrences,
        ...(assetsReceipt?.checked ? { assets_manifest: assetsReceipt.checked.manifest ?? null } : {}),
        ...(manifestPath ? { diagrams: diagramRecords } : {}),
      }
    : { manifest: manifestPath, diagrams: diagramRecords };

  if (textOutput) {
    formatTextReport({ valid, docPath, checked, diagramRecords, errors: dedupedErrors, warnings: dedupedWarnings });
  } else {
    console.log(JSON.stringify({
      contract: docPath ? VERSION : DIAGRAM_CONTRACT,
      valid,
      ...(manifestPath ? { final_mode: finalMode, check_render: checkRender, records: diagramRecords } : {}),
      errors: dedupedErrors,
      warnings: dedupedWarnings,
      checked,
    }, null, 2));
  }
  process.exit(valid ? 0 : 1);
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) main();

/**
 * Diagram manifest (`diagram-manifest/1.0.0`) validation & text-drift verification helpers.
 */
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { sha256 } from './cli-utils.mjs';
import {
  DIAGRAM_CONTRACT,
  PELE_VERSION,
  decodeHtmlEntities,
  extractTexts,
  loadPele,
  renderDiagram,
  stripMermaidCodeFence,
  stripMermaidComments,
} from './diagram-render.mjs';
import { imageReferences } from './markdown-outline.mjs';

export function checkDiagramSourceId(
  diagram,
  label,
  sourceIds,
  ineligibleSources,
  errors,
  { missingCode = 'asset_source_id' } = {},
) {
  const sid = String(diagram.source_id || '').trim();
  if (!sid) {
    errors.push({
      code: missingCode,
      asset_id: label,
      message: '图必须登记 source_id（图内事实来自哪条来源），否则图内事实不可核查',
    });
    return;
  }
  if (sourceIds && !sourceIds.has(sid)) {
    if (ineligibleSources?.has(sid)) {
      errors.push({
        code: 'asset_source_id_ineligible',
        asset_id: label,
        message: `source_id「${sid}」不可引用：${ineligibleSources.get(sid)}`,
      });
    } else {
      errors.push({
        code: 'asset_source_id_unknown',
        asset_id: label,
        message: `source_id「${sid}」在来源台账 source-index.json 中不存在`,
      });
    }
  }
}

export function resolveDiagramOutputPath(manifestDir, rawOutput) {
  if (typeof rawOutput !== 'string' || !rawOutput.trim()) {
    return { ok: false, code: 'output_missing', message: '缺少 output 路径', outputAbs: null };
  }
  const rootAbs = resolve(manifestDir);
  const targetAbs = resolve(rootAbs, rawOutput.trim());
  if (!targetAbs.startsWith(rootAbs + sep)) {
    return {
      ok: false,
      code: 'output_outside_manifest_dir',
      message: `output 路径越出清单所在目录：${rawOutput}`,
      outputAbs: null,
    };
  }

  let realRoot;
  try {
    realRoot = realpathSync(rootAbs);
  } catch {
    return {
      ok: false,
      code: 'output_outside_manifest_dir',
      message: `无法解析清单目录真实路径：${rootAbs}`,
      outputAbs: null,
    };
  }

  const segments = relative(rootAbs, targetAbs).split(sep).filter(Boolean);
  let cursor = rootAbs;
  for (const seg of segments) {
    cursor = join(cursor, seg);
    let lst;
    try {
      lst = lstatSync(cursor);
    } catch (err) {
      if (err && err.code === 'ENOENT') break;
      return {
        ok: false,
        code: 'output_outside_manifest_dir',
        message: `无法校验 output 路径状态：${rawOutput}`,
        outputAbs: null,
      };
    }
    let realCursor;
    try {
      realCursor = realpathSync(cursor);
    } catch {
      return {
        ok: false,
        code: 'output_outside_manifest_dir',
        message: `output 路径包含无效或悬空符号链接：${rawOutput}`,
        outputAbs: null,
      };
    }
    if (lst.isSymbolicLink() || realCursor !== cursor) {
      if (realCursor !== realRoot && !realCursor.startsWith(realRoot + sep)) {
        return {
          ok: false,
          code: 'output_outside_manifest_dir',
          message: `output 路径通过符号链接越出清单所在目录：${rawOutput}`,
          outputAbs: null,
        };
      }
    }
  }

  return { ok: true, outputAbs: targetAbs };
}

const DERIVES_NUMBERS = new Set([
  'pie', 'gantt', 'quadrantChart', 'xychart', 'sankey', 'radar', 'treemap', 'journey', 'timeline',
]);

function tokenizeText(text) {
  const words = [];
  const digits = [];
  for (const raw of String(text).matchAll(/[0-9]+(?:[.,][0-9]+)?%?|[A-Za-z][A-Za-z0-9'’._-]*|[\u3400-\u9FFF]+/g)) {
    const token = raw[0];
    if (/^[0-9]/.test(token)) digits.push(token);
    else if (/^[A-Za-z]/.test(token)) {
      if (token.length >= 2) words.push(token.toLowerCase());
    } else if ([...token].length >= 2) {
      words.push(token);
    }
  }
  return { words, digits };
}

const normalizeCjk = (value) => String(value).replace(/\s+/g, '').toLowerCase();

function sourceHasToken(sourceInfo, kind, token) {
  if (/^[\u3400-\u9FFF]+$/.test(token)) {
    return sourceInfo.cjkNormalized.includes(normalizeCjk(token));
  }
  if (kind === 'digits') {
    return sourceInfo.digitSet.has(token);
  }
  return sourceInfo.asciiWordSet.has(token.toLowerCase());
}

function buildSourceTokenIndex(rawSource) {
  const stripped = decodeHtmlEntities(stripMermaidComments(rawSource));
  const { words, digits } = tokenizeText(stripped);
  const asciiWordSet = new Set();
  for (const w of words) {
    if (/^[A-Za-z]/.test(w)) {
      asciiWordSet.add(w.toLowerCase());
      for (const part of w.toLowerCase().split(/[._'-]+/)) {
        if (part.length >= 2) asciiWordSet.add(part);
      }
    }
  }
  return {
    cjkNormalized: normalizeCjk(stripped),
    digitSet: new Set(digits),
    asciiWordSet,
  };
}

export function pageImageAbsPaths(pageBlocks, copyDir) {
  const paths = new Set();
  for (const block of pageBlocks) {
    if (block.type === 'code') continue;
    for (const ref of imageReferences(block.raw)) {
      paths.add(resolve(copyDir, ref.path));
    }
  }
  return paths;
}

export function validateDiagramHeader(doc, errors) {
  if (doc.contract_version !== DIAGRAM_CONTRACT) {
    errors.push({ code: 'contract_version', message: `contract_version 必须为 ${DIAGRAM_CONTRACT}` });
  }
  if (doc.renderer?.name !== 'pele') {
    errors.push({ code: 'renderer_name', message: 'renderer.name 必须是 pele' });
  }
  if (doc.renderer?.version !== PELE_VERSION) {
    errors.push({
      code: 'renderer_version',
      message: `renderer.version 必须钉在 ${PELE_VERSION}（实际 ${doc.renderer?.version ?? '缺失'}）`,
    });
  }
  if (doc.theme && !['paper', 'ink'].includes(doc.theme.preset)) {
    errors.push({ code: 'theme_preset', message: 'theme.preset 只能是 paper 或 ink' });
  }
}

export async function validateDiagramsInMemory({
  manifestPath,
  assetsManifest,
  assetRootAbs,
  copyPages,
  copyDir,
  sourceIds,
  ineligibleSources = null,
  finalMode,
  checkRender,
  errors,
  warnings,
}) {
  let doc;
  try {
    doc = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    return { fatalParse: error.message, records: 0 };
  }

  const manifestDir = dirname(manifestPath);
  validateDiagramHeader(doc, errors);
  const diagrams = Array.isArray(doc.diagrams) ? doc.diagrams : null;
  if (!diagrams) errors.push({ code: 'diagrams_type', message: 'diagrams 必须是数组' });

  const ids = new Set();
  const pending = [];
  for (const [index, diagram] of (diagrams || []).entries()) {
    const label = diagram.asset_id || `#${index}`;
    if (!diagram.asset_id || !/^asset-[a-z0-9][a-z0-9-]{1,63}$/.test(diagram.asset_id)) {
      errors.push({ code: 'asset_id', index, message: 'asset_id 无效' });
    } else if (ids.has(diagram.asset_id)) {
      errors.push({ code: 'asset_id_duplicate', index, message: `asset_id 重复：${diagram.asset_id}` });
    } else {
      ids.add(diagram.asset_id);
    }

    if (!String(diagram.intent || '').trim()) {
      errors.push({ code: 'intent_empty', asset_id: label, message: '缺少 intent（这张图要让人看懂什么）' });
    }
    if (diagram.syntax !== 'mermaid') {
      errors.push({ code: 'syntax', asset_id: label, message: 'syntax 目前只支持 mermaid' });
    }

    checkDiagramSourceId(diagram, label, sourceIds, ineligibleSources, errors, {
      missingCode: 'asset_source_id',
    });

    if (!String(diagram.source || '').trim()) {
      errors.push({ code: 'source_empty', asset_id: label, message: '缺少 Mermaid 文字源 —— 图内文字将无法核查' });
      continue;
    }
    const outCheck = resolveDiagramOutputPath(manifestDir, diagram.output);
    if (!outCheck.ok) {
      errors.push({ code: outCheck.code, asset_id: label, message: outCheck.message });
      continue;
    }
    const outputAbs = outCheck.outputAbs;
    if (!existsSync(outputAbs)) {
      errors.push({ code: 'output_missing_file', asset_id: label, message: `产物不存在：${outputAbs}` });
      continue;
    }
    const fileHash = sha256(readFileSync(outputAbs));
    if (diagram.rendered_sha256 !== fileHash) {
      errors.push({
        code: 'render_hash_mismatch',
        asset_id: label,
        message: '产物 Hash 与记录不一致（文件被改过，或渲染后没更新清单）',
      });
    }

    const svg = readFileSync(outputAbs, 'utf8');
    const sourceInfo = buildSourceTokenIndex(diagram.source);
    const textTokens = extractTexts(svg).flatMap((text) =>
      Object.entries(tokenizeText(text)).flatMap(([kind, list]) => list.map((token) => ({ kind, token }))),
    );
    const strictNumbers = !DERIVES_NUMBERS.has(diagram.type || '');
    for (const { kind, token } of textTokens) {
      if (sourceHasToken(sourceInfo, kind, token)) continue;
      if (kind === 'digits' && !strictNumbers) {
        warnings.push({ code: 'derived_number', asset_id: label, message: `图里的数字 ${token} 是渲染派生的` });
        continue;
      }
      errors.push({
        code: 'text_drift',
        asset_id: label,
        message: `图里有字不在源里：「${token}」——图被改过，或源没同步`,
      });
    }

    const visual = diagram.visual_check || {};
    if (!['pending', 'passed', 'failed'].includes(visual.status)) {
      errors.push({ code: 'visual_check_status', asset_id: label, message: 'visual_check.status 无效' });
    }
    if (finalMode && visual.status !== 'passed') {
      errors.push({ code: 'visual_check_required', asset_id: label, message: '进终稿前必须真的看过这张图（visual_check.status=passed）' });
    }
    if (visual.status === 'passed' && (!String(visual.method || '').trim() || !String(visual.notes || '').trim())) {
      errors.push({ code: 'visual_check_evidence', asset_id: label, message: '视觉检查通过时必须记录 method 与 notes' });
    }

    if (assetsManifest && Array.isArray(assetsManifest.assets)) {
      const relFromAssetRoot = relative(assetRootAbs, outputAbs).split(sep).join('/');
      const asset = assetsManifest.assets.find((item) => item.path === relFromAssetRoot);
      if (!asset) {
        errors.push({
          code: 'asset_missing',
          asset_id: label,
          message: `资产清单里没有 ${relFromAssetRoot}（先跑 render-diagrams.mjs 同步）`,
        });
      } else if (!asset.sha256 || asset.sha256 !== diagram.rendered_sha256) {
        errors.push({ code: 'asset_hash_mismatch', asset_id: label, message: '资产清单的 Hash 为空或与图的 Hash 不一致' });
      }
    }

    if (copyPages && diagram.page_number) {
      const page = copyPages.find((item) => item.page_number === diagram.page_number);
      const expected = relative(copyDir, outputAbs).split(sep).join('/');
      if (!page) {
        errors.push({ code: 'copy_page_missing', asset_id: label, message: `正文里没有第 ${diagram.page_number} 页` });
      } else if (!page.imagePaths.has(outputAbs)) {
        errors.push({ code: 'copy_reference_missing', asset_id: label, message: `第 ${diagram.page_number} 页没有引用 ${expected}` });
      }
    }

    if (checkRender) pending.push({ diagram, label, expectedHash: diagram.rendered_sha256 });
  }

  if (checkRender && pending.length) {
    let pele;
    try {
      pele = await loadPele({ projectDir: resolve(manifestDir, '..'), log: () => {} });
    } catch (error) {
      errors.push({ code: 'renderer_unavailable', message: error.message });
    }
    if (pele) {
      for (const { diagram, label, expectedHash } of pending) {
        try {
          const result = renderDiagram(pele, {
            source: stripMermaidCodeFence(diagram.source),
            options: diagram.options || {},
            theme: doc.theme || {},
          });
          if (sha256(result.svg) !== expectedHash) {
            errors.push({
              code: 'render_drift',
              asset_id: label,
              message: '用这份源重新渲染，字节与记录不一致（源、主题或渲染器版本变过）',
            });
          }
        } catch (error) {
          errors.push({ code: 'render_failed', asset_id: label, message: String(error.message || error).split('\n')[0] });
        }
      }
    }
  }

  return { fatalParse: null, records: (diagrams || []).length };
}

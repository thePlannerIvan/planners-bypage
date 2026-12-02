/**
 * Zero-anchor `doc-assets/1` manifest validation & path containment helpers.
 */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, extname, resolve, sep } from 'node:path';
import { sha256 } from './cli-utils.mjs';
import { imageReferences } from './markdown-outline.mjs';

export const ASSET_CONTRACT = 'doc-assets/1';

export const isRelativeAssetPath = (value) => typeof value === 'string'
  && value.trim() !== ''
  && !/^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/|\\|~)/.test(value);

export const assetKind = (filePath) => (extname(String(filePath ?? '')).toLowerCase() === '.svg' ? 'svg' : 'bitmap');

export function resolveInside(docPath, relPath) {
  if (!isRelativeAssetPath(relPath)) return null;
  const root = dirname(resolve(docPath));
  const target = resolve(root, relPath);
  if (!target.startsWith(root + sep)) return null;
  return target;
}

export function realPathInside(docPath, file) {
  try {
    const root = realpathSync(dirname(resolve(docPath)));
    const real = realpathSync(file);
    return real.startsWith(root + sep);
  } catch {
    return false;
  }
}

export function manifestPathFor(docPath) {
  const absolute = resolve(docPath);
  const ext = extname(absolute);
  return ext ? `${absolute.slice(0, -ext.length)}.assets.json` : `${absolute}.assets.json`;
}

export function collectDocumentImageRefs(parsed) {
  const byPath = new Map();
  let occurrences = 0;
  for (const block of parsed.blocks) {
    if (block.type === 'code') continue;
    for (const ref of imageReferences(block.raw)) {
      occurrences += 1;
      const entry = byPath.get(ref.path) ?? { path: ref.path, alt: '' };
      if (!entry.alt && ref.alt) entry.alt = ref.alt;
      byPath.set(ref.path, entry);
    }
  }
  return { unique: [...byPath.values()], occurrences };
}

export function validateDocAssetsInMemory(docPath, parsed, manifestPath) {
  const errors = [];
  const push = (code, message, extra = {}) => errors.push({ code, message, ...extra });
  const doc = resolve(docPath);
  const manifestFile = resolve(manifestPath);
  const { unique: references, occurrences } = collectDocumentImageRefs(parsed);
  const checked = { doc, manifest: manifestFile, assets: occurrences };

  if (!existsSync(manifestFile)) {
    push('manifest_missing', `资产清单不存在：${manifestFile}`);
    return { valid: false, errors, checked, manifest: null };
  }
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  } catch (error) {
    push('manifest_syntax', `资产清单不是合法 JSON：${error.message}`);
    return { valid: false, errors, checked, manifest: null };
  }
  if (manifest?.contract !== ASSET_CONTRACT) {
    push('contract_version', `contract 必须是 "${ASSET_CONTRACT}"，实际 ${JSON.stringify(manifest?.contract ?? null)}`);
  }
  if (manifest?.doc !== basename(doc)) {
    push('doc_mismatch', `清单属于 ${JSON.stringify(manifest?.doc ?? null)}，不是 ${basename(doc)}`);
  }
  if (!Array.isArray(manifest?.assets)) {
    push('assets_type', 'assets 必须是数组');
    return { valid: false, errors, checked, manifest };
  }

  const entries = new Map();
  for (const [index, asset] of manifest.assets.entries()) {
    if (!asset || typeof asset !== 'object') {
      push('asset_shape', `第 ${index + 1} 个条目不是对象`, { index });
      continue;
    }
    const assetPath = typeof asset.path === 'string' ? asset.path : '';
    if (!isRelativeAssetPath(assetPath)) {
      push('asset_path', `第 ${index + 1} 个条目的 path 必须是相对路径，实际 ${JSON.stringify(asset.path ?? null)}`, { index });
      continue;
    }
    if (entries.has(assetPath)) {
      push('asset_duplicate', `资产 ${assetPath} 在清单里出现了两次`, { path: assetPath });
      continue;
    }
    entries.set(assetPath, { asset, index });
  }

  const expected = new Map(references.map((reference) => [reference.path, reference]));
  for (const reference of references) {
    const file = resolveInside(doc, reference.path);
    if (!file || !existsSync(file) || !statSync(file).isFile()) {
      push('asset_missing', `正文引用的图不存在：${reference.path}`, { path: reference.path });
      continue;
    }
    if (!realPathInside(doc, file)) {
      push('asset_path', `图片指向文档目录之外：${reference.path}`, { path: reference.path });
      continue;
    }
    if (!entries.has(reference.path)) {
      push('asset_unregistered', `正文引用了 ${reference.path}，但清单里没有登记`, { path: reference.path });
    }
  }

  for (const [assetPath, { asset, index }] of entries) {
    const reference = expected.get(assetPath);
    if (!reference) {
      push('asset_unreferenced', `清单里的 ${assetPath} 没有被正文引用`, { path: assetPath, index });
      continue;
    }
    const file = resolveInside(doc, assetPath);
    if (!file || !existsSync(file) || !statSync(file).isFile()) {
      push('asset_missing', `清单里的 ${assetPath} 指向的文件不存在`, { path: assetPath, index });
      continue;
    }
    const bytes = readFileSync(file);
    if (asset.kind !== assetKind(assetPath)) {
      push('asset_kind', `${assetPath} 的 kind 应为 ${assetKind(assetPath)}，实际 ${JSON.stringify(asset.kind ?? null)}`, { path: assetPath, index });
    }
    if (!asset.sha256 || asset.sha256 !== sha256(bytes)) {
      push('asset_hash_mismatch', `${assetPath} 的 sha256 与磁盘文件不一致；文件被换过或清单过期`, { path: assetPath, index });
    }
    if (asset.bytes !== bytes.length) {
      push('asset_bytes_mismatch', `${assetPath} 的 bytes 应为 ${bytes.length}，实际 ${JSON.stringify(asset.bytes ?? null)}`, { path: assetPath, index });
    }
    if (!Array.isArray(asset.anchors) || asset.anchors.length !== 0) {
      push('asset_anchors', `${assetPath} 绑定的块身份应为 []，实际 ${JSON.stringify(asset.anchors ?? null)}`, { path: assetPath, index });
    }
    if ((asset.alt ?? '') !== reference.alt) {
      push('asset_alt', `${assetPath} 的 alt 应为 ${JSON.stringify(reference.alt)}，实际 ${JSON.stringify(asset.alt ?? null)}`, { path: assetPath, index });
    }
    if ('replaced_from_sha256' in asset) {
      const previous = asset.replaced_from_sha256;
      if (typeof previous !== 'string' || !/^[0-9a-f]{64}$/.test(previous)) {
        push('asset_lineage', `${assetPath} 的 replaced_from_sha256 必须是 64 位小写十六进制`, { path: assetPath, index });
      } else if (previous === asset.sha256) {
        push('asset_lineage', `${assetPath} 的 replaced_from_sha256 不能等于当前 sha256`, { path: assetPath, index });
      }
    }
  }

  return { valid: errors.length === 0, errors, checked, manifest };
}

export function loadStandaloneAssetsManifest(targetAssets, errors) {
  if (!existsSync(targetAssets)) {
    errors.push({ code: 'asset_manifest_missing', message: `找不到资产清单：${targetAssets}` });
    return null;
  }
  try {
    const loaded = JSON.parse(readFileSync(targetAssets, 'utf8'));
    if (loaded.contract !== ASSET_CONTRACT || !Array.isArray(loaded.assets)) {
      errors.push({ code: 'asset_manifest_shape', message: '资产清单必须为 doc-assets/1（含 assets 数组）' });
    }
    return loaded;
  } catch (error) {
    errors.push({ code: 'manifest_syntax', message: `资产清单不是合法 JSON：${error.message}` });
    return null;
  }
}

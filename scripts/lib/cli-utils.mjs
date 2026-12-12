/**
 * Shared CLI argument parsing, SHA-256, atomic file write, and source-index loading helpers.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

export function writeAtomic(file, content) {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.tmp-${process.pid}`;
  writeFileSync(temp, content);
  renameSync(temp, file);
}

export function parseCliArgs(argv, { valueFlags = new Set(), boolFlags = new Set(), collectPositionals = true } = {}) {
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
    if (collectPositionals) positionals.push(token);
  }
  return { ok: true, flags, positionals };
}

export function loadSourceIds({ explicitPath = null, fallbackDir = null } = {}) {
  const explicit = explicitPath ? resolve(explicitPath) : null;
  const resolved = explicit
    ?? (fallbackDir && existsSync(join(fallbackDir, 'source-index.json'))
      ? join(fallbackDir, 'source-index.json')
      : null);

  if (explicit && (!existsSync(explicit) || !statSync(explicit).isFile())) {
    return { ok: false, code: 'source_index_missing', message: `找不到来源台账：${explicit}`, sourceIds: null, ineligibleSources: null };
  }
  if (!resolved) {
    return { ok: true, sourceIds: null, ineligibleSources: null };
  }
  try {
    const idx = JSON.parse(readFileSync(resolved, 'utf8'));
    const sourceIds = new Set();
    const ineligibleSources = new Map();
    for (const s of idx.sources || []) {
      const sid = typeof s?.source_id === 'string' ? s.source_id.trim() : '';
      if (!sid) continue;
      const covStatus = String(s.coverage?.status ?? s.status ?? '').trim().toLowerCase();
      const readScope = String(s.coverage?.read_scope ?? s.coverage?.scope ?? s.read_scope ?? '').trim().toLowerCase();
      const prov = String(s.provenance ?? '').trim();
      if (covStatus === 'excluded') {
        ineligibleSources.set(sid, '该来源已排除（excluded），不得作为示意图事实依据');
      } else if (covStatus === 'unread' || readScope === 'unread') {
        ineligibleSources.set(sid, '该来源尚未核读（unread），不得作为示意图事实依据');
      } else if (prov === 'unverified_summary' || prov === 'summary' || prov === 'unverified') {
        ineligibleSources.set(sid, `该来源为无原件摘要（provenance=${prov}），不得作为示意图事实依据`);
      } else if (idx.contract_version !== 'source-index/2.0.0' && !prov) {
        ineligibleSources.set(sid, '该来源缺少合法来源等级（provenance），不得作为示意图事实依据');
      } else {
        sourceIds.add(sid);
      }
    }
    return { ok: true, sourceIds, ineligibleSources };
  } catch (error) {
    return { ok: false, code: 'source_index_parse', message: `来源台账不是合法 JSON：${error.message}`, sourceIds: null, ineligibleSources: null };
  }
}

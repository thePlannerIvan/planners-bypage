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
    return { ok: false, code: 'source_index_missing', message: `找不到来源索引：${explicit}`, sourceIds: null };
  }
  if (!resolved) {
    return { ok: true, sourceIds: null };
  }
  try {
    const idx = JSON.parse(readFileSync(resolved, 'utf8'));
    const sourceIds = new Set((idx.sources || []).map((s) => s.source_id).filter(Boolean));
    return { ok: true, sourceIds };
  } catch (error) {
    return { ok: false, code: 'source_index_parse', message: `来源索引不是合法 JSON：${error.message}`, sourceIds: null };
  }
}

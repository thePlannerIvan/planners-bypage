#!/usr/bin/env node
/**
 * Bypage 薄内核结构交接门禁（planners-doc/2，doc: by-page）。
 * 单文件零外部依赖，仅校验机器交接必需的 5 条确定性不变式。
 */
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONTRACT = 'planners-doc/2';
const DOC_KIND = 'by-page';
const KNOWN_FRONT_KEYS = new Set(['contract', 'doc', 'project']);
const SECTIONS = ['正文', '口播', '制作'];
const USAGE = '用法：node scripts/check.mjs <by-page.md> [--text] [--help]';
const HELP = `${USAGE}\n\n参数：\n  <by-page.md>   待校验的逐页正文纯净文档（${CONTRACT}，doc: ${DOC_KIND}）\n  --text         以可读文本输出错误与告警（默认输出 JSON 回执）\n  -h, --help     显示本帮助信息并退出\n\n退出码：0 合规（允许警告） / 1 不合规 / 2 参数或文件错误\n`;

const HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?[ \t]*$/;
const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const FENCE_CLOSE_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
const QUOTE_RE = /^[ \t]*>/;
const CALLOUT_RE = /^\[![A-Za-z0-9_-]+\]/;
const PRIVATE_ANCHOR_RE = /<!--\s*b:[A-Za-z0-9_.-]+\s*-->/g;
const IMAGE_RE = /!\[((?:\\.|[^\]\\])*)\]\(\s*(?:<([^>\n]+)>|([^\s)]+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;
const NON_RELATIVE_RE = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/|\/|\\|~)/;

const isCallout = (block) => CALLOUT_RE.test(block.lines.map((l) => l.replace(QUOTE_RE, '').trim()).find(Boolean) ?? '');
const lineOffset = (text, idx) => (text.slice(0, idx).match(/\n/g) ?? []).length;

function stripInlineCode(text) {
  let out = '';
  for (let i = 0; i < text.length;) {
    if (text[i] !== '`') { out += text[i++]; continue; }
    let n = 0;
    while (text[i + n] === '`') n += 1;
    let j = i + n;
    let close = -1;
    while (j < text.length) {
      if (text[j] !== '`') { j += 1; continue; }
      let run = 0;
      while (text[j + run] === '`') run += 1;
      if (run === n) { close = j; break; }
      j += run;
    }
    if (close !== -1) { out += text.slice(i, close + n).replace(/[^\n]/g, ' '); i = close + n; }
    else { out += text.slice(i, i + n); i += n; }
  }
  return out;
}

function parseYamlScalar(raw) {
  const s = raw.trim();
  if (!s || s.startsWith('#')) return { ok: true, value: '' };
  if (s[0] === '"' || s[0] === "'") {
    const q = s[0];
    let out = '';
    for (let i = 1; i < s.length; i += 1) {
      if (q === '"' && s[i] === '\\') {
        if (++i >= s.length) return { ok: false };
        out += s[i] === 'n' ? '\n' : s[i] === 'r' ? '\r' : s[i] === 't' ? '\t' : s[i];
      } else if (s[i] === q) {
        if (q === "'" && s[i + 1] === "'") { out += "'"; i += 1; continue; }
        const rest = s.slice(i + 1).trim();
        return !rest || rest.startsWith('#') ? { ok: true, value: out } : { ok: false };
      } else out += s[i];
    }
    return { ok: false };
  }
  const idx = s.search(/[ \t]#/);
  return { ok: true, value: (idx === -1 ? s : s.slice(0, idx)).trimEnd() };
}

function parseFrontmatter(lines, err, warn) {
  const front = Object.create(null);
  if (lines[0]?.trim() !== '---') {
    err('front_matter_missing', '文档头缺失：第一行必须是 ---', 1);
    return { front, bodyStart: 0, unclosed: false };
  }
  const end = lines.findIndex((l, idx) => idx > 0 && l.trim() === '---');
  if (end === -1) {
    err('front_matter_unclosed', '文档头没有闭合的 ---', 1);
    return { front, bodyStart: lines.length, unclosed: true };
  }
  for (let i = 1; i < end; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const m = lines[i].match(/^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/);
    if (!m) { err('front_matter_syntax', `文档头只接受 key: value，实际是 ${JSON.stringify(lines[i])}`, i + 1); continue; }
    const scalar = parseYamlScalar(m[2]);
    if (!scalar.ok) { err('front_matter_syntax', `文档头字段 ${m[1]} 引号未闭合或语法无效`, i + 1); continue; }
    if (Object.hasOwn(front, m[1])) { err('front_matter_duplicate', `文档头字段 ${m[1]} 出现了两次`, i + 1); continue; }
    front[m[1]] = scalar.value;
    if (!KNOWN_FRONT_KEYS.has(m[1])) warn('front_matter_unknown', `文档头包含未定义字段 ${m[1]}，门禁会忽略它`, i + 1);
  }
  if (front.contract !== CONTRACT) err('contract_version', `contract 必须是 "${CONTRACT}"，实际 ${JSON.stringify(front.contract ?? null)}`, 1);
  if (front.doc !== DOC_KIND) err('doc_kind', `doc 必须是 "${DOC_KIND}"，实际 ${JSON.stringify(front.doc ?? null)}`, 2);
  if (!front.project?.trim()) err('project_required', 'project 不能为空', 1);
  return { front, bodyStart: end + 1, unclosed: false };
}

function validate(raw, docPath) {
  const lines = String(raw ?? '').replace(/^\uFEFF/, '').split(/\r?\n/);
  const errors = [];
  const warnings = [];
  const err = (code, message, line, extra) => errors.push({ code, message, line, ...extra });
  const warn = (code, message, line, extra) => warnings.push({ code, message, line, ...extra });
  const { front, bodyStart, unclosed } = parseFrontmatter(lines, err, warn);

  const rootDir = dirname(docPath);
  const rootPrefix = rootDir.endsWith(sep) ? rootDir : `${rootDir}${sep}`;
  const realRoot = realpathSync(rootDir);
  const realPrefix = realRoot.endsWith(sep) ? realRoot : `${realRoot}${sep}`;

  let chapters = 0; let pages = 0; let pagesWithSections = 0; let sourceBlocks = 0; let images = 0;
  let chapter = null; let page = null; let openBlock = null; let openFence = null;

  const pageLabel = (p) => `章节「${p.chapterTitle ?? '未分章'}」第 ${p.index} 页「${p.title}」`;
  const scanInline = (blockLines, startLine, targetPage) => {
    const masked = stripInlineCode(blockLines.join('\n'));
    const ctx = targetPage ? { page: pageLabel(targetPage) } : undefined;
    for (const m of masked.matchAll(PRIVATE_ANCHOR_RE)) {
      err('private_anchor_leaked', `纯净文档禁止残留编辑器私有磁盘锚点：${m[0]}`, startLine + lineOffset(masked, m.index), ctx);
    }
    for (const m of masked.matchAll(IMAGE_RE)) {
      const target = (m[2] ?? m[3] ?? '').trim();
      if (!target) continue;
      images += 1;
      const line = startLine + lineOffset(masked, m.index);
      if (NON_RELATIVE_RE.test(target)) { err('image_not_relative', `图片必须使用相对路径，实际是 ${JSON.stringify(target)}`, line, ctx); continue; }
      const abs = resolve(rootDir, target);
      if (!abs.startsWith(rootPrefix)) { err('image_outside_doc_dir', `图片路径不得越出文档所在目录：${target}`, line, ctx); continue; }
      let stat;
      try { stat = statSync(abs); } catch { err('image_missing', `图片不存在：${target}`, line, ctx); continue; }
      let real = null;
      try { real = realpathSync(abs); } catch { real = null; }
      if (!real?.startsWith(realPrefix)) { err('image_outside_doc_dir', `图片路径通过符号链接越出文档所在目录：${target}`, line, ctx); continue; }
      if (!stat.isFile()) { err('image_not_file', `图片路径不是常规文件：${target}`, line, ctx); continue; }
      if (!(stat.size > 0)) err('image_empty', `图片文件为空（0 字节）：${target}`, line, ctx);
    }
  };
  const flushBlock = () => {
    if (!openBlock) return;
    scanInline(openBlock.lines, openBlock.startLine, page);
    if (page) page.blocks.push(openBlock);
    openBlock = null;
  };
  const finishPage = () => {
    flushBlock();
    if (!page) return;
    const ctx = { page: pageLabel(page) };
    const { blocks } = page;
    for (let i = blocks.length - 1; i >= 0; i -= 1) {
      if (blocks[i].type === 'quote' && !isCallout(blocks[i])) { blocks[i].trailingSource = true; sourceBlocks += 1; }
      else break;
    }
    const firstSecIdx = blocks.findIndex((b) => b.type === 'heading' && b.level === 3);
    for (const b of (firstSecIdx === -1 ? blocks : blocks.slice(0, firstSecIdx))) {
      if ((firstSecIdx === -1 && b.trailingSource) || (b.type === 'heading' && b.level >= 4 && SECTIONS.includes(b.title))) continue;
      err('page_content_before_section', '页内内容必须写在 ### 正文 / 口播 / 制作 小节内，首个 ### 之前不能有游离内容', b.startLine, ctx);
    }
    const seen = new Set(); let maxRank = -1; let bodyIdx = -1;
    for (let i = 0; i < blocks.length; i += 1) {
      const b = blocks[i];
      if (b.type !== 'heading') continue;
      if (b.level >= 4) {
        if (SECTIONS.includes(b.title)) err('page_section_level', `页内小节「${b.title}」必须使用三级标题（### ${b.title}），实际是 ${'#'.repeat(b.level)}`, b.startLine, ctx);
        continue;
      }
      const rank = SECTIONS.indexOf(b.title);
      if (rank === -1) {
        const hint = b.title.toLowerCase() === 'sources' ? '出处不再是标题块：来源写成页末连续的引用（> …），位置就是语义' : `页内小节只认「${SECTIONS.join(' / ')}」`;
        err('page_section_unknown', `${hint}；「${b.title}」不是合法小节`, b.startLine, ctx);
        continue;
      }
      if (seen.has(b.title)) { err('page_section_duplicate', `「${b.title}」小节在本页出现了两次`, b.startLine, ctx); continue; }
      seen.add(b.title);
      if (rank < maxRank) err('page_section_order', `分节顺序必须为 ${SECTIONS.join(' → ')}；「${b.title}」位置颠倒`, b.startLine, ctx);
      else maxRank = rank;
      if (b.title === '正文') bodyIdx = i;
    }
    if (bodyIdx === -1) {
      err('page_section_missing', '每页必须包含「正文」小节（### 正文）', page.line, { ...ctx, field: '正文' });
    } else {
      pagesWithSections += 1;
      let hasBody = false;
      for (let i = bodyIdx + 1; i < blocks.length && !(blocks[i].type === 'heading' && blocks[i].level === 3); i += 1) {
        if (!blocks[i].trailingSource) { hasBody = true; break; }
      }
      if (!hasBody) err('page_body_empty', '正文不能为空：扣除页末出处后须保留实际页面内容', blocks[bodyIdx].startLine, ctx);
    }
    page = null;
  };

  for (let i = bodyStart; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNo = i + 1;
    if (openFence) {
      const close = line.match(FENCE_CLOSE_RE);
      if (close && close[1][0] === openFence.char && close[1].length >= openFence.len) {
        if (page) page.blocks.push({ type: 'code', startLine: openFence.startLine, lines: [] });
        openFence = null;
      }
      continue;
    }
    if (line.trim() === '') { flushBlock(); continue; }
    const fence = line.match(FENCE_OPEN_RE);
    if (fence && !(fence[1][0] === '`' && fence[2].includes('`'))) {
      flushBlock();
      openFence = { char: fence[1][0], len: fence[1].length, startLine: lineNo };
      continue;
    }
    const hm = line.match(HEADING_RE);
    if (hm) {
      flushBlock();
      const level = hm[1].length;
      const title = (hm[2] ?? '').replace(/[ \t]+#+[ \t]*$/, '').trim();
      if (!title) err('heading_empty', `${'#'.repeat(level)} 标题不能为空`, lineNo, page && level >= 3 ? { page: pageLabel(page) } : undefined);
      if (level === 1) {
        finishPage(); scanInline([line], lineNo, null);
        chapters += 1; chapter = { title, pageCount: 0 };
      } else if (level === 2) {
        finishPage(); pages += 1;
        if (!chapter) err('page_without_chapter', '## 页必须写在 # 章节之内', lineNo);
        page = { chapterTitle: chapter?.title ?? null, index: chapter ? ++chapter.pageCount : pages, title, line: lineNo, blocks: [] };
        scanInline([line], lineNo, page);
      } else {
        scanInline([line], lineNo, page);
        if (page && title) page.blocks.push({ type: 'heading', level, title, startLine: lineNo, lines: [line] });
      }
      continue;
    }
    if (!openBlock) openBlock = { type: QUOTE_RE.test(line) ? 'quote' : 'text', startLine: lineNo, lines: [line] };
    else { openBlock.lines.push(line); if (!QUOTE_RE.test(line)) openBlock.type = 'text'; }
  }
  if (openFence) {
    err('code_unclosed', '代码围栏未闭合', openFence.startLine, page ? { page: pageLabel(page) } : undefined);
    if (page) page.blocks.push({ type: 'code', startLine: openFence.startLine, lines: [] });
  }
  finishPage();
  if (!unclosed && pages === 0) err('document_without_pages', '文档至少需要包含一个 ## 页', 1);

  const normalize = (list) => [...new Map(list.map((x) => [JSON.stringify(x), x])).values()]
    .sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || a.code.localeCompare(b.code));
  const finalErrors = normalize(errors);
  const finalWarnings = normalize(warnings);

  return {
    contract: CONTRACT,
    valid: finalErrors.length === 0,
    errors: finalErrors,
    warnings: finalWarnings,
    checked: {
      path: docPath,
      contract: front.contract ?? null,
      doc: front.doc ?? null,
      project: front.project ?? null,
      chapters,
      pages,
      pages_with_sections: pagesWithSections,
      source_blocks: sourceBlocks,
      images,
    },
  };
}

function main() {
  let textMode = false; let afterDash = false;
  const positionals = [];
  for (const token of process.argv.slice(2)) {
    if (!afterDash && token === '--') { afterDash = true; continue; }
    if (!afterDash && (token === '--help' || token === '-h')) { process.stdout.write(HELP); process.exit(0); }
    if (!afterDash && token === '--text') { textMode = true; continue; }
    if (!afterDash && token.startsWith('-')) { console.error(`未知参数：${token}\n${USAGE}`); process.exit(2); }
    positionals.push(token);
  }
  if (positionals.length !== 1) { console.error(USAGE); process.exit(2); }

  const docPath = resolve(positionals[0]);
  let raw;
  try {
    if (!statSync(docPath).isFile()) { console.error(`文档路径不是常规文件：${docPath}`); process.exit(2); }
    raw = readFileSync(docPath, 'utf8');
  } catch (e) { console.error(`无法读取文档：${docPath}（${e.message}）`); process.exit(2); }

  const receipt = validate(raw, docPath);
  if (textMode) {
    const fmt = (kind, item) => {
      const where = [item.line ? `行 ${item.line}` : null, item.page].filter(Boolean).join(' · ');
      console.log(`${kind} [${item.code}] ${where ? `${where}：` : ''}${item.message}`);
    };
    receipt.warnings.forEach((w) => fmt('WARN ', w));
    receipt.errors.forEach((e) => fmt('ERROR', e));
    const c = receipt.checked;
    console.log(receipt.valid
      ? `\n合规：${c.chapters} 章 ${c.pages} 页；${c.pages_with_sections} 页含正文、${c.source_blocks} 条页末出处、${c.images} 处图片；${receipt.warnings.length} 个警告`
      : `\n不合规：${receipt.errors.length} 个错误、${receipt.warnings.length} 个警告`);
  } else {
    console.log(JSON.stringify(receipt, null, 2));
  }
  process.exit(receipt.valid ? 0 : 1);
}

const isMain = (() => {
  try { return Boolean(process.argv[1]) && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); }
  catch { return false; }
})();

if (isMain) main();

/**
 * 纯无锚点 Markdown 大纲与块解析器（单次扫描，零外部依赖）。
 *
 * 供 Bypage 与 Proposal 进程内直接解析文档头、`#` 章节、`##` 页、
 * `###`–`######` 小节、列表、图片、表格、代码块围栏与页末连续 `>` 出处，
 * 不写入也不依赖磁盘块锚点（同时兼容读取过渡期行尾旧锚点）。
 */
import { existsSync, realpathSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';

export const VERSION = 'planners-doc/2';

export const TYPE_NAMES = {
  paragraph: '段落',
  heading: '标题',
  list: '列表项',
  image: '图片',
  table: '表格',
  code: '代码',
  quote: '引用',
  html: '原始 HTML',
  rule: '分隔线',
};

const HEADING_RE = /^(#{1,6})[ \t]+(.*)$/;
const EMPTY_HEADING_RE = /^(#{1,6})[ \t]*$/;
const FENCE_OPEN_RE = /^[ \t]*(`{3,}|~{3,})(.*)$/;
const FENCE_CLOSE_RE = /^[ \t]*(`{3,}|~{3,})[ \t]*$/;
const QUOTE_RE = /^[ \t]*>/;
const LIST_RE = /^(\s*)([-*+]|\d+[.)])[ \t]+(.*)$/;
const IMAGE_ONLY_RE = /^!\[([^\]]*)\]\(\s*(?:<([^>\n]+)>|([^\s)]+))(?:\s+["']([^"']*)["'])?\s*\)[ \t]*$/;
const IMAGE_RE = /!\[([^\]]*)\]\(\s*(?:<([^>\n]+)>|([^\s)]+))(?:\s+["']([^"']*)["'])?\s*\)/g;
const TABLE_DELIMITER_RE = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/;
const HR_RE = /^(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const RAW_HTML_RE = /^<([a-zA-Z][a-zA-Z0-9-]*)(?:\s[^>]*)?\/?>/;
const SETEXT_RE = /^=+\s*$/;
const TRAILING_LEGACY_ANCHOR_RE = /[ \t]*<!--\s*(b:[0-9a-f]{6,12})\s*-->[ \t]*$/;
const LEGACY_ANCHOR_ONLY_RE = /^[ \t]*<!--\s*(b:[0-9a-f]{6,12})\s*-->[ \t]*$/;

const BLOCK_TAGS = new Set([
  'address', 'article', 'aside', 'blockquote', 'canvas', 'details', 'div', 'dl', 'fieldset',
  'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header',
  'hr', 'iframe', 'img', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'script', 'section', 'style',
  'summary', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul', 'video',
]);

const KNOWN_FRONT_KEYS = ['contract', 'doc', 'project'];

/** 用空格遮罩等长反引号包裹的行内代码片段（支持双反引号等嵌套写法）。 */
export function stripInlineCode(text) {
  const str = String(text ?? '');
  let out = '';
  let i = 0;
  while (i < str.length) {
    if (str[i] !== '`') {
      out += str[i];
      i += 1;
      continue;
    }
    let openLen = 0;
    while (i + openLen < str.length && str[i + openLen] === '`') openLen += 1;
    let j = i + openLen;
    let closeStart = -1;
    while (j < str.length) {
      if (str[j] !== '`') {
        j += 1;
        continue;
      }
      let runLen = 0;
      while (j + runLen < str.length && str[j + runLen] === '`') runLen += 1;
      if (runLen === openLen) {
        closeStart = j;
        break;
      }
      j += runLen;
    }
    if (closeStart !== -1) {
      out += ' '.repeat(closeStart + openLen - i);
      i = closeStart + openLen;
    } else {
      out += str.slice(i, i + openLen);
      i += openLen;
    }
  }
  return out;
}

/** 提取非行内代码中的标准 Markdown 图片引用。 */
export function imageReferences(raw) {
  const probe = stripInlineCode(raw);
  return [...probe.matchAll(IMAGE_RE)]
    .map((match) => ({
      alt: match[1] ?? '',
      path: (match[2] ?? match[3] ?? '').trim(),
      title: match[4] ?? '',
    }))
    .filter((reference) => reference.path !== '');
}

function extractLegacyAnchorSuffix(line) {
  const probe = stripInlineCode(line);
  const match = TRAILING_LEGACY_ANCHOR_RE.exec(probe);
  if (!match) return { line, anchor: undefined };
  return {
    line: line.slice(0, match.index).replace(/[ \t]+$/, ''),
    anchor: match[1],
  };
}

/** 解析 YAML frontmatter 值（支持双引号转义、单引号双写转义与末尾注释）。 */
export function parseYamlScalar(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: '' };

  if (trimmed.startsWith('"')) {
    let out = '';
    let escaped = false;
    for (let i = 1; i < trimmed.length; i += 1) {
      const ch = trimmed[i];
      if (escaped) {
        if (ch === 'n') out += '\n';
        else if (ch === 'r') out += '\r';
        else if (ch === 't') out += '\t';
        else out += ch;
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        const rest = trimmed.slice(i + 1).trim();
        if (rest && !rest.startsWith('#')) return { ok: false };
        return { ok: true, value: out };
      }
      out += ch;
    }
    return { ok: false };
  }

  if (trimmed.startsWith("'")) {
    let out = '';
    for (let i = 1; i < trimmed.length; i += 1) {
      const ch = trimmed[i];
      if (ch === "'") {
        if (trimmed[i + 1] === "'") {
          out += "'";
          i += 1;
          continue;
        }
        const rest = trimmed.slice(i + 1).trim();
        if (rest && !rest.startsWith('#')) return { ok: false };
        return { ok: true, value: out };
      }
      out += ch;
    }
    return { ok: false };
  }

  if (trimmed.startsWith('#')) return { ok: true, value: '' };
  for (let i = 1; i < trimmed.length; i += 1) {
    if (trimmed[i] === '#' && (trimmed[i - 1] === ' ' || trimmed[i - 1] === '\t')) {
      return { ok: true, value: trimmed.slice(0, i).trimEnd() };
    }
  }
  return { ok: true, value: trimmed };
}

function parseFrontmatter(lines, pushError, pushWarning, { expectedDoc = null } = {}) {
  const front = {};
  let bodyStart = 0;
  let closed = false;

  if (lines[0]?.trim() !== '---') {
    pushError('front_matter_missing', '文档头缺失：第一行必须是 ---', { line: 1 });
    return { front, bodyStart, closed };
  }

  let end = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === '---') {
      end = i;
      break;
    }
  }
  if (end === -1) {
    pushError('front_matter_unclosed', '文档头没有闭合的 ---', { line: 1 });
    return { front, bodyStart: lines.length, closed };
  }

  closed = true;
  bodyStart = end + 1;
  for (let i = 1; i < end; i += 1) {
    const line = lines[i];
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    const match = line.match(/^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/);
    if (!match) {
      pushError('front_matter_syntax', `文档头只接受 key: value，实际是 ${JSON.stringify(line)}`, { line: i + 1 });
      continue;
    }
    const key = match[1];
    const scalar = parseYamlScalar(match[2]);
    if (!scalar.ok) {
      pushError('front_matter_syntax', `文档头字段 ${key} 引号未闭合或语法无效`, { line: i + 1 });
      continue;
    }
    if (Object.hasOwn(front, key)) {
      pushError('front_matter_duplicate', `文档头字段 ${key} 出现了两次`, { line: i + 1 });
    } else {
      front[key] = scalar.value;
    }
  }

  for (const key of Object.keys(front)) {
    if (!KNOWN_FRONT_KEYS.includes(key)) {
      pushWarning('front_matter_unknown', `文档头有契约未定义的字段 ${key}；校验器会忽略它`, { line: 1 });
    }
  }
  if (front.contract !== VERSION) {
    pushError('contract_version', `contract 必须是 "${VERSION}"，实际 ${JSON.stringify(front.contract ?? null)}`, { line: 1 });
  }
  if (expectedDoc) {
    if (front.doc !== expectedDoc) {
      pushError('doc_kind', `doc 必须是 "${expectedDoc}"，实际 ${JSON.stringify(front.doc ?? null)}`, { line: 2 });
    }
  } else if (!['storyline', 'by-page'].includes(front.doc)) {
    pushError('doc_kind', `doc 只能是 storyline / by-page，实际 ${JSON.stringify(front.doc ?? null)}`, { line: 2 });
  }
  if (!front.project || front.project.trim() === '') {
    pushError('project_required', 'project 不能为空', { line: 1 });
  }

  return { front, bodyStart, closed };
}

/**
 * 解析无锚点 `planners-doc/2` 大纲文档。
 *
 * @param {string} raw
 * @param {{docDir?: string|null, checkImages?: boolean, expectedDoc?: string|null}} [options]
 */
export function parseMarkdownOutline(raw, options = {}) {
  const { docDir = null, checkImages = docDir !== null, expectedDoc = null } = options;
  const text = String(raw ?? '').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  const errors = [];
  const warnings = [];
  const pushError = (code, message, context = {}) => errors.push({ code, message, ...context });
  const pushWarning = (code, message, context = {}) => warnings.push({ code, message, ...context });

  const { front, bodyStart } = parseFrontmatter(lines, pushError, pushWarning, { expectedDoc });

  const state = { chapters: [], pages: [], blocks: [], chapter: null, page: null };
  let open = null;

  const pageLabel = (page = state.page) => {
    if (!page) return null;
    const chapter = page.chapter ? `章节「${page.chapter.title}」` : '未命名章节';
    return `${chapter}第 ${page.index} 页「${page.title}」`;
  };
  const blockLabel = (block) => {
    if (!block) return null;
    if (block.structural && block.level === 2 && block.ownPage) return `页「${block.ownPage.title}」`;
    return block.anchor ?? `第 ${block.index} 块（${TYPE_NAMES[block.type] ?? block.type}）`;
  };

  const addBlock = (block) => {
    block.index = state.page ? state.page.blocks.length + 1 : state.blocks.length + 1;
    block.page = state.page;
    block.chapter = state.chapter;
    block.raw = block.lines.join('\n');
    state.blocks.push(block);
    if (state.page) {
      state.page.blocks.push(block);
    } else {
      pushError('block_outside_page', `${TYPE_NAMES[block.type] ?? block.type}必须写在某个 ## 页里`, {
        line: block.startLine,
        block: blockLabel(block),
      });
    }
    return block;
  };

  const closeOpen = () => {
    if (!open) return null;
    const block = open;
    open = null;
    if (block.type === 'code' && !block.closed) {
      pushError('code_unclosed', '代码围栏没有闭合', {
        line: block.startLine,
        page: pageLabel(),
        block: `第 ${state.page ? state.page.blocks.length + 1 : state.blocks.length + 1} 块（代码）`,
      });
    } else if (block.type !== 'code') {
      const stripped = extractLegacyAnchorSuffix(block.lines[block.lines.length - 1]);
      block.lines[block.lines.length - 1] = stripped.line;
      if (stripped.anchor) block.anchor = stripped.anchor;
    }
    return addBlock(block);
  };

  const seenChapterTitles = new Map();
  const seenPageTitlesByChapter = new WeakMap();
  const seenSubheadingsByPage = new WeakMap();

  const recordHeading = (level, rawLine, lineNo) => {
    const match = rawLine.match(HEADING_RE);
    const titleStripped = extractLegacyAnchorSuffix(match[2].trim());
    const title = titleStripped.line.trim();
    const lineStripped = extractLegacyAnchorSuffix(rawLine);
    if (title === '') {
      pushError('heading_empty', `${'#'.repeat(level)} 标题不能为空`, { line: lineNo, page: pageLabel() });
    }
    const structural = level <= 2;
    const block = {
      type: 'heading',
      level,
      text: title,
      structural,
      startLine: lineNo,
      endLine: lineNo,
      lines: [lineStripped.line],
      ...(lineStripped.anchor ? { anchor: lineStripped.anchor } : {}),
    };
    block.raw = block.lines.join('\n');

    if (level === 1) {
      if (title && seenChapterTitles.has(title)) {
        pushWarning('heading_duplicate', `章节标题「${title}」与第 ${seenChapterTitles.get(title)} 行重复`, {
          line: lineNo,
          block: `章节「${title}」`,
        });
      } else if (title) {
        seenChapterTitles.set(title, lineNo);
      }
      state.chapter = { title, line: lineNo, index: state.chapters.length + 1, pages: [], block };
      state.chapters.push(state.chapter);
      state.page = null;
      block.index = state.blocks.length + 1;
      block.page = null;
      block.chapter = state.chapter;
      state.blocks.push(block);
      return;
    }

    if (level === 2) {
      if (!state.chapter) pushError('page_without_chapter', '## 页必须写在 # 章节里', { line: lineNo });
      if (state.chapter && title) {
        let seenPages = seenPageTitlesByChapter.get(state.chapter);
        if (!seenPages) {
          seenPages = new Map();
          seenPageTitlesByChapter.set(state.chapter, seenPages);
        }
        if (seenPages.has(title)) {
          pushWarning('heading_duplicate', `页标题「${title}」与第 ${seenPages.get(title)} 行重复`, {
            line: lineNo,
            block: `页「${title}」`,
          });
        } else {
          seenPages.set(title, lineNo);
        }
      }
      const page = {
        index: state.chapter ? state.chapter.pages.length + 1 : state.pages.length + 1,
        title,
        line: lineNo,
        chapter: state.chapter,
        blocks: [],
        sources: [],
        block,
      };
      if (state.chapter) state.chapter.pages.push(page);
      state.pages.push(page);
      state.page = page;
      block.index = state.blocks.length + 1;
      block.page = null;
      block.ownPage = page;
      block.chapter = state.chapter;
      state.blocks.push(block);
      return;
    }

    if (state.page && title) {
      let seenSubs = seenSubheadingsByPage.get(state.page);
      if (!seenSubs) {
        seenSubs = new Map();
        seenSubheadingsByPage.set(state.page, seenSubs);
      }
      const key = `${level}:${title}`;
      if (seenSubs.has(key)) {
        pushWarning('heading_duplicate', `页内标题「${title}」与第 ${seenSubs.get(key)} 行重复`, {
          line: lineNo,
          page: pageLabel(state.page),
          block: `标题「${title}」`,
        });
      } else {
        seenSubs.set(key, lineNo);
      }
    }
    addBlock(block);
  };

  for (let i = bodyStart; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNo = i + 1;
    const trimmed = line.trim();

    if (open?.type === 'code') {
      const close = line.match(FENCE_CLOSE_RE);
      if (close && close[1][0] === open.fenceChar && close[1].length >= open.fenceLen) {
        open.closed = true;
        open.endLine = lineNo;
        open.lines.push(line);
        closeOpen();
        continue;
      }
      open.lines.push(line);
      open.endLine = lineNo;
      continue;
    }

    if (trimmed === '') {
      closeOpen();
      continue;
    }

    const anchorOnly = line.match(LEGACY_ANCHOR_ONLY_RE);
    if (anchorOnly) {
      closeOpen();
      const prev = state.blocks.at(-1);
      if (prev && !prev.anchor && prev.endLine + 1 === lineNo) {
        prev.anchor = anchorOnly[1];
      }
      continue;
    }

    const fenceStart = line.match(FENCE_OPEN_RE);
    if (fenceStart && !(fenceStart[1][0] === '`' && fenceStart[2].includes('`'))) {
      closeOpen();
      open = {
        type: 'code',
        fenceChar: fenceStart[1][0],
        fenceLen: fenceStart[1].length,
        startLine: lineNo,
        endLine: lineNo,
        lines: [line],
        closed: false,
      };
      continue;
    }

    if (EMPTY_HEADING_RE.test(line)) {
      closeOpen();
      const empty = line.match(EMPTY_HEADING_RE);
      pushError('heading_empty', `${'#'.repeat(empty[1].length)} 标题不能为空`, { line: lineNo, page: pageLabel() });
      continue;
    }

    if (HEADING_RE.test(line)) {
      closeOpen();
      const match = line.match(HEADING_RE);
      recordHeading(match[1].length, line, lineNo);
      continue;
    }

    if (SETEXT_RE.test(trimmed)) {
      closeOpen();
      const block = addBlock({ type: 'heading', startLine: lineNo, endLine: lineNo, lines: [line] });
      pushError('heading_syntax', '标题只用 # 写法；Setext 的下划线（===）不在契约里', {
        line: lineNo,
        page: pageLabel(),
        block: blockLabel(block),
      });
      continue;
    }

    if (HR_RE.test(trimmed)) {
      closeOpen();
      const block = addBlock({ type: 'rule', startLine: lineNo, endLine: lineNo, lines: [line] });
      pushError('block_type', '分隔线不在契约块类型里；页与块之间靠空行与标题分隔', {
        line: lineNo,
        page: pageLabel(),
        block: blockLabel(block),
      });
      continue;
    }

    const html = trimmed.match(RAW_HTML_RE);
    if (html && BLOCK_TAGS.has(html[1].toLowerCase())) {
      closeOpen();
      let end = i + 1;
      while (end < lines.length && lines[end].trim() !== '') end += 1;
      const block = addBlock({
        type: 'html',
        startLine: lineNo,
        endLine: end,
        lines: lines.slice(i, end),
      });
      pushError('block_type', '原始 HTML 不在契约块类型里；请使用标准 Markdown 写法', {
        line: lineNo,
        page: pageLabel(),
        block: blockLabel(block),
      });
      i = end - 1;
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && TABLE_DELIMITER_RE.test(lines[i + 1])) {
      closeOpen();
      let end = i + 1;
      while (end < lines.length && lines[end].includes('|') && lines[end].trim() !== '') end += 1;
      addBlock({ type: 'table', startLine: lineNo, endLine: end, lines: lines.slice(i, end) });
      i = end - 1;
      continue;
    }

    const imageProbe = extractLegacyAnchorSuffix(trimmed);
    if (IMAGE_ONLY_RE.test(imageProbe.line.trim())) {
      closeOpen();
      addBlock({
        type: 'image',
        startLine: lineNo,
        endLine: lineNo,
        lines: [extractLegacyAnchorSuffix(line).line],
        ...(imageProbe.anchor ? { anchor: imageProbe.anchor } : {}),
      });
      continue;
    }

    const list = line.match(LIST_RE);
    if (list) {
      closeOpen();
      if (list[1].length > 0) {
        const block = addBlock({ type: 'list', startLine: lineNo, endLine: lineNo, lines: [line] });
        pushError('block_nested', '不做嵌套块：列表项必须顶格写', {
          line: lineNo,
          page: pageLabel(),
          block: blockLabel(block),
        });
      } else {
        open = { type: 'list', startLine: lineNo, endLine: lineNo, lines: [line] };
      }
      continue;
    }

    if (QUOTE_RE.test(line)) {
      if (open?.type !== 'quote') {
        closeOpen();
        open = { type: 'quote', startLine: lineNo, endLine: lineNo, lines: [line] };
      } else {
        open.lines.push(line);
        open.endLine = lineNo;
      }
      if (LIST_RE.test(line.replace(/^\s*>\s?/, ''))) {
        pushError('block_nested', '引用里不再嵌列表；一个引用块就是一段引文', {
          line: lineNo,
          page: pageLabel(),
          block: `第 ${state.page ? state.page.blocks.length + 1 : state.blocks.length + 1} 块（引用）`,
        });
      }
      continue;
    }

    if (!open) {
      open = { type: 'paragraph', startLine: lineNo, endLine: lineNo, lines: [line] };
    } else {
      open.lines.push(line);
      open.endLine = lineNo;
    }
  }

  closeOpen();

  for (const page of state.pages) {
    if (page.blocks.length === 0) {
      pushError('page_empty', `页「${page.title}」没有任何块；空页不进入目录`, {
        line: page.line,
        page: pageLabel(page),
        block: `页「${page.title}」`,
      });
    }
    const sources = [];
    for (let i = page.blocks.length - 1; i >= 0; i -= 1) {
      const block = page.blocks[i];
      if (block.type !== 'quote') break;
      sources.unshift(block);
    }
    page.sources = sources;
    for (const block of sources) block.inSources = true;
  }

  if (state.pages.length === 0) {
    pushWarning('document_without_pages', '文档里没有 ## 页；目录会是空的', { line: 1 });
  }

  if (docDir && checkImages) {
    const rootDir = resolve(docDir);
    let realRoot = null;
    try {
      realRoot = realpathSync(rootDir);
    } catch {
      realRoot = null;
    }
    for (const block of state.blocks) {
      if (block.type === 'code') continue;
      const probeRaw = stripInlineCode(block.raw);
      const seenImages = new Set();
      for (const match of probeRaw.matchAll(IMAGE_RE)) {
        const target = (match[2] ?? match[3] ?? '').trim();
        if (!target || seenImages.has(target)) continue;
        seenImages.add(target);
        const lineOffset = (probeRaw.slice(0, match.index).match(/\n/g) ?? []).length;
        const line = block.startLine + lineOffset;
        if (/^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/|\/|\\|~)/.test(target)) {
          pushError('image_not_relative', `图片必须用相对路径，实际是 ${JSON.stringify(target)}`, {
            line,
            page: pageLabel(block.page),
            block: blockLabel(block),
          });
          continue;
        }
        const absolute = resolve(rootDir, target);
        if (!absolute.startsWith(rootDir + sep)) {
          pushError('image_outside_doc_dir', `图片相对路径不得越出文档所在目录：${target}`, {
            line,
            page: pageLabel(block.page),
            block: blockLabel(block),
          });
          continue;
        }
        if (!existsSync(absolute)) {
          pushError('image_missing', `图片不存在：${target}（解析为 ${absolute}）`, {
            line,
            page: pageLabel(block.page),
            block: blockLabel(block),
          });
        } else if (!statSync(absolute).isFile()) {
          pushError('image_not_file', `图片路径不是文件：${target}（解析为 ${absolute}）`, {
            line,
            page: pageLabel(block.page),
            block: blockLabel(block),
          });
        } else if (realRoot) {
          let realFile = null;
          try {
            realFile = realpathSync(absolute);
          } catch {
            realFile = null;
          }
          if (!realFile || !realFile.startsWith(realRoot + sep)) {
            pushError('image_outside_doc_dir', `图片路径通过符号链接越出文档所在目录：${target}`, {
              line,
              page: pageLabel(block.page),
              block: blockLabel(block),
            });
          }
        }
      }
    }
  }

  errors.sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || a.code.localeCompare(b.code));
  warnings.sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || a.code.localeCompare(b.code));

  return {
    front,
    chapters: state.chapters,
    pages: state.pages,
    blocks: state.blocks,
    errors,
    warnings,
  };
}

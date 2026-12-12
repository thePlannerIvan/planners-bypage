#!/usr/bin/env node
/**
 * Proposal → Bypage 的文档交接：进程内完整校验 `.planners/storyline.md` 后，
 * 生成纯无锚点 `by-page.md` 骨架。
 *
 * 用法：
 *   node import-storyline-doc.mjs --storyline <storyline.md> [--output <by-page.md>] [--help]
 *   node import-storyline-doc.mjs <storyline.md> [<by-page.md>] [--help]
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseCliArgs } from './lib/cli-utils.mjs';
import { parseMarkdownOutline, VERSION } from './lib/markdown-outline.mjs';

const CLAIM_RE = /^主张[：:]/;
const SECTIONS = ['正文', '口播', '制作'];

const USAGE_LINE = '用法：node import-storyline-doc.mjs --storyline <storyline.md> [--output <by-page.md>]（或 <storyline.md> [<by-page.md>]）';

const HELP_TEXT = `用法：
  node import-storyline-doc.mjs --storyline <storyline.md> [--output <by-page.md>]
  node import-storyline-doc.mjs <storyline.md> [<by-page.md>]
  node import-storyline-doc.mjs --help

参数：
  <storyline.md>, --storyline <path>   已通过 Proposal 校验的 storyline.md（planners-doc/2，doc: storyline）
  [<by-page.md>], --output <path>      输出的 by-page.md 路径（缺省写入 storyline 同目录下的 by-page.md；已有时不覆盖）
  -h, --help                           显示本帮助信息并退出

退出码：
  0  交接成功
  1  Storyline 校验未通过或输出冲突
  2  用法或文件错误
`;

/** 对称序列化 YAML 标量，确保引号、反斜杠、冒号、井号与换行可无损往返解析。 */
function formatFrontScalar(value) {
  const str = String(value ?? '');
  if (str === '' || /[:#"\\'\r\n\t]/.test(str) || str.trim() !== str) {
    return JSON.stringify(str);
  }
  return str;
}

/** 对剥离「主张：」前缀后形如 Markdown 块级标记的行执行字面转义，防止劈页或触发非法块。 */
function escapeLiteralClaim(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trimStart();
      const indent = line.slice(0, line.length - trimmed.length);
      if (/^(?:#{1,6}(?:[ \t]|$)|>|[-*+](?:[ \t]|$)|-{2,}[ \t]*$|(?:-+[ \t]*){3,}$|(?:\*[ \t]*){3,}$|(?:_[ \t]*){3,}$|=+[ \t]*$|[`~]{3,}|<[a-zA-Z])/.test(trimmed)) {
        return `${indent}\\${trimmed}`;
      }
      if (/^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line)) {
        return `${indent}\\${trimmed}`;
      }
      const ordered = trimmed.match(/^(\d+)([.)])([ \t].*|$)/);
      if (ordered) {
        return `${indent}${ordered[1]}\\${ordered[2]}${ordered[3]}`;
      }
      return line;
    })
    .join('\n');
}

function validateStorylineInProcess(storylinePath, raw) {
  const parsed = parseMarkdownOutline(raw, {
    docDir: dirname(storylinePath),
    checkImages: true,
    expectedDoc: 'storyline',
  });
  const errors = [...parsed.errors];
  const warnings = [...parsed.warnings];

  const isStoryline = !parsed.front.doc || parsed.front.doc === 'storyline';
  const pageLabel = (page) => `章节「${page.chapter?.title ?? '未分章'}」第 ${page.index} 页「${page.title}」`;

  for (const page of (isStoryline ? parsed.pages : [])) {
    const label = pageLabel(page);
    const firstSection = page.blocks.findIndex((block) => block.type === 'heading');
    const body = firstSection === -1 ? page.blocks : page.blocks.slice(0, firstSection);
    const pageClaims = body.filter((block) => block.type === 'paragraph' && CLAIM_RE.test(block.raw.trimStart()));
    const pageSupports = body.filter((block) => block.type === 'list');
    const claim = pageClaims[0] ?? null;

    if (!claim) {
      errors.push({
        code: 'page_claim_missing',
        message: '每页要有一句主张：用一段以「主张：」开头的正文写，放在支撑之前、页内标题块之前',
        line: page.line,
        page: label,
      });
    } else {
      const text = claim.raw.trimStart().replace(CLAIM_RE, '').trim();
      if (!text) {
        errors.push({ code: 'page_claim_empty', message: '「主张：」后面没有内容', line: claim.startLine, page: label });
      }
      if (pageClaims.length > 1) {
        errors.push({
          code: 'page_claim_multiple',
          message: `一页只能有一句主张，这一页出现了 ${pageClaims.length} 处「主张：」`,
          line: pageClaims[1].startLine,
          page: label,
        });
      }
      if (pageSupports.some((block) => block.startLine < claim.startLine)) {
        errors.push({ code: 'page_claim_after_support', message: '主张要写在支撑之前', line: claim.startLine, page: label });
      }
    }

    if (pageSupports.length === 0) {
      errors.push({
        code: 'page_support_missing',
        message: '每页至少一条支撑：用列表项说明主张为什么成立',
        line: page.line,
        page: label,
      });
    }
  }

  return { parsed, errors, warnings };
}

function validateGeneratedByPage(output) {
  const parsed = parseMarkdownOutline(output, { checkImages: false, expectedDoc: 'by-page' });
  const errors = [...parsed.errors];
  for (const page of parsed.pages) {
    const headings = page.blocks.filter((b) => b.type === 'heading');
    const sectionSet = new Set();
    for (const h of headings) {
      const title = (h.text ?? '').trim();
      if (!SECTIONS.includes(title)) errors.push({ code: 'page_section_unknown', line: h.startLine, message: `非法小节 ${title}` });
      else if (h.level !== 3) errors.push({ code: 'page_section_level', line: h.startLine, message: `小节 ${title} 必须为 ###` });
      else sectionSet.add(title);
    }
    if (!sectionSet.has('正文')) errors.push({ code: 'page_section_missing', line: page.line, message: '缺少 ### 正文' });
  }
  return errors;
}

function extractPageBody(page) {
  const firstHeading = page.blocks.findIndex((block) => block.type === 'heading');
  const body = firstHeading === -1 ? page.blocks : page.blocks.slice(0, firstHeading);
  const claimBlock = body.find((candidate) => candidate.type === 'paragraph' && CLAIM_RE.test(candidate.raw.trimStart()));
  const rawClaim = claimBlock ? claimBlock.raw.trimStart().replace(/^主张[：:]\s*/, '').trim() : '';
  const escapedClaim = escapeLiteralClaim(rawClaim);
  const bodyBlocks = [];
  for (const block of body) {
    if (block.inSources) continue;
    if (block === claimBlock) {
      bodyBlocks.push(escapedClaim);
    } else {
      bodyBlocks.push(block.raw.trimEnd());
    }
  }
  const supportsCount = body.filter((candidate) => candidate.type === 'list').length;
  const sources = (page.sources ?? []).map((block) => block.raw.trim()).filter(Boolean);
  return { rawClaim, bodyBlocks, supportsCount, sources };
}

const parsedArgs = parseCliArgs(process.argv.slice(2), {
  valueFlags: new Set(['--storyline', '--output']),
  boolFlags: new Set(['--help', '-h']),
  collectPositionals: true,
});
if (!parsedArgs.ok) {
  console.error(`${parsedArgs.error}\n${USAGE_LINE}`);
  process.exit(2);
}
const { flags, positionals } = parsedArgs;
if (flags['--help'] || flags['-h']) {
  process.stdout.write(HELP_TEXT);
  process.exit(0);
}
if (positionals.length > 2) {
  console.error(`多余的位置参数：${positionals.slice(2).join(' ')}\n${USAGE_LINE}`);
  process.exit(2);
}
if (positionals.length >= 1 && flags['--storyline']) {
  console.error(`不能同时指定位置参数与 --storyline\n${USAGE_LINE}`);
  process.exit(2);
}
if (positionals.length >= 2 && flags['--output']) {
  console.error(`不能同时指定第二个位置参数与 --output\n${USAGE_LINE}`);
  process.exit(2);
}
const storylineArg = flags['--storyline'] || positionals[0] || null;
const outputArg = flags['--output'] || positionals[1] || null;
if (!storylineArg) {
  console.error(USAGE_LINE);
  process.exit(2);
}

const storylinePath = resolve(storylineArg);
const outputPath = outputArg ? resolve(outputArg) : join(dirname(storylinePath), 'by-page.md');
if (!existsSync(storylinePath) || !statSync(storylinePath).isFile()) {
  console.error(`找不到 Storyline：${storylinePath}`);
  process.exit(2);
}
if (outputPath === storylinePath) {
  console.error('输出不能覆盖 Storyline 原件');
  process.exit(2);
}
if (existsSync(outputPath)) {
  console.error(`已有逐页稿，交接不覆盖：${outputPath}。需要重建时先移走旧稿。`);
  process.exit(1);
}

const sourceRaw = readFileSync(storylinePath, 'utf8');
const { parsed, errors } = validateStorylineInProcess(storylinePath, sourceRaw);
if (errors.length > 0) {
  console.error(`Storyline 先要通过完整校验：\n${JSON.stringify({ valid: false, errors }, null, 2)}`);
  process.exit(1);
}

const warnings = [];
const mapping = [];
const lines = [
  '---',
  `contract: ${VERSION}`,
  'doc: by-page',
  `project: ${formatFrontScalar(parsed.front.project)}`,
  '---',
  '',
];

for (const chapter of parsed.chapters) {
  lines.push(`# ${chapter.title}`, '');
  for (const page of chapter.pages) {
    const { rawClaim, bodyBlocks, supportsCount, sources } = extractPageBody(page);
    if (sources.length === 0) {
      warnings.push({
        page: page.index,
        title: page.title,
        code: 'storyline_sources_missing',
        message: '主线这一页没有页末出处；逐页稿的出处需要补上再交付',
      });
    }
    mapping.push({
      by_page: { chapter: chapter.title, chapter_index: chapter.index, number: page.index, title: page.title },
      storyline: { chapter: chapter.title, chapter_index: chapter.index, number: page.index, title: page.title, line: page.line },
      claim: rawClaim,
      supports: supportsCount,
      sources: sources.length,
    });

    lines.push(`## ${page.title}`, '', '### 正文', '');
    for (const blockRaw of bodyBlocks) {
      if (blockRaw) lines.push(blockRaw, '');
    }
    lines.push('### 口播', '', '### 制作', '');
    for (const source of sources) lines.push(source, '');
  }
}

const output = `${lines.join('\n').trimEnd()}\n`;
const generatedErrors = validateGeneratedByPage(output);
if (generatedErrors.length > 0) {
  console.error(`交接产物结构无效：\n${JSON.stringify({ valid: false, errors: generatedErrors }, null, 2)}`);
  process.exit(1);
}

mkdirSync(dirname(outputPath), { recursive: true });
const candidate = `${outputPath}.candidate.${process.pid}`;
try {
  writeFileSync(candidate, output, { flag: 'wx' });
  renameSync(candidate, outputPath);
} catch (error) {
  rmSync(candidate, { force: true });
  console.error(`写入逐页稿失败：${error.message}`);
  process.exit(1);
}

console.log(JSON.stringify({
  valid: true,
  input: storylinePath,
  output: outputPath,
  project: parsed.front.project,
  chapters: parsed.chapters.length,
  pages: parsed.pages.length,
  claims: mapping.length,
  pages_with_sources: mapping.filter((item) => item.sources > 0).length,
  sources: mapping.reduce((total, item) => total + item.sources, 0),
  mapping,
  warnings,
}, null, 2));

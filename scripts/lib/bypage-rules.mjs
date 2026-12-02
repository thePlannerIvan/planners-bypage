/**
 * By-page (`planners-doc/2`, `doc: by-page`) structural rules:
 *   - Required `### 正文`, optional `### 口播` / `### 制作` in strict order
 *   - Zero stray content before first `###`
 *   - Trailing `>` sources (ignoring non-source production quotes)
 */
import { TYPE_NAMES } from './markdown-outline.mjs';

export const SECTIONS = ['正文', '口播', '制作'];
export const REQUIRED_SECTIONS = ['正文'];

const SOURCE_INDICATOR_RE = /(?:来源|出处|同上|资料|材料|报告|大纲|任务书|纪要|访谈|调研|数据|年报|官网|白皮书|笔记|文档|档案|source|ref|citation|`[^`]+`|https?:\/\/|[Pp]\.?\s*\d+|第\s*\d+\s*[页行节章段条]|议题[一二三四四五六七八九十\d]|(?:19|20)\d{2}[-/.年]\d{1,2}|·|\/[^\s]+\.[A-Za-z0-9]{1,8}|\.(?:md|markdown|pdf|docx?|xlsx?|csv|tsv|json|txt|html?|pptx?|png|jpg|jpeg|svg)\b)/i;
const PRODUCTION_QUOTE_PREFIX_RE = /^>\s*(?:\[![A-Za-z0-9_-]+\]|(?:制作|排版|视觉|设计|风格|版式|画面|镜头|配图|字体|配色|注意|提示|备注|说明)(?:提示|备注|说明|要求|建议)?[：:])/;

function isNonSourceProductionQuote(quoteBlock, prevBlock) {
  if (prevBlock && prevBlock.type !== 'quote' && prevBlock.endLine + 1 === quoteBlock.startLine) {
    return true;
  }
  const firstNonEmpty = quoteBlock.lines.find((line) => line.replace(/^\s*>\s?/, '').trim() !== '') ?? quoteBlock.raw;
  if (PRODUCTION_QUOTE_PREFIX_RE.test(firstNonEmpty.trim())) {
    return true;
  }
  return !SOURCE_INDICATOR_RE.test(quoteBlock.raw);
}

export function validateByPageRules(parsed, errors, warnings) {
  const blockLabel = (block) => block?.anchor
    ?? `第 ${block?.index ?? '?'} 块（${TYPE_NAMES?.[block?.type] ?? block?.type ?? '块'}）`;
  const pageLabel = (page) => `章节「${page.chapter?.title ?? '未分章'}」第 ${page.index} 页「${page.title}」`;
  const pushErr = (code, message, page, block, extra = {}) => errors.push({
    code,
    message,
    line: block?.startLine ?? page?.line ?? null,
    page: page ? pageLabel(page) : null,
    block: blockLabel(block),
    ...extra,
  });
  const pushWarn = (code, message, page, block, extra = {}) => warnings.push({
    code,
    message,
    line: block?.startLine ?? page?.line ?? null,
    page: page ? pageLabel(page) : null,
    block: blockLabel(block),
    ...extra,
  });

  const isByPage = !parsed.front.doc || parsed.front.doc === 'by-page';
  let pagesWithSections = 0;
  let bodyBlocks = 0;
  let sourceBlocks = 0;

  for (const page of (isByPage ? parsed.pages : [])) {
    const headings = page.blocks.filter((block) => block.type === 'heading');
    const sectionBlocks = new Map();

    const firstHeadingIdx = page.blocks.findIndex((block) => block.type === 'heading');
    const leadingBlocks = firstHeadingIdx === -1 ? page.blocks : page.blocks.slice(0, firstHeadingIdx);
    for (const block of leadingBlocks) {
      if (firstHeadingIdx === -1 && block.inSources) continue;
      pushErr(
        'page_content_before_section',
        '页内内容必须写在 ### 正文 / 口播 / 制作 小节内，首个 ### 之前不能有游离内容',
        page,
        block,
      );
    }

    for (const heading of headings) {
      const title = (heading.text ?? '').trim();
      if (!SECTIONS.includes(title)) {
        const hint = title === 'Sources'
          ? '出处不再是标题块：来源写成页末连续的引用（`> …`），位置就是语义'
          : `页内标题块只认「${SECTIONS.join(' / ')}」`;
        pushErr('page_section_unknown', `${hint}；「${title || '空标题'}」不算其中一段`, page, heading);
        continue;
      }
      if (heading.level !== 3) {
        pushErr(
          'page_section_level',
          `页内小节「${title}」必须使用三级标题（### ${title}），实际是 ${'#'.repeat(heading.level)}`,
          page,
          heading,
        );
        continue;
      }
      if (sectionBlocks.has(title)) {
        pushErr('page_section_duplicate', `「${title}」段在这一页出现了两次`, page, heading);
        continue;
      }
      sectionBlocks.set(title, heading);
    }

    const missing = REQUIRED_SECTIONS.filter((title) => !sectionBlocks.has(title));
    for (const title of missing) {
      errors.push({
        code: 'page_section_missing',
        message: `每页必须有「${title}」段：缺少「${title}」段`,
        line: page.line,
        page: pageLabel(page),
        block: null,
        field: title,
      });
    }
    if (missing.length === 0) pagesWithSections += 1;

    const present = headings
      .filter((heading) => heading.level === 3 && SECTIONS.includes((heading.text ?? '').trim()))
      .map((heading) => ({ heading, title: (heading.text ?? '').trim() }));
    for (let index = 1; index < present.length; index += 1) {
      if (SECTIONS.indexOf(present[index].title) < SECTIONS.indexOf(present[index - 1].title)) {
        pushErr(
          'page_section_order',
          `分节顺序是 ${SECTIONS.join(' → ')}；「${present[index].title}」放错了位置`,
          page,
          present[index].heading,
        );
        break;
      }
    }

    const prodHeading = sectionBlocks.get('制作');
    let pageSources = page.sources ?? [];
    if (prodHeading && pageSources.length > 0) {
      const kept = [];
      for (let idx = pageSources.length - 1; idx >= 0; idx -= 1) {
        const quote = pageSources[idx];
        if (quote.startLine <= prodHeading.startLine) {
          kept.unshift(quote);
          continue;
        }
        const blockPos = page.blocks.indexOf(quote);
        const prevBlock = blockPos > 0 ? page.blocks[blockPos - 1] : null;
        if (isNonSourceProductionQuote(quote, prevBlock)) {
          for (let j = 0; j <= idx; j += 1) {
            pageSources[j].inSources = false;
          }
          break;
        }
        kept.unshift(quote);
      }
      pageSources = kept;
      page.sources = pageSources;
    }

    const bodyHeading = sectionBlocks.get('正文');
    if (bodyHeading) {
      const after = page.blocks.slice(page.blocks.indexOf(bodyHeading) + 1);
      const nextHeading = after.findIndex((block) => block.type === 'heading');
      const rawContent = nextHeading === -1 ? after : after.slice(0, nextHeading);
      const content = rawContent.filter((block) => !block.inSources);
      if (!content.some((block) => block.raw.trim() !== '')) {
        pushErr('page_body_empty', '正文不能为空：写出观众实际看到的完整文案', page, bodyHeading);
      }
      bodyBlocks += content.length;
    }

    sourceBlocks += pageSources.length;
    if (pageSources.length === 0) {
      const strayQuotes = page.blocks.filter((block) => block.type === 'quote');
      if (strayQuotes.length > 0) {
        pushWarn(
          'page_sources_not_at_end',
          '页里有引用块但未构成有效页末出处：出处须写在页末且注明来源依据',
          page,
          strayQuotes.at(-1),
        );
      }
      errors.push({
        code: 'page_sources_empty',
        message: '出处不能为空：来源随文档交付，逐条写成页末连续的引用（`> …`）',
        line: page.line,
        page: pageLabel(page),
        block: null,
      });
    }
  }

  return { pagesWithSections, bodyBlocks, sourceBlocks };
}

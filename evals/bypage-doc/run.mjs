#!/usr/bin/env node
/**
 * By-page 文档（planners-doc/2）v2.0 集成纵向切片：
 *   · 模板与真实样例（含行内 Mermaid、含相对配图、含表、含 Callout 与页末出处）通过薄内核 check.mjs；
 *   · 仅守 5 条机器交接不变式（含显式拒收泄露 <!-- b:... --> 私有锚点、无清单相对图片实存边界、Callout 排除型页末出处与 0 出处页放行）；
 *   · 通过 Planners-note v2.0 公开 ESM API 接缝（scripts/api.mjs）+ CLI 闭环验证：
 *     无 by-page.assets.json 实时加载与图片服务、行内 Mermaid 保留、原子 wait 唤醒即领取（零冗余 tasks --take）、
 *     紧凑 suggest 推送与点选采纳落盘、默认仅活跃 tasks、零磁盘锚点；
 *   · 同目录 .planners/ 共存：v2.0 零脚本 storyline.md（## Action Title、零「主张：」）与 by-page.md 隔离 DSH surface、
 *     并发 /api/sync 互不串台、零磁盘锚点且同步后 check.mjs 仍通过。
 *
 * 必须解析到 Planners-note：
 *
 *   PLANNERS_MODULES_HOME=<含 planners-note/ 的目录> node evals/bypage-doc/run.mjs
 *   PLANNERS_NOTE_HOME=<planners-note 检出目录> node evals/bypage-doc/run.mjs
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { assert, jsonOutput, pass } from '../lib/assert.mjs';
import { moduleScript } from '../../scripts/lib/planners-modules.mjs';

let modulesHomeTemp = null;
const localEditor = process.env.PLANNERS_NOTE_HOME;
if (localEditor) {
  modulesHomeTemp = mkdtempSync(join(tmpdir(), 'bypage-md-modules-'));
  symlinkSync(resolve(localEditor), join(modulesHomeTemp, 'planners-note'), 'dir');
  process.env.PLANNERS_MODULES_HOME = modulesHomeTemp;
}

const root = resolve(import.meta.dirname, '../..');
const fixtures = join(root, 'evals', 'fixtures');
const validator = join(root, 'scripts', 'check.mjs');
const template = join(root, 'templates', 'by-page.md');
const sample = join(fixtures, 'labbrand-by-page.md');
const storyline = join(fixtures, 'labbrand-storyline.md');

assert(!existsSync(join(root, 'scripts', 'import-storyline-doc.mjs')),
  '已退役 scripts/import-storyline-doc.mjs 不得残留');
assert(!existsSync(join(fixtures, 'labbrand-by-page.assets.json')),
  '已退役 doc-assets/1 旁路样例清单 labbrand-by-page.assets.json 不得残留');

function noteScript(relPath) {
  try {
    return moduleScript('planners-note', relPath);
  } catch (error) {
    throw new Error('本测试依赖 planners-note；'
      + '设 PLANNERS_NOTE_HOME=<检出目录> 再跑。\n' + error.message);
  }
}

const plannersNoteCli = noteScript('scripts/planners-note.mjs');
// 仅通过 Planners-note v2.0 公开 ESM API 接缝导入（零 scripts/lib/* 私有导入）
const {
  buildSurface,
  claimTask,
  completeTask,
  pushSuggestions,
  listTasks,
  startServer,
  waitForTask,
} = await import(pathToFileURL(noteScript('scripts/api.mjs')));

function validate(file, args = [], status = 0) {
  const result = spawnSync(process.execPath, [validator, file, ...args], { encoding: 'utf8', env: process.env });
  assert(result.status === status,
    `check.mjs 退出码应为 ${status}，实际 ${result.status}\nstdout: ${result.stdout}\nstderr: ${result.stderr}`);
  return status === 2 ? result : JSON.parse(result.stdout);
}
const codes = (receipt) => (receipt.errors || []).map((error) => error.code);

/** 某一页的切片：[start, end)，end 落在下一个同级结构标题之前的空行。 */
function pageRange(text, pageTitle, nextMarker) {
  const start = text.indexOf(`## ${pageTitle}`);
  assert(start >= 0, `样例里找不到页「${pageTitle}」`);
  const index = text.slice(start + 1).search(nextMarker);
  const end = index === -1 ? text.length : start + 1 + index;
  return { start, end, page: text.slice(start, end) };
}

/** 把某一页的某一段（`###` 标题块到下一个 `###` 或页末）换成 change 的结果。 */
function mapPageSection(text, pageTitle, sectionTitle, change) {
  const { start, end, page } = pageRange(text, pageTitle, /\n#{1,2} /);
  const sectionStart = page.indexOf(`### ${sectionTitle}`);
  assert(sectionStart >= 0, `页「${pageTitle}」里找不到「${sectionTitle}」段`);
  const next = page.indexOf('\n### ', sectionStart + 4);
  const pageEnd = next === -1 ? page.length : next;
  const section = page.slice(sectionStart, pageEnd);
  return text.slice(0, start) + page.slice(0, sectionStart) + change(section) + page.slice(pageEnd) + text.slice(end);
}

/** 把某一页的页末出处（末尾连续的 `>` 引用）整段换成 change 的结果。 */
function mapPageSources(text, pageTitle, change) {
  const { start, end, page } = pageRange(text, pageTitle, /\n#{1,2} /);
  const lines = page.split('\n');
  let lastContent = lines.length;
  while (lastContent > 0 && lines[lastContent - 1].trim() === '') lastContent -= 1;
  let firstQuote = -1;
  for (let index = lastContent - 1; index >= 0; index -= 1) {
    if (lines[index].startsWith('>')) { firstQuote = index; continue; }
    if (lines[index].trim() === '') continue;
    break;
  }
  assert(firstQuote >= 0 && lines.slice(firstQuote, lastContent).every((line) => line.trim() === '' || line.startsWith('>')),
    `页「${pageTitle}」的页末没有连续的引用`);
  const head = lines.slice(0, firstQuote).join('\n');
  const body = lines.slice(firstQuote, lastContent).join('\n');
  const trailing = lines.slice(lastContent).join('\n');
  return text.slice(0, start) + `${head}${change(body)}${trailing}` + text.slice(end);
}

const sampleText = readFileSync(sample, 'utf8');
const storylineText = readFileSync(storyline, 'utf8');
const sampleWithMermaid = mapPageSection(
  sampleText,
  '用工程链把「有效」做成可交付',
  '正文',
  (section) => `${section.trimEnd()}\n\n\`\`\`mermaid\nflowchart LR\n  A[低温超声提取] --> B[树脂脱苦] --> C[微射流纳米化] --> D[UHT冷灌]\n\`\`\`\n`,
);

const temp = mkdtempSync(join(tmpdir(), 'bypage-doc-v2-'));
try {
  // 1. 模板：v2.0 契约头 + 0 出处框架页（含 Callout）+ 含行内 Mermaid 与页末出处页；零私有锚点。
  const templateText = readFileSync(template, 'utf8');
  const templateReceipt = validate(template);
  assert(templateReceipt.contract === 'planners-doc/2' && templateReceipt.valid === true,
    `By-page 模板必须通过 check.mjs 校验：${JSON.stringify(templateReceipt.errors)}`);
  assert(templateReceipt.checked.doc === 'by-page' && templateReceipt.checked.project,
    '模板文档头要有 doc: by-page 与非空 project');
  assert(templateReceipt.checked.chapters === 2 && templateReceipt.checked.pages === 2 && templateReceipt.checked.pages_with_sections === 2,
    `模板应为 2 章 2 页且每页含正文：${JSON.stringify(templateReceipt.checked)}`);
  assert(templateReceipt.checked.source_blocks === 1,
    `模板第 1 页为无出处框架页、第 2 页含 1 条页末出处，source_blocks 应为 1：${JSON.stringify(templateReceipt.checked)}`);
  assert(templateText.includes('```mermaid') && templateText.includes('> [!NOTE]') && !templateText.includes('<!-- b:'),
    '模板必须展示行内 Mermaid 与 Callout 且零私有锚点');

  // 2. 真实样例：4 章 4 页，含相对配图（零旁路清单）、含表、含页末出处；薄内核门禁零错误。
  const sampleReceipt = validate(sample);
  assert(sampleReceipt.valid === true, `真实样例必须通过 check.mjs 校验：${JSON.stringify(sampleReceipt.errors)}`);
  assert(sampleReceipt.checked.chapters === 4 && sampleReceipt.checked.pages === 4 && sampleReceipt.checked.pages_with_sections === 4,
    `样例应为 4 章 4 页且每页含正文：${JSON.stringify(sampleReceipt.checked)}`);
  assert(sampleReceipt.checked.images === 2, `样例应检出 2 处相对图片：${JSON.stringify(sampleReceipt.checked)}`);
  assert(sampleReceipt.checked.source_blocks === 11, `样例应检出 11 条页末出处：${JSON.stringify(sampleReceipt.checked)}`);
  assert(sampleText.includes('| 使用场景 | 替代对象 |'), '样例要含表格');
  assert(sampleText.includes('![下午三点与睡前两个状态切换时点](assets/circadian-moments.svg)'), '样例要含真实相对图片引用');
  assert(!/【核查|\[核查|〔待核〕|<!--\s*fact|<!--\s*b:/.test(sampleText), '正文不放核查角标或私有锚点');

  // 3. 页内结构不变式、可选段、Callout 排除型页末出处与 0 出处页放行
  const noBody = join(temp, 'by-page-no-body.md');
  writeFileSync(noBody, mapPageSection(sampleText, '用工程链把「有效」做成可交付', '正文',
    (section) => `${section.split('\n')[0]}\n`));
  const noBodyReceipt = validate(noBody, [], 1);
  const bodyError = noBodyReceipt.errors.find((error) => error.code === 'page_body_empty');
  assert(bodyError && bodyError.page.includes('用工程链把「有效」做成可交付'),
    `删掉整页正文必须报 page_body_empty 并点名页：${JSON.stringify(noBodyReceipt.errors)}`);

  const minimalPageDoc = (pageBody, trailing = '\n> 内部讨论记录（任意措辞，无关键词正则）。\n') => `---
contract: planners-doc/2
doc: by-page
project: 薄内核门禁切片
---

# 一、测试

## 示例页

${pageBody}${trailing}`;

  // 3a. 仅写正文（含 0 出处封面/框架页、省略或留空口播/制作、Callout 留在制作段）全部通过
  const onlyBodyZeroSource = join(temp, 'only-body-zero-source.md');
  writeFileSync(onlyBodyZeroSource, minimalPageDoc('### 正文\n\n纯框架页只需正文，免强填出处。', '\n'));
  const zeroSrcReceipt = validate(onlyBodyZeroSource);
  assert(zeroSrcReceipt.valid === true && zeroSrcReceipt.checked.source_blocks === 0,
    `0 出处纯框架页必须通过：${JSON.stringify(zeroSrcReceipt)}`);

  const calloutAndSource = join(temp, 'callout-and-source.md');
  writeFileSync(calloutAndSource, minimalPageDoc(
    '### 正文\n\n正文内容。\n\n### 制作\n\n> [!NOTE] 制作提示留在制作段，不算出处。\n',
    '\n> 无关键词来源标注。\n',
  ));
  const calloutReceipt = validate(calloutAndSource);
  assert(calloutReceipt.valid === true && calloutReceipt.checked.source_blocks === 1,
    `Callout 须留在制作段，仅其后非 Callout 引用计为页末出处：${JSON.stringify(calloutReceipt)}`);

  const emptyOptionals = join(temp, 'empty-optionals.md');
  writeFileSync(emptyOptionals, minimalPageDoc('### 正文\n\n保留留空可选段。\n\n### 口播\n\n### 制作\n'));
  assert(validate(emptyOptionals).valid === true, '口播与制作标题保留但留空必须通过');

  // 3b. 省略可选段且正文仅剩页末出处 → 扣除出处后正文为空，报 page_body_empty
  const onlyBodyEmpty = join(temp, 'only-body-empty.md');
  writeFileSync(onlyBodyEmpty, minimalPageDoc('### 正文\n'));
  assert(codes(validate(onlyBodyEmpty, [], 1)).includes('page_body_empty'),
    '扣除页末出处后正文为空必须报 page_body_empty');

  // 3c. 缺少 ### 正文 / 错序 / 错拼 / ### Sources 均被拒
  const missingBody = join(temp, 'missing-body.md');
  writeFileSync(missingBody, minimalPageDoc('### 口播\n\n只有口播。\n'));
  const missingBodyErr = validate(missingBody, [], 1).errors.find((e) => e.code === 'page_section_missing');
  assert(missingBodyErr && missingBodyErr.field === '正文', '缺少 ### 正文 必须报 page_section_missing(field=正文)');

  const sourcesHeading = join(temp, 'sources-heading.md');
  writeFileSync(sourcesHeading, mapPageSources(sampleText, '把下午三点和睡前那一刻的状态调回来',
    (section) => `### Sources\n${section}`));
  const sourcesHeadingReceipt = validate(sourcesHeading, [], 1);
  assert(sourcesHeadingReceipt.errors.some((e) => e.code === 'page_section_unknown' && />/.test(e.message)),
    `### Sources 必须被拒并提示使用页末引用：${JSON.stringify(sourcesHeadingReceipt.errors)}`);

  const reversed = join(temp, 'reversed.md');
  writeFileSync(reversed, minimalPageDoc('### 制作\n\n配图在先。\n\n### 正文\n\n正文在后。\n'));
  assert(codes(validate(reversed, [], 1)).includes('page_section_order'), '小节顺序颠倒必须报 page_section_order');

  const unknownSec = join(temp, 'unknown-sec.md');
  writeFileSync(unknownSec, minimalPageDoc('### 正文\n\n正文。\n\n### 口播稿\n\n错拼。\n'));
  assert(codes(validate(unknownSec, [], 1)).includes('page_section_unknown'), '未知小节标题必须报 page_section_unknown');

  // 4. 显式拒收泄露的编辑器私有磁盘锚点 <!-- b:... -->
  const leakedAnchor = join(temp, 'leaked-anchor.md');
  writeFileSync(leakedAnchor, minimalPageDoc('### 正文\n\n残留锚点 <!-- b:deadbeef --> 必须被门禁拦截。\n'));
  assert(codes(validate(leakedAnchor, [], 1)).includes('private_anchor_leaked'),
    '磁盘残留 <!-- b:... --> 必须显式报 private_anchor_leaked');

  // 5. 无旁路清单相对图片校验（存在且非空直接通过；缺失/0字节/越界拒收；已退役 CLI 参数退出码 2）
  const manifestlessDir = join(temp, 'manifestless');
  mkdirSync(manifestlessDir, { recursive: true });
  const manifestlessDoc = join(manifestlessDir, 'by-page.md');
  writeFileSync(manifestlessDoc, sampleWithMermaid);
  cpSync(join(fixtures, 'assets'), join(manifestlessDir, 'assets'), { recursive: true });
  assert(!existsSync(join(manifestlessDir, 'by-page.assets.json')), '无清单目录不得存在 by-page.assets.json');
  const manifestlessReceipt = validate(manifestlessDoc);
  assert(manifestlessReceipt.valid === true && manifestlessReceipt.checked.images === 2,
    `无 by-page.assets.json 时相对图片与行内 Mermaid 必须直接通过：${JSON.stringify(manifestlessReceipt)}`);

  const missingImgDir = join(temp, 'missing-image');
  mkdirSync(missingImgDir, { recursive: true });
  writeFileSync(join(missingImgDir, 'by-page.md'), sampleText);
  assert(codes(validate(join(missingImgDir, 'by-page.md'), [], 1)).includes('image_missing'),
    '缺失图片文件必须报 image_missing');

  const emptyImgDir = join(temp, 'empty-image');
  mkdirSync(join(emptyImgDir, 'assets'), { recursive: true });
  writeFileSync(join(emptyImgDir, 'assets', 'zero.svg'), '');
  writeFileSync(join(emptyImgDir, 'by-page.md'), minimalPageDoc('### 正文\n\n![空图](assets/zero.svg)\n'));
  assert(codes(validate(join(emptyImgDir, 'by-page.md'), [], 1)).includes('image_empty'),
    '0 字节空图片必须报 image_empty');

  const escapeImgDoc = join(manifestlessDir, 'escape-image.md');
  writeFileSync(escapeImgDoc, minimalPageDoc('### 正文\n\n![越界](../outside.svg)\n'));
  assert(codes(validate(escapeImgDoc, [], 1)).includes('image_outside_doc_dir'),
    '越出文档目录的相对图片必须报 image_outside_doc_dir');

  validate(manifestlessDoc, ['--assets', 'by-page.assets.json'], 2);
  validate(manifestlessDoc, ['--manifest', 'diagram-manifest.json'], 2);

  // 6. 拿 v2.0 storyline 文档当 by-page 校验：拒收 doc_kind
  assert(!/^主张：/m.test(storylineText) && (storylineText.match(/^## /gm) || []).length === 10,
    'Storyline 样例必须是 v2.0 零「主张：」Action Title 格式');
  assert(codes(validate(storyline, [], 1)).includes('doc_kind'),
    'storyline 文档不能通过 by-page 校验');

  // 7. Planners-note v2.0 公开 ESM API 接缝 + CLI 协作闭环（无 by-page.assets.json、含行内 Mermaid、原子 wait、紧凑 suggest、活跃 tasks、零锚点）
  const workDir = join(temp, 'workbench');
  mkdirSync(join(workDir, '.planners'), { recursive: true });
  const docPath = join(workDir, '.planners', 'by-page.md');
  writeFileSync(docPath, sampleWithMermaid, 'utf8');
  cpSync(join(fixtures, 'assets'), join(workDir, '.planners', 'assets'), { recursive: true });
  assert(!existsSync(join(workDir, '.planners', 'by-page.assets.json')),
    '工作区不得创建已退役的 by-page.assets.json');

  // 确认 Planners-note v2.0 已驱逐 validate-assets 子命令
  const evictedAssetsCmd = spawnSync(process.execPath, [plannersNoteCli, 'validate-assets', docPath], {
    encoding: 'utf8',
    env: process.env,
  });
  assert(evictedAssetsCmd.status === 2, `Planners-note v2.0 必须已驱逐 validate-assets（exit 2），实际 ${evictedAssetsCmd.status}`);

  const srv = await startServer({ docPath, port: 0, sessionId: 'bypage-v2-eval', idleExitGraceMs: 0 });
  try {
    const authHeaders = {
      'content-type': 'application/json',
      origin: srv.baseUrl,
      'x-doc-session-id': srv.sessionId,
      'x-doc-bind-token': srv.bindToken,
    };

    const home = await fetch(srv.baseUrl);
    assert(home.ok && (await home.text()).includes('Planners-note'), 'Planners-note 页面必须能打开');

    const first = await (await fetch(`${srv.baseUrl}/api/doc`)).json();
    assert(
      first.frontmatter?.contract === 'planners-doc/2'
      && first.frontmatter?.doc === 'by-page'
      && first.frontmatter?.project === '朗标笔试案',
      `Planners-note 必须读出文档头三元组：${JSON.stringify(first.frontmatter)}`,
    );
    const pagesOutline = first.outline.filter((h) => h.level === 2);
    assert(pagesOutline.length === 4, `Planners-note 大纲要读出 4 页，实际 ${pagesOutline.length}`);
    assert(!readFileSync(docPath, 'utf8').includes('<!-- b:'), '打开纯净文档不得向磁盘写入私有锚点');

    const pageBlocks = first.blocks.filter((block) => block.headingPath.includes('新品类叫「植物节律液」，卖的是状态切换'));
    for (const section of ['正文', '口播', '制作']) {
      assert(pageBlocks.some((block) => block.type === 'heading' && block.raw.includes(`### ${section}`)),
        `要解析出「${section}」段`);
    }
    assert(pageBlocks.some((block) => block.type === 'table'), '含表页要读出表格块');
    assert(pageBlocks.some((block) => block.type === 'paragraph' && block.raw.includes('circadian-moments.svg')),
      '含图页要读出相对图片引用');
    assert(pageBlocks.some((block) => block.type === 'blockquote' && block.raw.includes('替代品与场景')),
      '含出处页要读出页末引用块');
    assert(first.blocks.some((block) => block.type === 'code' && block.raw.includes('```mermaid') && block.raw.includes('flowchart LR')),
      'Planners-note 必须无损解析行内 Mermaid 代码块');

    // 验证无旁路清单直接提供相对图片服务（带 SVG 沙箱头）
    const assetRes = await fetch(`${srv.baseUrl}/asset?path=assets/circadian-moments.svg`);
    const assetBody = await assetRes.text();
    assert(
      assetRes.ok
      && assetRes.headers.get('content-type')?.includes('image/svg+xml')
      && assetRes.headers.get('content-security-policy')?.includes('sandbox')
      && assetBody.includes('<svg'),
      `无 by-page.assets.json 时 /asset 必须直接沙箱服务相对 SVG 图片：status=${assetRes.status}`,
    );

    // 原子本地 wait：提交批注后 waitForTask 直接唤醒并原子领取（pending -> claimed），无需冗余 tasks --take
    const waitPromise = waitForTask({
      docPath,
      sessionId: srv.sessionId,
      bindToken: srv.bindToken,
      timeoutMs: 5000,
      fallbackMs: 150,
    });

    const body = pageBlocks.find((block) => block.type === 'paragraph' && block.raw.startsWith('定义新品类'));
    assert(body, '含表页要能定位到正文段落');
    const noteAdded = await fetch(`${srv.baseUrl}/api/note`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        scope: 'fragment',
        text: '把这一页写紧一点；图、表、Mermaid 与来源都保留，只改正文措辞。',
        anchor: { headingPath: body.headingPath, exact: body.raw },
      }),
    });
    assert(noteAdded.ok, `添加批注必须成功：${await noteAdded.clone().text()}`);
    const submitted = await fetch(`${srv.baseUrl}/api/note/submit`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({}),
    });
    const submitReceipt = await submitted.json();
    assert(submitted.ok && submitReceipt.task?.kind === 'notes',
      `批注提交必须进入统一 queue.json：${JSON.stringify(submitReceipt)}`);

    const woken = await waitPromise;
    assert(
      woken.ok === true
      && woken.event === 'task'
      && woken.resumed === false
      && woken.task?.id === submitReceipt.task.id
      && woken.task?.status === 'claimed'
      && Boolean(woken.task?.claimed_at),
      `原子 wait 必须直接唤醒并领取任务（pending -> claimed）：${JSON.stringify(woken)}`,
    );

    // 默认 tasks CLI 与 listTasks 均返回当前活跃的 claimed 任务
    const activeBefore = jsonOutput(spawnSync(process.execPath, [plannersNoteCli, 'tasks', docPath], { encoding: 'utf8', env: process.env }));
    assert(activeBefore.tasks.length === 1 && activeBefore.tasks[0].id === woken.task.id && activeBefore.tasks[0].status === 'claimed',
      `tasks 默认应返回当前活跃任务：${JSON.stringify(activeBefore)}`);

    // 通过规范简洁 suggest 推送平铺 replace 建议（不改盘，紧凑回执不含历史 suggestions[] 与 mermaid_upgraded）
    const editedBody = `${body.raw.trimEnd()}（工作台已改）`;
    const sugPush = spawnSync(process.execPath, [plannersNoteCli, 'suggest', docPath, '--json-stdin'], {
      input: JSON.stringify({
        suggestions: [{
          kind: 'replace',
          source: 'agent',
          task_id: woken.task.id,
          exact: body.raw,
          headingPath: body.headingPath,
          replacement: editedBody,
          reason: '收紧正文表述',
        }],
      }),
      encoding: 'utf8',
      env: process.env,
    });
    assert(sugPush.status === 0, `规范 suggest 推送必须成功：${sugPush.stderr}\n${sugPush.stdout}`);
    const sugData = JSON.parse(sugPush.stdout);
    assert(
      sugData.ok === true
      && sugData.status === 'ok'
      && sugData.added?.length === 1
      && sugData.added[0].resolved?.status === 'resolved'
      && !('suggestions' in sugData)
      && !('mermaid_upgraded' in sugData),
      `suggest 必须返回紧凑规范回执：${JSON.stringify(sugData)}`,
    );
    assert(!readFileSync(docPath, 'utf8').includes('（工作台已改）'),
      '未采纳前磁盘 .md 不得被模型直接改写');

    // 前端点选采纳落盘，再完结任务
    const accepted = await fetch(`${srv.baseUrl}/api/suggest/decide`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ id: sugData.added[0].id, decision: 'accept' }),
    });
    assert(accepted.ok, `采纳建议必须成功：${await accepted.clone().text()}`);

    const completed = jsonOutput(spawnSync(process.execPath, [
      plannersNoteCli, 'tasks', docPath, '--complete', woken.task.id, '--summary', '已推送并采纳建议',
    ], { encoding: 'utf8', env: process.env }));
    assert(completed.task.status === 'completed', `tasks --complete 必须完结任务：${JSON.stringify(completed)}`);

    // 验证 active-only tasks：默认 tasks 为空，--all 保留历史记录
    const activeAfterCli = jsonOutput(spawnSync(process.execPath, [plannersNoteCli, 'tasks', docPath], { encoding: 'utf8', env: process.env }));
    const activeAfterApi = await listTasks(docPath);
    const allAfterCli = jsonOutput(spawnSync(process.execPath, [plannersNoteCli, 'tasks', docPath, '--all'], { encoding: 'utf8', env: process.env }));
    assert(activeAfterCli.tasks.length === 0 && activeAfterApi.tasks.length === 0,
      `完结后默认 tasks 必须只返活跃任务（为空）：cli=${JSON.stringify(activeAfterCli)} api=${JSON.stringify(activeAfterApi)}`);
    assert(allAfterCli.tasks.length === 1 && allAfterCli.tasks[0].status === 'completed',
      `tasks --all 必须保留已完结历史任务：${JSON.stringify(allAfterCli)}`);

    const diskAfter = readFileSync(docPath, 'utf8');
    assert(diskAfter.includes('（工作台已改）'), '采纳后的修改必须落盘');
    assert(diskAfter.includes('```mermaid') && diskAfter.includes('flowchart LR'),
      '落盘后必须完整保留行内 Mermaid 代码块');
    assert(diskAfter.includes('![同一张时点图在品类页复用作替代关系示意](assets/circadian-moments.svg)'),
      '落盘后必须完整保留相对图片引用与表格/出处');
    assert(!diskAfter.includes('<!-- b:'), '落盘后的 .md 不得残留任何私有锚点');
    assert(!existsSync(join(workDir, '.planners', 'by-page.assets.json')), '整个流程不得生成 by-page.assets.json');
    assert(validate(docPath).valid === true, '采纳落盘后必须仍通过薄内核 check.mjs');
  } finally {
    await srv.close();
  }

  // 8. 同目录双稿共存 E2E：v2.0 零脚本 storyline.md（## Action Title、零「主张：」）+ 原生 by-page.md → 隔离 DSH surface + 并发 /api/sync + 零锚点 + 同步后 check 通过
  {
    const e2eProject = join(temp, 'e2e-coexist');
    const e2ePlanners = join(e2eProject, '.planners');
    mkdirSync(e2ePlanners, { recursive: true });
    const e2eStoryline = join(e2ePlanners, 'storyline.md');
    const e2eByPage = join(e2ePlanners, 'by-page.md');
    writeFileSync(e2eStoryline, storylineText, 'utf8');
    writeFileSync(e2eByPage, sampleWithMermaid, 'utf8');
    cpSync(join(fixtures, 'assets'), join(e2ePlanners, 'assets'), { recursive: true });

    assert(!/^主张：/m.test(storylineText) && !storylineText.includes('<!-- b:'),
      'E2E: storyline.md 为 v2.0 零脚本 Action Title 纯净文档');
    assert(validate(e2eByPage).valid === true, 'E2E: by-page.md 初始即过薄内核 check.mjs');

    // 通过公开 ESM API buildSurface 生成两份 DSH surface：同目录分桶隔离、统一 queue.json、懒加载 Mermaid
    const storySurface = await buildSurface({ docPath: e2eStoryline });
    const bypageSurface = await buildSurface({ docPath: e2eByPage });
    assert(storySurface.ok && bypageSurface.ok, 'E2E: 两份纯净文档均能生成 DSH surface');
    assert(storySurface.surface_path !== bypageSurface.surface_path, 'E2E: 同目录双稿 surface 必须分桶隔离');
    assert(storySurface.surface.id !== bypageSurface.surface.id, 'E2E: 同目录双稿 surface id 必须不同');
    assert(
      storySurface.surface.watch.includes('queue.json')
      && bypageSurface.surface.watch.includes('queue.json')
      && !('mermaid_inlined' in bypageSurface),
      `E2E: DSH surface 必须监听统一 queue.json 且使用懒加载 Mermaid：${JSON.stringify(bypageSurface.surface.watch)}`,
    );

    // 并发打开两份 Planners-note 服务，各自通过 /api/sync 改字且互不串台
    const sent = [];
    const launch = (docPath, thread) => startServer({
      docPath, idleExitGraceMs: 0,
      desktop: {
        env: { CODEX_THREAD_ID: thread }, root: e2ePlanners,
        deliver: async ({ submissionId }) => {
          sent.push({ thread, submissionId });
          return { state: 'queued' };
        },
      },
    });
    const srvStory = await launch(e2eStoryline, 'aaaa0000-aaaa-4321-8000-012345678901');
    const srvBypage = await launch(e2eByPage, 'bbbb0000-aaaa-4321-8000-012345678902');
    try {
      const snapStory = await (await fetch(`${srvStory.baseUrl}/api/doc`)).json();
      const snapBypage = await (await fetch(`${srvBypage.baseUrl}/api/doc`)).json();
      assert(
        snapStory.frontmatter?.doc === 'storyline'
        && snapStory.outline.filter((h) => h.level === 2).length === 10
        && snapBypage.frontmatter?.doc === 'by-page'
        && snapBypage.outline.filter((h) => h.level === 2).length === 4,
        'E2E: 双服务各自读出正确的 doc 类型与 Action Title / 页面大纲',
      );

      const [syncStory, syncBypage] = await Promise.all([
        fetch(`${srvStory.baseUrl}/api/sync`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: srvStory.baseUrl },
          body: JSON.stringify({
            session_id: srvStory.sessionId,
            bind_token: srvStory.bindToken,
            base_sha256: snapStory.sha256,
            content: snapStory.content.replace(/^(## [^\n]+)/m, '$1（E2E主线已同步）'),
          }),
        }),
        fetch(`${srvBypage.baseUrl}/api/sync`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: srvBypage.baseUrl },
          body: JSON.stringify({
            session_id: srvBypage.sessionId,
            bind_token: srvBypage.bindToken,
            base_sha256: snapBypage.sha256,
            content: snapBypage.content.replace(/(### 正文\n\n[^\n]+)/, '$1（E2E逐页已同步）'),
          }),
        }),
      ]);
      assert(syncStory.ok, `E2E: storyline /api/sync 必须成功：${await syncStory.clone().text()}`);
      assert(syncBypage.ok, `E2E: by-page /api/sync 必须成功：${await syncBypage.clone().text()}`);

      const storyDisk = readFileSync(e2eStoryline, 'utf8');
      const bypageDisk = readFileSync(e2eByPage, 'utf8');
      assert(storyDisk.includes('（E2E主线已同步）') && !storyDisk.includes('（E2E逐页已同步）') && !/^主张：/m.test(storyDisk),
        'E2E: storyline 只含自己的 Action Title 修改且保持零「主张：」');
      assert(bypageDisk.includes('（E2E逐页已同步）') && !bypageDisk.includes('（E2E主线已同步）') && bypageDisk.includes('```mermaid'),
        'E2E: by-page 只含自己的正文修改且保留行内 Mermaid');
      assert(!/<!--\s*b:/.test(storyDisk) && !/<!--\s*b:/.test(bypageDisk),
        'E2E: 两份磁盘文件保持 100% 纯净零锚点');
      assert(!existsSync(join(e2ePlanners, 'by-page.assets.json')),
        'E2E: 同目录双稿共存零 by-page.assets.json 旁路清单');
      for (const [srv, docPath, exact] of [[srvStory, e2eStoryline, 'E2E主线已同步'], [srvBypage, e2eByPage, 'E2E逐页已同步']]) {
        const post = async (route, data) => (await fetch(srv.baseUrl + '/api/' + route, {
          method: 'POST', headers: { 'content-type': 'application/json', origin: srv.baseUrl },
          body: JSON.stringify({ ...data, session_id: srv.sessionId, bind_token: srv.bindToken }),
        })).json();
        const before = readFileSync(docPath, 'utf8');
        assert((await post('note', { scope: 'doc', text: '精简' + exact })).ok, '批注必须保存');
        const { task } = await post('note/submit', {});
        const received = sent.filter(r => r.thread === srv.sessionId);
        assert(received.length === 1 && received[0].submissionId === task.id, '各自原对话只收到本批一次');
        const claim = await claimTask(docPath, { task_id: task.id, session_id: srv.sessionId });
        assert(!claim.resumed && claim.task.items[0].text === '精简' + exact, '按批认领正确文稿');
        const result = await pushSuggestions(docPath, [{ exact, replacement: '已同步', reason: '精简' }]);
        assert(result.added[0].resolved.status === 'resolved', '回稿定位正确');
        await completeTask(docPath, { task_id: task.id, session_id: srv.sessionId });
        assert(readFileSync(docPath, 'utf8') === before, '回稿保留作者最新改动');
      }
      assert(validate(e2eByPage).valid === true, 'E2E: sync 后 by-page 必须仍过薄内核 check.mjs');
    } finally {
      await srvStory.close();
      await srvBypage.close();
    }
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
  if (modulesHomeTemp) rmSync(modulesHomeTemp, { recursive: true, force: true });
}

pass('By-page 文档（v2.0）：薄内核 5 条不变式、无清单相对配图与行内 Mermaid、Planners-note v2.0 公开 ESM 接缝（原子 wait / 规范 suggest / 活跃 tasks）及同目录 v2.0 双稿共存 E2E 全通过');

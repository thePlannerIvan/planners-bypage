#!/usr/bin/env node
/**
 * By-page 文档（planners-doc/2）的纵向切片：
 *   · 模板与真实样例（含图、含表、含出处）通过 Bypage 校验；
 *   · 校验在公共 validate-doc.mjs 之上，只加 Bypage 三段规则、页末出处与图片登记；
 *   · 删正文 / 删页末出处 必须被拒，出处不在页末要报警；
 *   · 从 Storyline 文档交接过来，页、主张与来源不丢；
 *   · Planners-note 读取纯文档、validate-assets 校验 doc-assets/1、批注派发、suggest 推送与采纳落盘闭环。
 *
 * 必须解析到 Planners-note：
 *
 *   PLANNERS_MODULES_HOME=<含 planners-note/ 的目录> node evals/bypage-doc/run.mjs
 *   PLANNERS_NOTE_HOME=<planners-note 检出目录> node evals/bypage-doc/run.mjs
 *
 * 后者只被本套与其余文档用例翻译成 PLANNERS_MODULES_HOME；正式环境不需要它们。
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { assert, jsonOutput, pass } from '../lib/assert.mjs';
import { moduleScript } from '../../scripts/lib/planners-modules.mjs';

const localEditor = process.env.PLANNERS_NOTE_HOME;
if (localEditor) {
  const modulesHome = mkdtempSync(join(tmpdir(), 'bypage-md-modules-'));
  symlinkSync(resolve(localEditor), join(modulesHome, 'planners-note'), 'dir');
  process.env.PLANNERS_MODULES_HOME = modulesHome;
}

const root = resolve(import.meta.dirname, '../..');
const fixtures = join(root, 'evals', 'fixtures');
const validator = join(root, 'scripts', 'check.mjs');
const template = join(root, 'templates', 'by-page.md');
const sample = join(fixtures, 'labbrand-by-page.md');
const storyline = join(fixtures, 'labbrand-storyline.md');

function coreScript(relPath) {
  try {
    return moduleScript('planners-note', relPath);
  } catch (error) {
    throw new Error('本测试依赖 planners-note；'
      + '设 PLANNERS_NOTE_HOME=<检出目录> 再跑。\n' + error.message);
  }
}
const plannersNoteCli = coreScript('scripts/planners-note.mjs');

function validate(file, args = [], status = 0) {
  const result = spawnSync(process.execPath, [validator, file, ...args], { encoding: 'utf8', env: process.env });
  assert(result.status === status,
    `check.mjs 退出码应为 ${status}，实际 ${result.status}\n${result.stdout}\n${result.stderr}`);
  return JSON.parse(result.stdout);
}
const codes = (receipt) => (receipt.errors || []).map((error) => error.code);
const temp = mkdtempSync(join(tmpdir(), 'bypage-doc-'));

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
  const { start, end, page } = pageRange(text, pageTitle, /\n## /);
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
  // 从页末往上走：跳过引用与引用之间的空行，撞到正文就是这串出处的起点。
  let firstQuote = -1;
  for (let index = lastContent - 1; index >= 0; index -= 1) {
    if (lines[index].startsWith('> ')) { firstQuote = index; continue; }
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

// 1. 模板：契约头 + `#` 章节 / `##` 页 / 三段标题块 + 页末出处；不手写锚点。
const templateReceipt = validate(template);
assert(templateReceipt.contract === 'planners-doc/2' && templateReceipt.valid === true,
  'By-page 模板必须通过 Bypage 校验', JSON.stringify(templateReceipt.errors));
assert(templateReceipt.checked.doc === 'by-page' && templateReceipt.checked.project,
  '模板文档头要有 doc: by-page 与 project');
assert(templateReceipt.checked.pages >= 2, '模板至少展示两页');
assert(templateReceipt.checked.pages_with_sections === templateReceipt.checked.pages,
  '模板每页都要有三段');
assert(templateReceipt.checked.source_blocks >= templateReceipt.checked.pages,
  '模板每页都要有页末出处', JSON.stringify(templateReceipt.checked));

// 2. 真实样例：4 页，含图、含表、含页末出处；公共结构校验零错误。
const sampleReceipt = validate(sample);
assert(sampleReceipt.valid === true, '真实样例必须通过 Bypage 校验', JSON.stringify(sampleReceipt.errors));
assert(sampleReceipt.checked.chapters === 4, '样例是 4 章', JSON.stringify(sampleReceipt.checked));
assert(sampleReceipt.checked.pages === 4, '样例是 4 页', JSON.stringify(sampleReceipt.checked));
assert(sampleReceipt.checked.pages_with_sections === 4, '四页都要有三段');
assert(sampleReceipt.checked.images === 2, '样例要读出 2 处图片引用', JSON.stringify(sampleReceipt.checked));
assert(sampleReceipt.checked.source_blocks >= 4, '每页页末都要有出处', JSON.stringify(sampleReceipt.checked));
assert(!/^#### /m.test(sampleText), '从 /2 起 ## 是页、页内标题块从 ### 开始，样例不再有 #### 结构');
assert(sampleText.includes('| 使用场景 | 替代对象 |'), '样例要含表格');
assert(sampleText.includes('![下午三点与睡前两个状态切换时点](assets/circadian-moments.svg)'), '样例要含真实图片引用');
assert(!/【核查|\[核查|〔待核〕|<!--\s*fact/.test(sampleText), '正文不放核查角标');

// 3. 删掉某页正文内容：被拒，错误点名到页。
const noBody = join(temp, 'by-page-no-body.md');
writeFileSync(noBody, mapPageSection(sampleText, '用工程链把「有效」做成可交付', '正文',
  (section) => `${section.split('\n')[0]}\n`));
const noBodyReceipt = validate(noBody, [], 1);
const bodyError = noBodyReceipt.errors.find((error) => error.code === 'page_body_empty');
assert(bodyError && bodyError.page.includes('用工程链把「有效」做成可交付'),
  '删掉整页正文必须报 page_body_empty 并点名页', JSON.stringify(noBodyReceipt.errors));

// 3b. 口播 / 制作按需留空或省略：只写 ### 正文（或仅留其中一个可选段，或留空可选段）均合法。
const minimalPageDoc = (pageBody) => `---
contract: planners-doc/2
doc: by-page
project: 可选小节测试
---

# 一、测试

## 只需正文的页面

${pageBody}

> 来源：测试记录（2026-11-24）。
`;
const onlyBodyPath = join(temp, 'by-page-only-body.md');
writeFileSync(onlyBodyPath, minimalPageDoc('### 正文\n\n本页只需正文的完整陈述。'));
const onlyBodyReceipt = validate(onlyBodyPath);
assert(onlyBodyReceipt.valid === true && onlyBodyReceipt.checked.pages_with_sections === 1,
  '省略口播与制作只写正文必须通过', JSON.stringify(onlyBodyReceipt.errors));

const bodyPlusProdPath = join(temp, 'by-page-body-prod.md');
writeFileSync(bodyPlusProdPath, minimalPageDoc('### 正文\n\n本页只需要制作提示。\n\n### 制作\n\n使用单图居中排版。'));
assert(validate(bodyPlusProdPath).valid === true, '省略口播仅保留正文与制作必须通过');

const emptyOptionalsPath = join(temp, 'by-page-empty-optionals.md');
writeFileSync(emptyOptionalsPath, minimalPageDoc('### 正文\n\n可选段标题保留但留空。\n\n### 口播\n\n### 制作'));
assert(validate(emptyOptionalsPath).valid === true, '口播与制作标题保留但留空必须通过');

// 3c. 省略口播/制作且 ### 正文 为空（紧接页末出处）：不得把页末出处当成正文内容，仍报 page_body_empty。
const onlyBodyEmptyPath = join(temp, 'by-page-only-body-empty.md');
writeFileSync(onlyBodyEmptyPath, minimalPageDoc('### 正文'));
const onlyBodyEmptyReceipt = validate(onlyBodyEmptyPath, [], 1);
assert(codes(onlyBodyEmptyReceipt).includes('page_body_empty'),
  '省略可选段且正文为空时不能把页末出处误判为正文内容', JSON.stringify(onlyBodyEmptyReceipt.errors));

// 3d. 缺少必填 ### 正文（仅写口播/制作）：必须报 page_section_missing 且 field 为 正文。
const missingBodyHeadingPath = join(temp, 'by-page-missing-body-heading.md');
writeFileSync(missingBodyHeadingPath, minimalPageDoc('### 口播\n\n这里只有口播没有正文。\n\n### 制作\n\n配图占位。'));
const missingBodyHeadingReceipt = validate(missingBodyHeadingPath, [], 1);
const missingBodyErr = missingBodyHeadingReceipt.errors.find((error) => error.code === 'page_section_missing');
assert(missingBodyErr && missingBodyErr.field === '正文',
  '缺少 ### 正文 必须报 page_section_missing 且 field 为 正文', JSON.stringify(missingBodyHeadingReceipt.errors));

// 4. 删掉某页页末的出处：被拒（来源必须随文档交付）。
const noSources = join(temp, 'by-page-no-sources.md');
writeFileSync(noSources, mapPageSources(sampleText, '新品类叫「植物节律液」，卖的是状态切换', () => ''));
const noSourcesReceipt = validate(noSources, [], 1);
const sourcesError = noSourcesReceipt.errors.find((error) => error.code === 'page_sources_empty');
assert(sourcesError && sourcesError.page.includes('新品类叫「植物节律液」'),
  '删掉页末出处必须被拒并点名页', JSON.stringify(noSourcesReceipt.errors));

// 4b. 出处还在、但不在页末：位置就是语义，页中引用不算出处。
const strayTarget = '微季候 / MIKORA：与节气同频的掌心微节律';
let strayQuotes = '';
const strayDoc = mapPageSources(sampleText, strayTarget, (section) => { strayQuotes = section; return ''; });
const straySources = join(temp, 'by-page-stray-sources.md');
writeFileSync(straySources, strayDoc.replace(`## ${strayTarget}\n`, `## ${strayTarget}\n\n${strayQuotes}\n`));
const strayReceipt = validate(straySources, [], 1);
assert(strayReceipt.errors.some((error) => error.code === 'page_sources_empty'),
  '出处不在页末时必须报出「没有出处」', JSON.stringify(strayReceipt.errors));
assert(strayReceipt.warnings.some((warning) => warning.code === 'page_sources_not_at_end'),
  '出处不在页末时要点明位置规则', JSON.stringify(strayReceipt.warnings));

// 4c. 照旧写 `### Sources` 标题块：被拒，并指向页末引用。
const sourcesHeading = join(temp, 'by-page-sources-heading.md');
writeFileSync(sourcesHeading, mapPageSources(sampleText, '把下午三点和睡前那一刻的状态调回来',
  (section) => `### Sources\n${section}`));
const sourcesHeadingReceipt = validate(sourcesHeading, [], 1);
assert(sourcesHeadingReceipt.errors.some((error) => error.code === 'page_section_unknown' && /页末连续的引用/.test(error.message)),
  '### Sources 不再是合法小节，必须指向页末引用', JSON.stringify(sourcesHeadingReceipt.errors));

// 5. 三段顺序被破坏：被拒（含重复冲突与省略某段后的顺序错乱）。
const reordered = join(temp, 'by-page-reordered.md');
const swapped = mapPageSection(sampleText, '把下午三点和睡前那一刻的状态调回来', '口播',
  (section) => section.replace('### 口播', '### 制作'));
writeFileSync(reordered, swapped);
const reorderedReceipt = validate(reordered, [], 1);
assert(reorderedReceipt.errors.some((error) => ['page_section_order', 'page_section_duplicate'].includes(error.code)),
  '三段顺序被破坏必须被拒', JSON.stringify(reorderedReceipt.errors));

const reversedWithoutDupPath = join(temp, 'by-page-reversed-optional.md');
writeFileSync(reversedWithoutDupPath, minimalPageDoc('### 制作\n\n配图在先。\n\n### 正文\n\n正文在后。'));
assert(codes(validate(reversedWithoutDupPath, [], 1)).includes('page_section_order'),
  '省略口播但制作写在正文之前必须报 page_section_order');

const unknownCasingPath = join(temp, 'by-page-unknown-casing.md');
writeFileSync(unknownCasingPath, minimalPageDoc('### 正文\n\n正文。\n\n### 口播稿\n\n错拼小节名。'));
assert(codes(validate(unknownCasingPath, [], 1)).includes('page_section_unknown'),
  '未知或错拼可选小节标题必须报 page_section_unknown');

// 6. 图片文件在、但没登记：被拒（图块走 doc-assets/1）。
const unregisteredDir = join(temp, 'unregistered');
mkdirSync(unregisteredDir, { recursive: true });
writeFileSync(join(unregisteredDir, 'by-page.md'), sampleText);
cpSync(join(fixtures, 'assets'), join(unregisteredDir, 'assets'), { recursive: true });
writeFileSync(join(unregisteredDir, 'by-page.assets.json'), JSON.stringify({ contract: 'doc-assets/1', doc: 'by-page.md', assets: [] }));
const unregistered = validate(join(unregisteredDir, 'by-page.md'), [], 1);
assert(codes(unregistered).includes('asset_unregistered'),
  '图片没登记进 doc-assets 清单必须被拒', JSON.stringify(unregistered.errors));

// 7. 图片文件不存在：被拒（公共校验器的 image_missing 原样合并）。
const missingDir = join(temp, 'missing-image');
mkdirSync(missingDir, { recursive: true });
writeFileSync(join(missingDir, 'by-page.md'), sampleText);
const missing = validate(join(missingDir, 'by-page.md'), [], 1);
assert(codes(missing).includes('image_missing'),
  '图片文件不存在必须被拒', JSON.stringify(missing.errors));

// 8. 拿 storyline 文档当 by-page 交：被拒。
const wrongKind = validate(storyline, [], 1);
assert(codes(wrongKind).includes('doc_kind'), 'storyline 文档不能按 by-page 校验', JSON.stringify(wrongKind.errors));

// 9. 从 Storyline 文档交接：页、主张、章节与来源原样带到 By-page，不再经过旧 JSON。
const importer = join(root, 'scripts', 'import-storyline-doc.mjs');
const projectDir = join(temp, 'project');
mkdirSync(join(projectDir, '.planners'), { recursive: true });
const importedPath = join(projectDir, '.planners', 'by-page.md');
const imported = jsonOutput(spawnSync(process.execPath, [
  importer, '--storyline', storyline, '--output', importedPath,
], { encoding: 'utf8', env: process.env }));
assert(imported.valid === true, 'Storyline 交接必须成功', JSON.stringify(imported));
assert(imported.pages === 10 && imported.mapping.length === 10, '样例主线 10 页要 1:1 落到 By-page', JSON.stringify(imported));
assert(imported.claims === 10 && imported.pages_with_sources === 10, '每页的主张与来源都要带过来', JSON.stringify(imported));
const importedText = readFileSync(importedPath, 'utf8');
assert(/^---\ncontract: planners-doc\/2\ndoc: by-page\nproject: 朗标笔试案\n---/m.test(importedText),
  '交接产物必须是 planners-doc/2 的 by-page 文档');
assert(!/^# 朗标笔试案/m.test(importedText), '文档名只在文档头的 project 里，正文第一条结构是 # 章节');
for (const page of imported.mapping) {
  assert(page.by_page.title === page.storyline.title && page.by_page.chapter === page.storyline.chapter,
    `页身份必须按章节+顺序+标题对应：${JSON.stringify(page)}`);
  assert(importedText.includes(`## ${page.by_page.title}`), '每页标题必须落到文档里');
  assert(importedText.includes(page.claim), `主张必须原样保留：${page.claim}`);
}
const importedReceipt = validate(importedPath);
assert(importedReceipt.valid === true, '交接产物必须直接通过 Bypage 校验', JSON.stringify(importedReceipt.errors));
assert(importedReceipt.checked.pages === 10 && importedReceipt.checked.pages_with_sections === 10,
  '交接产物每页三段齐全', JSON.stringify(importedReceipt.checked));
assert(importedText.includes('> 笔试任务书：'), '主线的页末出处要随文档带过来，仍是引用');
const overwrite = spawnSync(process.execPath, [importer, '--storyline', storyline, '--output', importedPath], { encoding: 'utf8', env: process.env });
assert(overwrite.status !== 0 && /已存在|保留|覆盖/.test(overwrite.stderr + overwrite.stdout), '已有逐页稿不许被交接覆盖');
const notStoryline = spawnSync(process.execPath, [importer, '--storyline', sample, '--output', join(temp, 'wrong.md')], { encoding: 'utf8', env: process.env });
assert(notStoryline.status !== 0, 'Storyline 交接只接收 doc: storyline 的文档');

// 10. Planners-note：读取纯净文档（零磁盘锚点）、派发批注、推送 replace 建议并点选采纳落盘。
const { startServer } = await import(pathToFileURL(coreScript('scripts/lib/server.mjs')));
const workDir = join(temp, 'workbench');
mkdirSync(join(workDir, '.planners'), { recursive: true });
const docPath = join(workDir, '.planners', 'by-page.md');
writeFileSync(docPath, sampleText);
cpSync(join(fixtures, 'assets'), join(workDir, '.planners', 'assets'), { recursive: true });
const sampleAssets = JSON.parse(readFileSync(join(fixtures, 'labbrand-by-page.assets.json'), 'utf8'));
sampleAssets.doc = 'by-page.md';
writeFileSync(join(workDir, '.planners', 'by-page.assets.json'), JSON.stringify(sampleAssets, null, 2));
const srv = await startServer({ docPath, port: 0, idleExitGraceMs: 0 });
try {
  const home = await fetch(srv.baseUrl);
  assert(home.ok && (await home.text()).includes('Planners-note'), 'Planners-note 页面必须能打开');
  const first = await (await fetch(`${srv.baseUrl}/api/doc`)).json();
  assert(first.frontmatter?.contract === 'planners-doc/2'
    && first.frontmatter?.doc === 'by-page'
    && first.frontmatter?.project === '朗标笔试案',
  'Planners-note 要读出文档头三元组');
  const pagesOutline = first.outline.filter((h) => h.level === 2);
  assert(pagesOutline.length === 4, 'Planners-note 大纲要读出 4 页', JSON.stringify(pagesOutline.length));
  assert(first.blocks.length >= 40, 'Planners-note 要解析出全部内容块', JSON.stringify(first.blocks.length));
  assert(!readFileSync(docPath, 'utf8').includes('<!-- b:'), '打开纯净文档不得向磁盘写入私有锚点');

  const pageBlocks = first.blocks.filter((block) => block.headingPath.includes('新品类叫「植物节律液」，卖的是状态切换'));
  for (const section of ['正文', '口播', '制作']) {
    assert(pageBlocks.some((block) => block.type === 'heading' && block.raw.includes(`### ${section}`)),
      `要解析出「${section}」段`);
  }
  assert(!pageBlocks.some((block) => block.type === 'heading' && block.raw.includes('Sources')),
    '出处不再是标题块：页末引用就是出处区');
  assert(pageBlocks.some((block) => block.type === 'table'), '含表页要读出表格块');
  assert(pageBlocks.some((block) => block.type === 'paragraph' && block.raw.includes('circadian-moments.svg')), '含图页要读出图片引用');
  assert(pageBlocks.some((block) => block.type === 'blockquote' && block.raw.includes('替代品与场景')),
    '含出处页要读出来源引用块');

  // 提交一条批注并派发至旁路队列 tasks.json
  const body = pageBlocks.find((block) => block.type === 'paragraph' && block.raw.startsWith('定义新品类'));
  assert(body, '含表页要能定位到正文段落');
  const noteAdded = await fetch(`${srv.baseUrl}/api/note`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: srv.baseUrl },
    body: JSON.stringify({
      scope: 'fragment',
      text: '把这一页写紧一点；图、表、来源都保留，只改正文措辞。',
      anchor: { headingPath: body.headingPath, exact: body.raw },
    }),
  });
  assert(noteAdded.ok, '添加批注必须成功', await noteAdded.clone().text());
  const submitted = await fetch(`${srv.baseUrl}/api/note/submit`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: srv.baseUrl },
    body: JSON.stringify({}),
  });
  const submitReceipt = await submitted.json();
  assert(submitted.ok && submitReceipt.task?.kind === 'notes', '批注提交必须进入 tasks.json', JSON.stringify(submitReceipt));

  const taskList = jsonOutput(spawnSync(process.execPath, [plannersNoteCli, 'tasks', docPath], { encoding: 'utf8', env: process.env }));
  assert(taskList.tasks.some((t) => t.id === submitReceipt.task.id), 'tasks CLI 要能读回这条任务', JSON.stringify(taskList));

  const taken = jsonOutput(spawnSync(process.execPath, [plannersNoteCli, 'tasks', docPath, '--take'], { encoding: 'utf8', env: process.env }));
  assert(taken.task.id === submitReceipt.task.id && taken.task.status === 'claimed', 'tasks --take 必须领取任务', JSON.stringify(taken));

  // 通过 suggest 推送 replace 建议（不直接写盘），再由编辑器采纳并完结任务
  const editedBody = `${body.raw.trimEnd()}（工作台已改）`;
  const sugPush = spawnSync(process.execPath, [plannersNoteCli, 'suggest', docPath, '--json-stdin'], {
    input: JSON.stringify({
      suggestions: [{
        kind: 'replace',
        source: 'agent',
        task_id: taken.task.id,
        anchor: { headingPath: body.headingPath, exact: body.raw },
        replacement: editedBody,
        reason: '收紧正文表述',
      }],
    }),
    encoding: 'utf8',
    env: process.env,
  });
  assert(sugPush.status === 0, `suggest 推送必须成功：${sugPush.stderr}`);
  const sugData = JSON.parse(sugPush.stdout);
  assert(sugData.added.length === 1, 'suggest 应成功写入 1 条建议');
  assert(!readFileSync(docPath, 'utf8').includes('（工作台已改）'), '未采纳前磁盘 .md 不得被模型直接改写');

  const accepted = await fetch(`${srv.baseUrl}/api/suggest/decide`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: srv.baseUrl },
    body: JSON.stringify({ id: sugData.added[0].id, decision: 'accept' }),
  });
  assert(accepted.ok, '采纳建议必须成功', await accepted.clone().text());
  const completed = jsonOutput(spawnSync(process.execPath, [
    plannersNoteCli, 'tasks', docPath, '--complete', taken.task.id, '--summary', '已推送建议',
  ], { encoding: 'utf8', env: process.env }));
  assert(completed.task.status === 'completed', 'tasks --complete 必须完结任务');

  const diskAfter = readFileSync(docPath, 'utf8');
  assert(diskAfter.includes('（工作台已改）'), '采纳后的修改必须落盘');
  assert(!diskAfter.includes('<!-- b:'), '落盘后的 .md 不得残留任何私有锚点');
  assert(diskAfter.includes('![同一张时点图在品类页复用作替代关系示意]'),
    '图中引用与表格、来源块不被这次改写动到');
  validate(docPath);
  const assetsVal = jsonOutput(spawnSync(process.execPath, [plannersNoteCli, 'validate-assets', docPath], { encoding: 'utf8', env: process.env }));
  assert(assetsVal.valid === true, 'planners-note validate-assets 必须通过', JSON.stringify(assetsVal));
} finally {
  await srv.close();
}

// 11. 跨技能 E2E：planners-proposal 校验 → import-storyline-doc → planners-bypage 校验 → 同 .planners/ 目录分桶并开 + /api/sync + 零锚点验证
{
  const e2eProject = join(temp, 'e2e-coexist');
  const e2ePlanners = join(e2eProject, '.planners');
  mkdirSync(e2ePlanners, { recursive: true });
  const e2eStoryline = join(e2ePlanners, 'storyline.md');
  const e2eByPage = join(e2ePlanners, 'by-page.md');
  writeFileSync(e2eStoryline, readFileSync(storyline, 'utf8'));

  const proposalValidator = resolve(root, '..', 'planners-proposal', 'scripts', 'validate-storyline-doc.mjs');
  const proposalCheck = jsonOutput(spawnSync(process.execPath, [proposalValidator, e2eStoryline], { encoding: 'utf8', env: process.env }));
  assert(proposalCheck.valid === true, 'E2E: storyline.md 必须先过 planners-proposal 校验', JSON.stringify(proposalCheck.errors));

  const handoff = jsonOutput(spawnSync(process.execPath, [
    importer, '--storyline', e2eStoryline, '--output', e2eByPage,
  ], { encoding: 'utf8', env: process.env }));
  assert(handoff.valid === true && handoff.pages === 10, 'E2E: import-storyline-doc 必须生成 10 页 by-page.md');

  const bypageCheck = validate(e2eByPage);
  assert(bypageCheck.valid === true, 'E2E: 生成的 by-page.md 必须过 planners-bypage 校验', JSON.stringify(bypageCheck.errors));

  // 生成两份 DSH surface：同目录分桶隔离，互不覆盖
  const storySurface = jsonOutput(spawnSync(process.execPath, [plannersNoteCli, 'surface', e2eStoryline, '--json'], { encoding: 'utf8', env: process.env }));
  const bypageSurface = jsonOutput(spawnSync(process.execPath, [plannersNoteCli, 'surface', e2eByPage, '--json'], { encoding: 'utf8', env: process.env }));
  assert(storySurface.ok && bypageSurface.ok, 'E2E: 两份纯净文档都能生成 DSH surface');
  assert(storySurface.surface_path !== bypageSurface.surface_path, 'E2E: 同目录双稿 surface 必须分桶隔离');
  assert(storySurface.surface.id !== bypageSurface.surface.id, 'E2E: 同目录双稿 surface id 必须不同');

  // 同时打开两份 Planners-note 服务，各自通过 /api/sync 增量改字并保持校验通过、互不串台
  const srvStory = await startServer({ docPath: e2eStoryline, port: 0, sessionId: 'e2e-story', idleExitGraceMs: 0 });
  const srvBypage = await startServer({ docPath: e2eByPage, port: 0, sessionId: 'e2e-bypage', idleExitGraceMs: 0 });
  try {
    const snapStory = await (await fetch(`${srvStory.baseUrl}/api/doc`)).json();
    const snapBypage = await (await fetch(`${srvBypage.baseUrl}/api/doc`)).json();
    assert(snapStory.frontmatter?.doc === 'storyline' && snapBypage.frontmatter?.doc === 'by-page',
      'E2E: 双服务各自读出正确的 doc 类型');

    const syncStory = await fetch(`${srvStory.baseUrl}/api/sync`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: srvStory.baseUrl },
      body: JSON.stringify({
        session_id: srvStory.sessionId,
        bind_token: srvStory.bindToken,
        base_sha256: snapStory.sha256,
        content: snapStory.content.replace(/(主张：[^\n]+)/, '$1（E2E主线已同步）'),
      }),
    });
    assert(syncStory.ok, `E2E: storyline /api/sync 必须成功：${await syncStory.clone().text()}`);

    const syncBypage = await fetch(`${srvBypage.baseUrl}/api/sync`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: srvBypage.baseUrl },
      body: JSON.stringify({
        session_id: srvBypage.sessionId,
        bind_token: srvBypage.bindToken,
        base_sha256: snapBypage.sha256,
        content: snapBypage.content.replace(/(### 正文\n\n[^\n]+)/, '$1（E2E逐页已同步）'),
      }),
    });
    assert(syncBypage.ok, `E2E: by-page /api/sync 必须成功：${await syncBypage.clone().text()}`);

    const storyDisk = readFileSync(e2eStoryline, 'utf8');
    const bypageDisk = readFileSync(e2eByPage, 'utf8');
    assert(storyDisk.includes('（E2E主线已同步）') && !storyDisk.includes('（E2E逐页已同步）'), 'E2E: storyline 只含自己的修改');
    assert(bypageDisk.includes('（E2E逐页已同步）') && !bypageDisk.includes('（E2E主线已同步）'), 'E2E: by-page 只含自己的修改');
    assert(!/<!--\s*b:/.test(storyDisk) && !/<!--\s*b:/.test(bypageDisk), 'E2E: 两份磁盘文件保持 100% 纯净无锚点');

    assert(jsonOutput(spawnSync(process.execPath, [proposalValidator, e2eStoryline], { encoding: 'utf8', env: process.env })).valid === true,
      'E2E: sync 后 storyline 仍过 planners-proposal 校验');
    assert(validate(e2eByPage).valid === true, 'E2E: sync 后 by-page 仍过 planners-bypage 校验');
  } finally {
    await srvStory.close();
    await srvBypage.close();
  }
}

pass('By-page 文档：模板/真实样例如期通过；省略或留空可选口播/制作通过；删正文/缺正文/删页末出处/出处不在页末/错序或错拼小节/未登记图片与错文档类型被拒；Storyline 页/主张/来源 1:1 交接；Planners-note 批注派发、suggest 建议与采纳落盘闭环；同目录双稿 E2E 与零锚点纯净性通过');

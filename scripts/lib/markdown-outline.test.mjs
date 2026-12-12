import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { imageReferences, parseMarkdownOutline, parseYamlScalar, stripInlineCode } from './markdown-outline.mjs';

test('strips BOM and parses quoted/escaped YAML frontmatter', () => {
  const md = [
    '\uFEFF---',
    'contract: planners-doc/2',
    'doc: "by-page"',
    'project: "Brand \\"Alpha\\" \\\\ Case: 1"',
    'extra: \'Single \'\'Quoted\'\'\'',
    '---',
    '',
    '# 一、判断',
    '',
    '## 第一页',
    '',
    '### 正文',
    '',
    '测试通过。',
    '',
    '> 来源一',
  ].join('\n');

  const parsed = parseMarkdownOutline(md, { checkImages: false });
  assert.equal(parsed.front.contract, 'planners-doc/2');
  assert.equal(parsed.front.doc, 'by-page');
  assert.equal(parsed.front.project, 'Brand "Alpha" \\ Case: 1');
  assert.equal(parsed.front.extra, "Single 'Quoted'");
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.warnings.some((w) => w.code === 'front_matter_unknown'), true);
  assert.equal(parsed.chapters.length, 1);
  assert.equal(parsed.pages.length, 1);
  assert.equal(parsed.pages[0].sources.length, 1);
});

test('ignores headings, lists, and quotes inside fenced code blocks and detects unclosed fences', () => {
  const closed = [
    '---',
    'contract: planners-doc/2',
    'doc: by-page',
    'project: 围栏测试',
    '---',
    '',
    '# 一、章节',
    '',
    '## 代码样例页',
    '',
    '### 正文',
    '',
    '代码围栏里的井号与引用不触发结构切分。',
    '',
    '```markdown',
    '# 假章节',
    '## 假页面',
    '- 假支撑',
    '> 假出处',
    '```',
    '',
    '> 真出处',
  ].join('\n');

  const ok = parseMarkdownOutline(closed, { checkImages: false });
  assert.equal(ok.errors.length, 0);
  assert.equal(ok.chapters.length, 1);
  assert.equal(ok.pages.length, 1);
  assert.equal(ok.pages[0].sources.length, 1);
  assert.match(ok.pages[0].sources[0].raw, /^> 真出处/);
  assert.equal(ok.pages[0].blocks.some((b) => b.type === 'code' && b.closed === true), true);

  const unclosed = [
    '---',
    'contract: planners-doc/2',
    'doc: by-page',
    'project: 未闭合围栏',
    '---',
    '',
    '# 一、章节',
    '',
    '## 页',
    '',
    '~~~js',
    'const x = 1;',
  ].join('\n');

  const bad = parseMarkdownOutline(unclosed, { checkImages: false });
  assert.equal(bad.errors.some((e) => e.code === 'code_unclosed'), true);
});

test('imageReferences ignores multi-backtick inline code and preserves angle-bracket paths', () => {
  const refs = imageReferences(
    '看图 ``![ignored](assets/fake ` 1.png)`` 以及 `![also-ignored](assets/fake2.png)` 和 ![真实](<assets/real diagram.svg> "标题")',
  );
  assert.equal(refs.length, 1);
  assert.equal(refs[0].path, 'assets/real diagram.svg');
  assert.equal(refs[0].alt, '真实');
  assert.equal(refs[0].title, '标题');
});

test('captures optional legacy block anchor without requiring or writing anchors', () => {
  const md = [
    '---',
    'contract: planners-doc/2',
    'doc: by-page',
    'project: 过渡锚点',
    '---',
    '',
    '# 一、章 <!-- b:aaaaaa -->',
    '',
    '## 页 <!-- b:bbbbbb -->',
    '',
    '### 正文 <!-- b:cccccc -->',
    '',
    '![图](assets/fig.svg) <!-- b:dddddd -->',
    '',
    '> 来源 <!-- b:eeeeee -->',
  ].join('\n');

  const parsed = parseMarkdownOutline(md, { checkImages: false });
  assert.equal(parsed.errors.length, 0);
  const img = parsed.pages[0].blocks.find((b) => b.type === 'image');
  assert.equal(img.anchor, 'b:dddddd');
  assert.equal(img.raw, '![图](assets/fig.svg)');
});

test('checks relative image paths when docDir and checkImages are enabled', () => {
  const dir = mkdtempSync(join(tmpdir(), 'outline-img-'));
  try {
    mkdirSync(join(dir, 'assets'), { recursive: true });
    writeFileSync(join(dir, 'assets', 'ok.png'), 'png');
    const md = [
      '---',
      'contract: planners-doc/2',
      'doc: by-page',
      'project: 图检测试',
      '---',
      '',
      '# 一、章',
      '',
      '## 页',
      '',
      '### 正文',
      '',
      '![存在](assets/ok.png)',
      '![缺失](assets/missing.png)',
      '![绝对](/tmp/abs.png)',
    ].join('\n');

    const parsed = parseMarkdownOutline(md, { docDir: dir, checkImages: true });
    assert.equal(parsed.errors.some((e) => e.code === 'image_missing'), true);
    assert.equal(parsed.errors.some((e) => e.code === 'image_not_relative'), true);
    assert.equal(parsed.errors.filter((e) => e.line && e.message.includes('ok.png')).length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('shared parity: multi-backtick inline code, unquoted YAML # comments, and docDir image confinement', () => {
  // 1) Balanced multi-backtick inline code masks embedded single backticks, anchors, and image syntax
  const masked = stripInlineCode('前缀 ``code with ` inside and ![fake](../out.png) <!-- b:123456 -->`` 后缀');
  assert.equal(masked.includes('![fake]'), false);
  assert.equal(masked.includes('<!-- b:123456 -->'), false);
  assert.equal(masked.startsWith('前缀 '), true);
  assert.equal(masked.endsWith(' 后缀'), true);

  // 2) Unquoted YAML frontmatter scalar strips trailing whitespace-preceded # comments,
  //    while preserving # inside quotes and # without preceding whitespace (e.g. URL fragments / Brand#1)
  assert.deepEqual(parseYamlScalar('planners-doc/2 # 契约注释'), { ok: true, value: 'planners-doc/2' });
  assert.deepEqual(parseYamlScalar('Brand#1 https://demyth.info/deck#p2 # 尾部注释'), {
    ok: true,
    value: 'Brand#1 https://demyth.info/deck#p2',
  });
  assert.deepEqual(parseYamlScalar('"Quoted # Inside" # after quote'), { ok: true, value: 'Quoted # Inside' });
  assert.deepEqual(parseYamlScalar("'Single # Inside' # after quote"), { ok: true, value: 'Single # Inside' });

  // 3) Full parseMarkdownOutline integration: frontmatter comments + multi-backtick anchor/image masking + ../ confinement
  const outer = mkdtempSync(join(tmpdir(), 'outline-confine-'));
  try {
    const docDir = join(outer, 'doc');
    mkdirSync(join(docDir, 'assets'), { recursive: true });
    writeFileSync(join(docDir, 'assets', 'in-dir.svg'), '<svg/>');
    writeFileSync(join(outer, 'outside.png'), 'outside');
    symlinkSync(join(outer, 'outside.png'), join(docDir, 'assets', 'symlink-out.png'));

    const md = [
      '---',
      'contract: planners-doc/2 # inline comment on contract',
      'doc: by-page # inline comment on doc',
      'project: Brand#1 提案 # inline comment on project',
      '---',
      '',
      '# 一、章 ``<!-- b:111111 --> ` 保留``',
      '',
      '## 页一',
      '',
      '### 正文',
      '',
      '行内双反引号 ``![假越界](../outside.png) ` 样例`` 不触发图检。',
      '',
      '![目录内合法](./assets/in-dir.svg)',
      '![越界相对路径](../outside.png)',
      '![软链越界](assets/symlink-out.png)',
      '',
      '> 来源：调研报告 P01（2026-11）。',
    ].join('\n');

    const parsed = parseMarkdownOutline(md, { docDir, checkImages: true, expectedDoc: 'by-page' });
    assert.equal(parsed.front.contract, 'planners-doc/2');
    assert.equal(parsed.front.doc, 'by-page');
    assert.equal(parsed.front.project, 'Brand#1 提案');
    assert.equal(parsed.chapters[0].title, '一、章 ``<!-- b:111111 --> ` 保留``');
    assert.equal(parsed.chapters[0].block.anchor, undefined);

    const imgErrors = parsed.errors.filter((e) => e.code === 'image_outside_doc_dir');
    assert.equal(imgErrors.length, 2, `expected 2 image_outside_doc_dir errors (../ + symlink), got ${JSON.stringify(parsed.errors)}`);
    assert.equal(parsed.errors.some((e) => e.message.includes('in-dir.svg')), false);
  } finally {
    rmSync(outer, { recursive: true, force: true });
  }

  // 4) When sibling planners-proposal repo is present in workspace, markdown-outline.mjs stays byte-identical
  const siblingPath = resolve(import.meta.dirname, '../../../planners-proposal/scripts/lib/markdown-outline.mjs');
  const selfPath = resolve(import.meta.dirname, './markdown-outline.mjs');
  if (existsSync(siblingPath)) {
    assert.equal(
      readFileSync(selfPath, 'utf8'),
      readFileSync(siblingPath, 'utf8'),
      'planners-bypage and planners-proposal markdown-outline.mjs must remain byte-identical',
    );
  }
});

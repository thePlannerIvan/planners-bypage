import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = resolve(fileURLToPath(import.meta.url), '..');
const SKILL_ROOT = resolve(HERE, '..');
const CHECK = join(HERE, 'check.mjs');

function runCheck(args, env = process.env) {
  return spawnSync(process.execPath, [CHECK, ...args], { encoding: 'utf8', env });
}

function withTempDir(prefix, fn) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('CLI --help and -h are concise, mention 纯净文档 and --text, and omit retired flags', () => {
  for (const flag of ['--help', '-h']) {
    const res = runCheck([flag]);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /--text/);
    assert.match(res.stdout, /--help/);
    assert.match(res.stdout, /纯净文档/);
    for (const retired of ['--assets', '--manifest', '--source-index', '--final', '--check-render', '--copy']) {
      assert.equal(res.stdout.includes(retired), false, `${flag} must not mention retired flag ${retired}`);
    }
    assert.equal(res.stdout.includes('工作' + '稿'), false, `${flag} must not use forbidden term`);
  }
});

test('CLI rejects retired flags, unknown flags, invalid arg counts, and unreadable paths with exit 2', () => {
  const sample = join(SKILL_ROOT, 'templates/by-page.md');
  const cases = [
    [],
    [sample, sample],
    [sample, '--assets', 'by-page.assets.json'],
    [sample, '--manifest', 'diagram-manifest.json'],
    [sample, '--source-index', 'source-index.json'],
    [sample, '--final'],
    [sample, '--check-render'],
    ['--copy', sample],
    [sample, '--unknown-flag'],
    [join(SKILL_ROOT, 'does-not-exist.md')],
    [SKILL_ROOT],
  ];
  for (const args of cases) {
    const res = runCheck(args);
    assert.equal(res.status, 2, `args ${JSON.stringify(args)} must exit 2, got ${res.status}: ${res.stdout}${res.stderr}`);
    assert.equal(res.stderr.trim().length > 0, true, `args ${JSON.stringify(args)} must write diagnostics to stderr`);
  }
});

test('check.mjs is single-file self-contained with zero subprocess spawning or Planners-note coupling', () => {
  const source = readFileSync(CHECK, 'utf8');
  assert.equal(source.includes('spawnSync'), false);
  assert.equal(source.includes('planners-doc-workbench'), false);
  assert.equal(source.includes('planners-note'), false);
  assert.equal(source.includes('./lib/'), false, 'check.mjs must not import retired ./lib/ helpers');
});

test('check.mjs supports direct invocation through a symlink via realpathSync entry guard', () => {
  withTempDir('check-symlink-', (dir) => {
    const linked = join(dir, 'linked-check.mjs');
    symlinkSync(CHECK, linked);
    const res = spawnSync(process.execPath, [linked, join(SKILL_ROOT, 'templates/by-page.md')], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const json = JSON.parse(res.stdout);
    assert.equal(json.valid, true);
  });
});

test('check.mjs emits exact canonical JSON receipt for template and sample fixtures', () => {
  const templatePath = join(SKILL_ROOT, 'templates/by-page.md');
  const templateRes = runCheck([templatePath]);
  assert.equal(templateRes.status, 0, templateRes.stdout + templateRes.stderr);
  const templateJson = JSON.parse(templateRes.stdout);
  assert.equal(templateJson.contract, 'planners-doc/2');
  assert.equal(templateJson.valid, true);
  assert.deepEqual(templateJson.errors, []);
  assert.deepEqual(templateJson.warnings, []);
  assert.deepEqual(Object.keys(templateJson).sort(), ['checked', 'contract', 'errors', 'valid', 'warnings']);
  assert.deepEqual(
    Object.keys(templateJson.checked).sort(),
    ['chapters', 'contract', 'doc', 'images', 'pages', 'pages_with_sections', 'path', 'project', 'source_blocks'],
  );
  assert.equal(templateJson.checked.path, templatePath);
  assert.equal(templateJson.checked.contract, 'planners-doc/2');
  assert.equal(templateJson.checked.doc, 'by-page');
  assert.equal(templateJson.checked.project, '项目名');
  assert.equal(templateJson.checked.chapters, 2);
  assert.equal(templateJson.checked.pages, 2);
  assert.equal(templateJson.checked.pages_with_sections, 2);
  assert.equal(templateJson.checked.source_blocks, 1);
  assert.equal(templateJson.checked.images, 0);

  const samplePath = join(SKILL_ROOT, 'evals/fixtures/labbrand-by-page.md');
  const sampleRes = runCheck([samplePath]);
  assert.equal(sampleRes.status, 0, sampleRes.stdout + sampleRes.stderr);
  const sampleJson = JSON.parse(sampleRes.stdout);
  assert.deepEqual(sampleJson, {
    contract: 'planners-doc/2',
    valid: true,
    errors: [],
    warnings: [],
    checked: {
      path: samplePath,
      contract: 'planners-doc/2',
      doc: 'by-page',
      project: '朗标笔试案',
      chapters: 4,
      pages: 4,
      pages_with_sections: 4,
      source_blocks: 11,
      images: 2,
    },
  });
});

function writeDoc(dir, name, content) {
  const file = join(dir, name);
  writeFileSync(file, content);
  return file;
}

function checkDoc(dir, content, name = 'by-page.md') {
  const res = runCheck([writeDoc(dir, name, content)]);
  return { status: res.status, json: JSON.parse(res.stdout), stderr: res.stderr };
}

test('Invariant 1: accepts BOM, quoted/escaped YAML scalars, inline comments, and warns on unknown keys', () => {
  withTempDir('check-fm-ok-', (dir) => {
    const md = [
      '\uFEFF---',
      '# 顶部注释',
      'contract: "planners-doc/2" # 契约版本',
      "doc: 'by-page'",
      'project: "Brand \\"Alpha\\" \\\\ Case: 1" # 尾部注释',
      "owner: 'Team ''One'''",
      '---',
      '',
      '# 一、章',
      '',
      '## 页一',
      '',
      '### 正文',
      '',
      '有效正文。',
    ].join('\r\n');
    const { status, json } = checkDoc(dir, md);
    assert.equal(status, 0, JSON.stringify(json));
    assert.equal(json.valid, true);
    assert.equal(json.checked.contract, 'planners-doc/2');
    assert.equal(json.checked.doc, 'by-page');
    assert.equal(json.checked.project, 'Brand "Alpha" \\ Case: 1');
    assert.equal(json.warnings.some((w) => w.code === 'front_matter_unknown'), true);

    const hashInProject = [
      '---',
      'contract: planners-doc/2',
      'doc: by-page',
      'project: Brand#1 提案 # 非空后注释',
      '---',
      '',
      '# 一、章',
      '',
      '## 页一',
      '',
      '### 正文',
      '',
      '有效正文。',
    ].join('\n');
    const r2 = checkDoc(dir, hashInProject, 'hash.md');
    assert.equal(r2.status, 0, JSON.stringify(r2.json));
    assert.equal(r2.json.checked.project, 'Brand#1 提案');
    assert.deepEqual(r2.json.warnings, []);
  });
});

test('Invariant 1: rejects missing, unclosed, malformed, duplicate, or invalid contract/doc/project frontmatter', () => {
  withTempDir('check-fm-err-', (dir) => {
    const cases = [
      ['front_matter_missing', '# 一、章\n\n## 页一\n\n### 正文\n\n无文档头。'],
      ['front_matter_unclosed', '---\ncontract: planners-doc/2\ndoc: by-page\nproject: 未闭合\n\n# 一、章\n'],
      ['front_matter_syntax', '---\ncontract: planners-doc/2\ndoc: by-page\nnot a key value line\nproject: 语法错\n---\n\n# 一、章\n\n## 页\n\n### 正文\n\n正文。'],
      ['front_matter_syntax', '---\ncontract: planners-doc/2\ndoc: by-page\nproject: "未闭合双引号\n---\n\n# 一、章\n\n## 页\n\n### 正文\n\n正文。'],
      ['front_matter_syntax', '---\ncontract: planners-doc/2\ndoc: by-page\nproject: "引号后" 乱码\n---\n\n# 一、章\n\n## 页\n\n### 正文\n\n正文。'],
      ['front_matter_duplicate', '---\ncontract: planners-doc/2\ndoc: by-page\nproject: 一\nproject: 二\n---\n\n# 一、章\n\n## 页\n\n### 正文\n\n正文。'],
      ['contract_version', '---\ncontract: planners-doc/1\ndoc: by-page\nproject: 版本错\n---\n\n# 一、章\n\n## 页\n\n### 正文\n\n正文。'],
      ['doc_kind', '---\ncontract: planners-doc/2\ndoc: storyline\nproject: 类型错\n---\n\n# 一、章\n\n## 页\n\n### 正文\n\n正文。'],
      ['project_required', '---\ncontract: planners-doc/2\ndoc: by-page\nproject: "   "\n---\n\n# 一、章\n\n## 页\n\n### 正文\n\n正文。'],
      ['project_required', '---\ncontract: planners-doc/2\ndoc: by-page\nproject: # 仅注释\n---\n\n# 一、章\n\n## 页\n\n### 正文\n\n正文。'],
    ];
    for (const [idx, [expectedCode, md]] of cases.entries()) {
      const { status, json } = checkDoc(dir, md, `case-${idx}.md`);
      assert.equal(status, 1, `case ${idx} (${expectedCode}) must exit 1`);
      assert.equal(json.valid, false);
      const codes = json.errors.map((e) => e.code);
      assert.equal(codes.includes(expectedCode), true, `case ${idx}: expected ${expectedCode} in ${JSON.stringify(codes)}`);
    }
  });
});

function docWithBody(body, project = '测试项目') {
  return [
    '---',
    'contract: planners-doc/2',
    'doc: by-page',
    `project: ${project}`,
    '---',
    '',
    body,
  ].join('\n');
}

test('Invariant 2: inline mermaid and CommonMark backtick/tilde fences are opaque and respect 0-3 space & info-string rules', () => {
  withTempDir('check-fence-ok-', (dir) => {
    const md = docWithBody([
      '# 一、章',
      '',
      '## 含行内 Mermaid 与围栏样例页',
      '',
      '### 正文',
      '',
      '以下为行内示意图与语法边界测试：',
      '',
      '   ```mermaid',
      '   flowchart LR',
      '     # 假章节',
      '     ## 假页面',
      '     ### 假小节',
      '     A[输入] --> B[输出]',
      '     %% <!-- b:abcdef --> ![假图](missing.png)',
      '     > 假页末出处',
      '   ```',
      '',
      '````markdown',
      '```',
      '# 内部三反引号不提前闭合四反引号围栏',
      '## 仍处于围栏内',
      '```',
      '````',
      '',
      '~~~foo`bar',
      '# 波浪线围栏信息串允许反引号',
      '<!-- b:123456 -->',
      '~~~',
      '',
      '    ```未闭合但缩进四格不是围栏',
      '',
      '```foo`bar 含反引号的信息串不是围栏而是行内代码',
      '',
      '> 真实出处',
    ].join('\n'));
    const { status, json } = checkDoc(dir, md);
    assert.equal(status, 0, JSON.stringify(json));
    assert.equal(json.checked.chapters, 1);
    assert.equal(json.checked.pages, 1);
    assert.equal(json.checked.source_blocks, 1);
    assert.equal(json.checked.images, 0);
  });
});

test('Invariant 2: rejects unclosed backtick and tilde fences (including mismatched/shorter/trailing-text closers)', () => {
  withTempDir('check-fence-err-', (dir) => {
    const cases = [
      ['unclosed-backtick', '# 一、章\n\n## 页\n\n### 正文\n\n```mermaid\nflowchart TD\n  A-->B'],
      ['unclosed-tilde', '# 一、章\n\n## 页\n\n### 正文\n\n~~~js\nconst x = 1;'],
      ['shorter-closer', '# 一、章\n\n## 页\n\n### 正文\n\n````md\n```\n仍未闭合'],
      ['mismatched-closer', '# 一、章\n\n## 页\n\n### 正文\n\n```md\n~~~\n仍未闭合'],
      ['trailing-text-closer', '# 一、章\n\n## 页\n\n### 正文\n\n```md\n``` extra\n仍未闭合'],
    ];
    for (const [label, body] of cases) {
      const { status, json } = checkDoc(dir, docWithBody(body, label), `${label}.md`);
      assert.equal(status, 1, `${label} must exit 1`);
      assert.equal(json.errors.some((e) => e.code === 'code_unclosed'), true, `${label}: ${JSON.stringify(json.errors)}`);
    }
  });
});

test('Invariant 3: enforces chapter/page/section hierarchy, ordering, uniqueness, levels, and non-empty 正文', () => {
  withTempDir('check-hierarchy-err-', (dir) => {
    const cases = [
      ['document_without_pages', '# 一、仅有章无页\n\n章节导语。'],
      ['page_without_chapter', '## 无章之页\n\n### 正文\n\n内容。'],
      ['heading_empty', '# \n\n## 页一\n\n### 正文\n\n内容。'],
      ['heading_empty', '# 一、章\n\n##   \n\n### 正文\n\n内容。'],
      ['heading_empty', '# 一、章\n\n## 页一\n\n### 正文\n\n内容。\n\n####   '],
      ['page_content_before_section', '# 一、章\n\n## 页一\n\n游离在首个 ### 之前的段落。\n\n### 正文\n\n正常正文。'],
      ['page_content_before_section', '# 一、章\n\n## 页一\n\n#### 游离四级标题\n\n### 正文\n\n正常正文。'],
      ['page_content_before_section', '# 一、章\n\n## 页一\n\n```text\n游离代码块\n```\n\n### 正文\n\n正常正文。'],
      ['page_section_missing', '# 一、章\n\n## 缺正文页\n\n### 口播\n\n只有口播。\n\n### 制作\n\n只有制作。'],
      ['page_body_empty', '# 一、章\n\n## 空正文接口播\n\n### 正文\n\n### 口播\n\n有口播但正文为空。'],
      ['page_body_empty', '# 一、章\n\n## 空正文仅剩出处\n\n### 正文\n\n> 来源：调研报告 P01'],
      ['page_section_order', '# 一、章\n\n## 顺序颠倒\n\n### 制作\n\n配图。\n\n### 正文\n\n正文在后。'],
      ['page_section_order', '# 一、章\n\n## 制作在口播前\n\n### 正文\n\n正文。\n\n### 制作\n\n制作。\n\n### 口播\n\n口播。'],
      ['page_section_duplicate', '# 一、章\n\n## 重复小节\n\n### 正文\n\n第一段。\n\n### 制作\n\n制作一。\n\n### 制作\n\n制作二。'],
      ['page_section_level', '# 一、章\n\n## 错级正文\n\n#### 正文\n\n误用四级。\n\n##### 口播\n\n误用五级。\n\n###### 制作\n\n误用六级。'],
      ['page_section_unknown', '# 一、章\n\n## 错拼小节\n\n### 正文\n\n正文。\n\n### 口播稿\n\n错拼。'],
    ];
    for (const [idx, [expectedCode, body]] of cases.entries()) {
      const { status, json } = checkDoc(dir, docWithBody(body, `h-${idx}`), `h-${idx}.md`);
      assert.equal(status, 1, `case ${idx} (${expectedCode}) must exit 1: ${JSON.stringify(json)}`);
      const match = json.errors.find((e) => e.code === expectedCode);
      assert.ok(match, `case ${idx}: expected ${expectedCode} in ${JSON.stringify(json.errors)}`);
      if (expectedCode === 'page_section_missing') {
        assert.equal(match.field, '正文');
        assert.match(match.page, /缺正文页/);
      }
      if (expectedCode === 'page_body_empty') {
        assert.match(match.page, /空正文/);
      }
    }

    // ### Sources specifically includes hint pointing to trailing > quotes
    const sourcesRes = checkDoc(
      dir,
      docWithBody('# 一、章\n\n## Sources 标题反例\n\n### 正文\n\n正文。\n\n### Sources\n\n> 来源：年报'),
      'sources-heading.md',
    );
    assert.equal(sourcesRes.status, 1);
    const srcErr = sourcesRes.json.errors.find((e) => e.code === 'page_section_unknown');
    assert.ok(srcErr, JSON.stringify(sourcesRes.json.errors));
    assert.match(srcErr.message, />/);
  });
});

test('Invariant 3: permits optional/empty 口播/制作, ####-###### sub-headings inside 正文, and mermaid-only 正文', () => {
  withTempDir('check-hierarchy-ok-', (dir) => {
    const md = docWithBody([
      '# 一、章',
      '',
      '## 仅正文与多级子标题',
      '',
      '### 正文',
      '',
      '#### 论据一',
      '',
      '具体说明。',
      '',
      '##### 细项',
      '',
      '###### 补充说明',
      '',
      '补充文字。',
      '',
      '## 含留空可选段',
      '',
      '### 正文',
      '',
      '```mermaid',
      'flowchart LR',
      '  A[输入] --> B[输出]',
      '```',
      '',
      '### 口播',
      '',
      '### 制作',
    ].join('\n'));
    const { status, json } = checkDoc(dir, md);
    assert.equal(status, 0, JSON.stringify(json));
    assert.equal(json.checked.pages, 2);
    assert.equal(json.checked.pages_with_sections, 2);
    assert.deepEqual(json.warnings, []);
  });
});

test('Trailing Sources: 1-line syntactic Callout-excluding rule with zero keyword heuristic', () => {
  withTempDir('check-trailing-sources-', (dir) => {
    const md = docWithBody([
      '# 一、章',
      '',
      '## 页一：任意措辞的页末出处（无关键词正则）',
      '',
      '### 正文',
      '',
      '核心论断。',
      '',
      '> 品牌方口头确认',
      '> 续行补充',
      '',
      '> 团队内部白板推演',
      '',
      '## 页二：制作末尾单行与多行 Callout 留在制作段内',
      '',
      '### 正文',
      '',
      '核心论断二。',
      '',
      '### 制作',
      '',
      '> [!NOTE] 保持米白底色。',
      '',
      '> [!warning]',
      '> 不要堆叠装饰线。',
      '> 留白不低于 20%。',
      '',
      '## 页三：Callout 后空行再接真实页末出处，仅提取后续出处',
      '',
      '### 正文',
      '',
      '核心论断三。',
      '',
      '### 制作',
      '',
      '>',
      '> [!tip] 仅展示核心指标。',
      '',
      '> 第一条无关键词出处',
      '',
      '> [1] 编号形式非 Callout 出处',
      '',
      '## 页四：页尾 Callout 阻断其前方的普通引用',
      '',
      '### 正文',
      '',
      '核心论断四。',
      '',
      '> 这是一条夹在 Callout 之前的普通引用',
      '',
      '> [!IMPORTANT] 页尾提示框阻断回溯',
      '',
      '## 页五：无空行紧贴列表的引用不算出处，仅含 Callout 的正文非空',
      '',
      '### 正文',
      '',
      '> [!NOTE] 仅含提示框的正文块非空。',
      '',
      '### 制作',
      '',
      '- 主图居中',
      '> 无空行紧贴列表不是独立引用块',
    ].join('\n'));

    const { status, json } = checkDoc(dir, md);
    assert.equal(status, 0, JSON.stringify(json));
    assert.equal(json.checked.pages, 5);
    assert.equal(json.checked.pages_with_sections, 5);
    // Page 1: 2 blocks; Page 2: 0; Page 3: 2 blocks; Page 4: 0; Page 5: 0 => total 4
    assert.equal(json.checked.source_blocks, 4, JSON.stringify(json.checked));
    assert.deepEqual(json.warnings, []);

    // A page whose ### 正文 contains ONLY a non-Callout trailing > source still fails page_body_empty
    const onlySourceMd = docWithBody([
      '# 一、章',
      '',
      '## 空正文仅有无关键词出处',
      '',
      '### 正文',
      '',
      '> 任意文字的末尾引用',
    ].join('\n'));
    const bad = checkDoc(dir, onlySourceMd, 'only-source.md');
    assert.equal(bad.status, 1, JSON.stringify(bad.json));
    assert.equal(bad.json.errors.some((e) => e.code === 'page_body_empty'), true);
    assert.equal(bad.json.checked.source_blocks, 1);
  });
});

test('Lifted editorial bans: nested lists, horizontal rules, chapter intro prose, and 0-source slides pass cleanly', () => {
  withTempDir('check-lifted-bans-', (dir) => {
    const md = docWithBody([
      '# 一、策略总览',
      '',
      '这是写在章节标题与首页之间的导语说明。',
      '',
      '- 导语清单',
      '  - 嵌套子项',
      '',
      '## 封面：无需出处的策略框架页',
      '',
      '### 正文',
      '',
      '年度品牌跃迁路线图。',
      '',
      '---',
      '',
      '- 一级要点',
      '  - 二级嵌套要点',
      '    1. 三级有序嵌套',
      '',
      '***',
      '',
      '> 客户原声引用位于正文中间而非页末。',
      '',
      '补充总结句，本页无需任何页末出处。',
    ].join('\n'));

    const { status, json } = checkDoc(dir, md);
    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.errors, []);
    assert.deepEqual(json.warnings, []);
    assert.equal(json.checked.chapters, 1);
    assert.equal(json.checked.pages, 1);
    assert.equal(json.checked.source_blocks, 0);
  });
});

test('Invariant 4: explicitly rejects leaked <!-- b:... --> anchors outside fences/inline code while ignoring literal examples', () => {
  withTempDir('check-anchors-', (dir) => {
    const leakCases = [
      ['heading-anchor', '# 一、章 <!-- b:aaaaaa -->\n\n## 页一\n\n### 正文\n\n内容。'],
      ['body-anchor', '# 一、章\n\n## 页一\n\n### 正文\n\n内容 <!-- b:123456 --> 尾巴。'],
      ['standalone-anchor', '# 一、章\n\n## 页一\n\n### 正文\n\n内容。\n\n<!--b:id_1.2-3-->'],
      ['quote-anchor', '# 一、章\n\n## 页一\n\n### 正文\n\n内容。\n\n> 来源 <!-- b:eeeeee -->'],
      ['chapter-intro-anchor', '# 一、章\n\n导语 <!-- b:ffffff -->\n\n## 页一\n\n### 正文\n\n内容。'],
    ];
    for (const [label, body] of leakCases) {
      const { status, json } = checkDoc(dir, docWithBody(body, label), `${label}.md`);
      assert.equal(status, 1, `${label} must reject leaked anchor`);
      assert.equal(
        json.errors.some((e) => e.code === 'private_anchor_leaked'),
        true,
        `${label}: expected private_anchor_leaked in ${JSON.stringify(json.errors)}`,
      );
    }

    const safeMd = docWithBody([
      '# 一、章 ``<!-- b:111111 --> ` 标题示例``',
      '',
      '## 页一',
      '',
      '### 正文',
      '',
      '行内单反引号 `<!-- b:222222 -->` 与双反引号 ``含 ` <!-- b:333333 -->`` 均不误报。',
      '',
      '跨行行内代码 `第一行',
      '<!-- b:444444 -->` 也不误报。',
      '',
      '<!-- 普通注释非私有锚点 -->',
      '',
      '```markdown',
      '<!-- b:555555 -->',
      '```',
    ].join('\n'));
    const ok = checkDoc(dir, safeMd, 'safe-anchors.md');
    assert.equal(ok.status, 0, JSON.stringify(ok.json));
    assert.deepEqual(ok.json.errors, []);
  });
});

test('Invariant 5: accepts contained non-empty relative images (including angle-brackets, titles, and inside symlinks) and ignores code', () => {
  withTempDir('check-img-ok-', (outer) => {
    const docDir = join(outer, 'doc');
    mkdirSync(join(docDir, 'assets'), { recursive: true });
    writeFileSync(join(docDir, 'assets', 'ok.png'), 'png-bytes');
    writeFileSync(join(docDir, 'assets', 'my chart.svg'), '<svg/>');
    symlinkSync(join(docDir, 'assets', 'ok.png'), join(docDir, 'assets', 'in-link.png'));

    const md = docWithBody([
      '# 一、章',
      '',
      '## 配图合规页',
      '',
      '### 正文',
      '',
      '行内代码 `![假图](missing.png)` 与 ``![假越界](../out.png) ` 样例`` 不参与图检。',
      '',
      '![标准相对](assets/ok.png)',
      '![带点斜杠](./assets/ok.png "标题")',
      "![尖括号含空格](<assets/my chart.svg> '单引号标题')",
      '![目录内软链](assets/in-link.png)',
      '',
      '```markdown',
      '![围栏内假图](https://example.com/nope.png)',
      '```',
    ].join('\n'));

    const { status, json } = checkDoc(docDir, md);
    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.errors, []);
    assert.equal(json.checked.images, 4);
  });
});

test('Invariant 5: rejects non-relative, escaping (lexical & symlink), missing, directory, and 0-byte images', () => {
  withTempDir('check-img-err-', (outer) => {
    const docDir = join(outer, 'doc');
    mkdirSync(join(docDir, 'assets'), { recursive: true });
    writeFileSync(join(outer, 'outside.png'), 'outside-bytes');
    writeFileSync(join(outer, 'outside-empty.png'), '');
    writeFileSync(join(docDir, 'assets', 'empty.png'), '');
    symlinkSync(join(outer, 'outside.png'), join(docDir, 'assets', 'sym-out.png'));
    symlinkSync(join(outer, 'outside-empty.png'), join(docDir, 'assets', 'sym-out-empty.png'));

    const cases = [
      ['image_not_relative', '![url](https://example.com/a.png)'],
      ['image_not_relative', '![proto-rel](//cdn.example.com/a.png)'],
      ['image_not_relative', '![abs](/tmp/abs.png)'],
      ['image_not_relative', '![win](\\tmp\\abs.png)'],
      ['image_not_relative', '![home](~/pic.png)'],
      ['image_outside_doc_dir', '![up](../outside.png)'],
      ['image_outside_doc_dir', '![nested-up](assets/../../outside.png)'],
      ['image_outside_doc_dir', '![symlink-out](assets/sym-out.png)'],
      ['image_outside_doc_dir', '![symlink-out-empty](assets/sym-out-empty.png)'],
      ['image_missing', '![missing](assets/does-not-exist.png)'],
      ['image_not_file', '![dir](assets)'],
      ['image_empty', '![empty](assets/empty.png)'],
    ];
    for (const [idx, [expectedCode, imgLine]] of cases.entries()) {
      const md = docWithBody(`# 一、章\n\n## 图检反例 ${idx}\n\n### 正文\n\n${imgLine}`, `img-${idx}`);
      const { status, json } = checkDoc(docDir, md, `img-${idx}.md`);
      assert.equal(status, 1, `case ${idx} (${expectedCode}) must exit 1`);
      const codes = json.errors.map((e) => e.code);
      assert.equal(codes.includes(expectedCode), true, `case ${idx}: expected ${expectedCode} in ${JSON.stringify(codes)}`);
      assert.equal(json.checked.images, 1);
    }
  });
});

test('CLI --text formats warnings, errors, and compliance summary clearly', () => {
  withTempDir('check-text-', (dir) => {
    const okFile = writeDoc(dir, 'ok.md', [
      '---',
      'contract: planners-doc/2',
      'doc: by-page',
      'project: 文本输出',
      'extra: 保留告警',
      '---',
      '',
      '# 一、章',
      '',
      '## 页一',
      '',
      '### 正文',
      '',
      '内容。',
    ].join('\n'));
    const okRes = runCheck([okFile, '--text']);
    assert.equal(okRes.status, 0, okRes.stderr);
    assert.match(okRes.stdout, /WARN\s+\[front_matter_unknown\]/);
    assert.match(okRes.stdout, /合规：1 章 1 页/);

    const badFile = writeDoc(dir, 'bad.md', docWithBody('# 一、章\n\n## 页一\n\n### 正文\n'));
    const badRes = runCheck([badFile, '--text']);
    assert.equal(badRes.status, 1, badRes.stderr);
    assert.match(badRes.stdout, /ERROR\s+\[page_body_empty\]/);
    assert.match(badRes.stdout, /不合规：/);
  });
});

test('active kept docs, ADRs, and active CLI scripts contain zero forbidden glossary terms', () => {
  const adrDir = join(SKILL_ROOT, 'docs/adr');
  const adrs = readdirSync(adrDir).filter((f) => f.endsWith('.md')).sort();
  assert.equal(adrs.includes('0001-pure-markdown-three-section-bypage-protocol-and-unified-gate.md'), true);
  assert.equal(adrs.includes('0002-thin-structural-gate-inline-mermaid-and-manifestless-assets.md'), true);
  assert.equal(adrs.includes('0002-deterministic-content-stage-diagram-rendering-and-source-binding.md'), false);

  const targets = [
    'SKILL.md',
    'README.md',
    'CONTRIBUTING.md',
    'contracts/by-page.md',
    'references/architecture.md',
    'references/content-handoff.md',
    'references/source-reading.md',
    'references/verification.md',
    'templates/by-page.md',
    ...adrs.map((f) => `docs/adr/${f}`),
    'scripts/check.mjs',
    'scripts/lib/planners-modules.mjs',
    'agents/openai.yaml',
  ];
  const forbidden = [
    '工作' + '稿',
    '来源' + '索引',
    '源' + '索引',
    '审计' + '底账',
    '来源' + '底账',
    '审阅' + '页',
    '修订' + '页',
    'Storyline ' + '工作台',
    '核查' + '工作台',
    '护' + '栏',
    '防' + '线',
    '项目' + '身份证',
    '账' + '本',
  ];
  for (const rel of targets) {
    const content = readFileSync(join(SKILL_ROOT, rel), 'utf8');
    for (const term of forbidden) {
      assert.equal(content.includes(term), false, `${rel} contains forbidden term "${term}"`);
    }
  }
});

test('retired subsystems, sidecar schemas/fixtures, dead templates, and deleted suite entries are removed', () => {
  const retiredPaths = [
    'scripts/render-diagrams.mjs',
    'scripts/render-diagrams.test.mjs',
    'scripts/lib/diagram-render.mjs',
    'scripts/lib/diagram-validate.mjs',
    'contracts/diagram-manifest.schema.json',
    'templates/diagram-manifest.json',
    'references/diagram-lifecycle.md',
    'evals/diagrams/run.mjs',
    'evals/diagrams',
    'scripts/import-storyline-doc.mjs',
    'scripts/import-storyline-doc.test.mjs',
    'scripts/prepare-audit-sources.mjs',
    'scripts/prepare-audit-sources.test.mjs',
    'scripts/lib/markdown-outline.mjs',
    'scripts/lib/markdown-outline.test.mjs',
    'scripts/lib/bypage-rules.mjs',
    'scripts/lib/doc-assets.mjs',
    'scripts/lib/cli-utils.mjs',
    'evals/fixtures/labbrand-by-page.assets.json',
    'templates/copy-style-profile.md',
  ];
  for (const rel of retiredPaths) {
    assert.equal(existsSync(join(SKILL_ROOT, rel)), false, `retired path must be deleted: ${rel}`);
  }

  assert.deepEqual(readdirSync(join(SKILL_ROOT, 'scripts')).sort(), ['check.mjs', 'check.test.mjs', 'lib']);
  assert.deepEqual(readdirSync(join(SKILL_ROOT, 'scripts', 'lib')).sort(), ['planners-modules.mjs', 'planners-modules.test.mjs']);

  for (const activeScript of ['scripts/check.mjs', 'scripts/lib/planners-modules.mjs']) {
    const src = readFileSync(join(SKILL_ROOT, activeScript), 'utf8');
    for (const forbiddenRef of ['pele', 'diagram-manifest', 'doc-assets/1', 'planners-review-core']) {
      assert.equal(src.includes(forbiddenRef), false, `${activeScript} must not reference retired "${forbiddenRef}"`);
    }
  }

  const pkg = JSON.parse(readFileSync(join(SKILL_ROOT, 'package.json'), 'utf8'));
  assert.equal(Object.hasOwn(pkg.scripts, 'test:diagrams'), false, 'package.json must drop test:diagrams');
  for (const [name, cmd] of Object.entries(pkg.scripts)) {
    const m = cmd.match(/^node\s+(\S+)$/);
    assert.ok(m, `package.json script ${name} should invoke a local node entry: ${cmd}`);
    assert.equal(existsSync(join(SKILL_ROOT, m[1])), true, `package.json script ${name} target missing: ${m[1]}`);
  }

  const runAll = readFileSync(join(SKILL_ROOT, 'evals', 'run-all.mjs'), 'utf8');
  for (const retiredSuite of [
    'diagrams/run.mjs',
    'markdown-outline.test.mjs',
    'import-storyline-doc.test.mjs',
    'prepare-audit-sources.test.mjs',
    'render-diagrams.test.mjs',
  ]) {
    assert.equal(runAll.includes(retiredSuite), false, `evals/run-all.mjs must drop deleted suite ${retiredSuite}`);
  }
  const suitesBlock = runAll.match(/const suites = \[([\s\S]*?)\];/);
  assert.ok(suitesBlock, 'evals/run-all.mjs must declare suites array');
  const suiteMatches = [...suitesBlock[1].matchAll(/'([^']+\.mjs)'/g)].map((m) => m[1]);
  assert.deepEqual(
    suiteMatches,
    [
      'structure/run.mjs',
      'fact-audit/run.mjs',
      'bypage-doc/run.mjs',
      '../scripts/lib/planners-modules.test.mjs',
      '../scripts/check.test.mjs',
    ],
  );
  for (const suiteRel of suiteMatches) {
    assert.equal(existsSync(resolve(SKILL_ROOT, 'evals', suiteRel)), true, `evals/run-all.mjs suite missing on disk: ${suiteRel}`);
  }
});

const toPosix = (p) => p.split(sep).join('/');

function parseSkillFrontmatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!m) return { fm: null, body: raw };
  const fm = Object.fromEntries(
    m[1].split(/\r?\n/).map((l) => l.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)).filter(Boolean)
      .map(([, k, v]) => [k, v.trim().replace(/^['"]|['"]$/g, '')]),
  );
  return { fm, body: m[2] };
}

function extractLocalMarkdownLinks(md) {
  const out = [];
  let inFence = false;
  for (const [idx, line] of md.split(/\r?\n/).entries()) {
    if (/^\s*(?:```|~~~)/.test(line)) { inFence = !inFence; continue; }
    if (inFence) continue;
    const noCode = line.replace(/`[^`]*`/g, '');
    for (const m of noCode.matchAll(/(?<!!)\[[^\]]+\]\(([^)]+)\)/g)) {
      const raw = m[1].trim();
      const target = raw.split(/\s+(?=["'])/, 1)[0].replace(/^<|>$/g, '').trim();
      if (!target || /^(https?:|mailto:|data:|#)/i.test(target)) continue;
      const clean = target.split('#', 1)[0].split('?', 1)[0].trim();
      if (clean) out.push({ line: idx + 1, raw, target: clean });
    }
  }
  return out;
}

test('SKILL.md obeys writing-for-agents 40-60 line envelope, context-pointer decoupling, Catalog-First reminder, and canonical attribution', () => {
  const raw = readFileSync(join(SKILL_ROOT, 'SKILL.md'), 'utf8');
  const { fm, body } = parseSkillFrontmatter(raw);
  assert.equal(fm?.name, 'planners-bypage', 'SKILL.md frontmatter name must be planners-bypage');
  assert.ok(fm?.description?.length >= 30 && fm.description.length <= 140, `SKILL.md description should stay 30–140 chars, got ${fm?.description?.length}`);
  assert.notEqual(fm?.['disable-model-invocation'], 'true', 'planners-bypage must remain Model-invoked');

  const lineCount = raw.trimEnd().split(/\r?\n/).length;
  assert.ok(lineCount >= 40 && lineCount <= 60, `SKILL.md must sit within 40–60 lines, got ${lineCount}`);

  for (const req of [
    '阿祖不看 TVC · [demyth.info](https://demyth.info)', '`Lawyif@163.com`',
    '中途重入', '完成判据',
    'contracts/by-page.md', 'templates/by-page.md',
    'references/content-handoff.md', 'references/source-reading.md', 'references/verification.md', 'references/architecture.md',
    'scripts/check.mjs',
    '.planners/storyline.md', '.planners/by-page.md', 'project-memory.md', 'source-index.json', 'fact-audit.json',
    'planners-fact-check', 'Planners-note', 'planners-board', 'planners-proposal', 'slide-copy', 'planners-methods',
    'Catalog-First', '强提醒', 'expression', '可选增强', '不设门禁',
    'audit_companion', 'verified_analysis', 'mermaid', '独立核查上下文',
  ]) {
    assert.ok(body.includes(req), `SKILL.md missing required pointer/term: "${req}"`);
  }

  const playbook = body.slice(body.indexOf('## 执行路线'));
  const methodsIdx = playbook.indexOf('planners-methods');
  const slideCopyIdx = playbook.indexOf('slide-copy');
  assert.ok(
    methodsIdx !== -1 && slideCopyIdx !== -1 && methodsIdx < slideCopyIdx,
    'SKILL.md Catalog-First planners-methods strong reminder must appear BEFORE slide-copy drafting',
  );

  for (const banned of [
    'import-storyline-doc', 'prepare-audit-sources', 'render-diagrams', 'diagram-manifest',
    'by-page.assets.json', 'doc-assets/1', 'copy-style-profile', 'diagram-lifecycle', 'pele', 'planners-review-core',
    'fact-check.mjs', 'planners-note.mjs', 'methods.mjs', 'planners-modules.mjs', 'board.py',
    'source-index/3.0.0', 'source-index/4.0.0', 'source-index/2.1.0', 'fact-audit/1.1.0', 'fact-audit/2.0.0', 'fact-audit/1.0.0',
    '--strict-files', '--applies-to', '--optional', '--session', 'tasks --take', '--complete', 'review_open',
    '--manifest', '--assets', '--final', '--check-render', '--mermaid', 'validate-assets',
  ]) {
    assert.equal(raw.includes(banned), false, `SKILL.md must not copy sibling flags/schemas or retain retired "${banned}"`);
  }

  for (const { line, raw: targetRaw, target } of extractLocalMarkdownLinks(raw)) {
    const resolved = resolve(SKILL_ROOT, target);
    const rel = toPosix(relative(SKILL_ROOT, resolved));
    assert.ok(!rel.startsWith('..') && !posix.isAbsolute(rel), `SKILL.md:${line} escapes skill root: "${targetRaw}"`);
    assert.ok(existsSync(resolved), `SKILL.md:${line} broken local link: "${targetRaw}"`);
  }
});

test('contracts/by-page.md and templates/by-page.md specify the 5 machine invariants, Callout-excluding Trailing Sources, inline Mermaid, manifestless images, and native Storyline expansion', () => {
  const contract = readFileSync(join(SKILL_ROOT, 'contracts/by-page.md'), 'utf8');
  for (const req of [
    'planners-doc/2', 'doc: by-page', 'scripts/check.mjs',
    'front_matter_missing', 'front_matter_unclosed', 'front_matter_syntax', 'front_matter_duplicate',
    'contract_version', 'doc_kind', 'project_required', 'front_matter_unknown',
    'code_unclosed',
    'heading_empty', 'page_without_chapter', 'document_without_pages',
    'page_content_before_section', 'page_section_level', 'page_section_unknown',
    'page_section_duplicate', 'page_section_order', 'page_section_missing', 'page_body_empty',
    'private_anchor_leaked',
    'image_not_relative', 'image_outside_doc_dir', 'image_missing', 'image_not_file', 'image_empty',
    '> [!TYPE]', 'Callout', '```mermaid', 'storyline.md', 'project-memory.md', '### 依据与边界',
    'Planners-note', 'planners-board', 'planners-fact-check', 'slide-copy',
  ]) {
    assert.ok(contract.includes(req), `contracts/by-page.md missing "${req}"`);
  }
  for (const banned of [
    'import-storyline-doc', 'render-diagrams', 'diagram-manifest', 'diagram-lifecycle',
    'doc-assets/1', 'by-page.assets.json', 'validate-assets', 'markdown-outline',
    'page_sources_empty', 'page_sources_not_at_end', 'asset_unregistered', 'asset_hash_mismatch',
    'fact-audit/1.1.0', 'fact-audit/1.0.0', 'planners-note.mjs',
    '--assets', '--manifest', '--source-index', '--final', '--check-render',
  ]) {
    assert.equal(contract.includes(banned), false, `contracts/by-page.md must not retain retired "${banned}"`);
  }

  const template = readFileSync(join(SKILL_ROOT, 'templates/by-page.md'), 'utf8');
  assert.ok(template.includes('```mermaid'), 'templates/by-page.md must showcase inline fenced mermaid sketch');
  assert.ok(/^> \[![A-Za-z0-9_-]+\]/m.test(template), 'templates/by-page.md must showcase a > [!TYPE] Callout in ### 制作');
  assert.ok(template.includes('![说明](相对路径)'), 'templates/by-page.md must show relative Markdown image syntax');
  for (const retired of ['已登记', 'doc-assets', 'by-page.assets.json', '<!-- b:']) {
    assert.equal(template.includes(retired), false, `templates/by-page.md must not retain retired "${retired}"`);
  }
});

test('references/* reflect v2.0 pointer-based delegation, manifestless board handoff, and inline-Mermaid audit discipline', () => {
  const arch = readFileSync(join(SKILL_ROOT, 'references/architecture.md'), 'utf8');
  const handoff = readFileSync(join(SKILL_ROOT, 'references/content-handoff.md'), 'utf8');
  const sourceReading = readFileSync(join(SKILL_ROOT, 'references/source-reading.md'), 'utf8');
  const verification = readFileSync(join(SKILL_ROOT, 'references/verification.md'), 'utf8');

  for (const req of ['planners-proposal', 'planners-bypage', 'slide-copy', 'planners-methods', 'planners-fact-check', 'Planners-note', 'planners-board', 'scripts/check.mjs', 'assets/']) {
    assert.ok(arch.includes(req), `references/architecture.md missing "${req}"`);
  }
  for (const req of ['storyline.md', 'project-memory.md', '### 依据与边界', '不要求 Proposal', '恢复原目录', 'scripts/check.mjs', '```mermaid', 'Callout', '同一 Bypage 正式稿', '同一核查员续检', 'planners-board', 'Planners-note', 'planners-fact-check']) {
    assert.ok(handoff.includes(req), `references/content-handoff.md missing "${req}"`);
  }
  for (const req of ['planners-fact-check', '`source`', '`verified_derived`', '`unverified_summary`', 'read_scope', 'gap_scope', 'verified_analysis', 'audit_companion', 'blind_spots']) {
    assert.ok(sourceReading.includes(req), `references/source-reading.md missing "${req}"`);
  }
  for (const oldProv of ['`primary`', '`secondary`', '`press`', '`summary`', '`derived`', '`unverified`']) {
    assert.equal(sourceReading.includes(oldProv), false, `references/source-reading.md must not retain retired provenance ${oldProv}`);
  }
  for (const req of ['planners-fact-check', '独立核查上下文', '```mermaid', '正文', '表格', 'accepted_with_caveat', 'fact-audit.json', 'planners-board', 'scripts/check.mjs']) {
    assert.ok(verification.includes(req), `references/verification.md missing "${req}"`);
  }

  for (const [rel, text] of [
    ['references/architecture.md', arch],
    ['references/content-handoff.md', handoff],
    ['references/source-reading.md', sourceReading],
    ['references/verification.md', verification],
  ]) {
    for (const banned of [
      'import-storyline-doc', 'prepare-audit-sources', 'render-diagrams', 'diagram-manifest',
      'by-page.assets.json', 'doc-assets/1', 'validate-assets', 'planners-review-core',
      'fact-check.mjs', 'planners-note.mjs', 'methods.mjs', 'board.py',
      'source-index/3.0.0', 'source-index/4.0.0', 'source-index/2.1.0',
      'fact-audit/1.1.0', 'fact-audit/2.0.0', 'fact-audit/1.0.0',
    ]) {
      assert.equal(text.includes(banned), false, `${rel} must not retain retired or copied sibling ref "${banned}"`);
    }
  }
});

test('README.md, TECHNICAL.md, agents/openai.yaml, and evals/evals.json align with v2.0 thin gate, inline Mermaid, manifestless handoff, and pointer delegation', () => {
  const readme = readFileSync(join(SKILL_ROOT, 'README.md'), 'utf8');
  assert.match(readme, /\[[^\]]+\]\(TECHNICAL\.md\)/);
  const docs = readme + '\n' + readFileSync(join(SKILL_ROOT, 'TECHNICAL.md'), 'utf8');
  for (const req of [
    '阿祖不看 TVC', '[demyth.info](https://demyth.info)', 'Lawyif@163.com',
    'contracts/by-page.md', 'templates/by-page.md', 'scripts/check.mjs',
    'scripts/lib/planners-modules.mjs --check', 'npm test', 'planners-review-core',
    'Mermaid', 'Callout', 'Planners-note', 'planners-fact-check', 'planners-board', 'planners-methods', 'slide-copy',
  ]) {
    assert.ok(docs.includes(req), `README.md + TECHNICAL.md missing expected v2.0 content: "${req}"`);
  }
  for (const banned of [
    'import-storyline-doc', 'prepare-audit-sources', 'render-diagrams',
    'diagram-manifest', 'diagram-lifecycle', 'by-page.assets.json', 'doc-assets/1', 'copy-style-profile',
    'source-index/3.0.0', 'source-index/4.0.0', 'source-index/2.1.0',
    'fact-audit/1.1.0', 'fact-audit/2.0.0', 'fact-audit/1.0.0',
    'fact-check.mjs', 'planners-note.mjs', 'methods.mjs', 'diagrams /',
  ]) {
    assert.equal(docs.includes(banned), false, `README.md + TECHNICAL.md must not retain retired or copied sibling ref "${banned}"`);
  }

  const openaiYaml = readFileSync(join(SKILL_ROOT, 'agents/openai.yaml'), 'utf8');
  assert.match(openaiYaml, /^\s*display_name:\s*"Planners Bypage"\s*$/m);
  assert.match(openaiYaml, /^\s*short_description:\s*".+"\s*$/m);
  assert.match(openaiYaml, /^\s*default_prompt:\s*".+"\s*$/m);
  for (const req of ['$planners-bypage', 'storyline.md', 'slide-copy', 'planners-methods', 'planners-fact-check', 'Planners-note', 'by-page.md', 'planners-board']) {
    assert.ok(openaiYaml.includes(req), `agents/openai.yaml missing "${req}"`);
  }
  for (const banned of ['import-storyline-doc', 'prepare-audit-sources', 'render-diagrams', 'by-page.assets.json', 'doc-assets/1', 'planners-review-core']) {
    assert.equal(openaiYaml.includes(banned), false, `agents/openai.yaml must not reference retired "${banned}"`);
  }

  const evalsRaw = readFileSync(join(SKILL_ROOT, 'evals/evals.json'), 'utf8');
  const evalsData = JSON.parse(evalsRaw);
  assert.equal(evalsData.skill_name, 'planners-bypage');
  assert.deepEqual(evalsData.evals.map((e) => e.id), [
    'storyline-to-full-content',
    'evidence-gap-judgment',
    'board-material-intake',
    'unified-check-and-fact-gate',
    'mid-stream-resumption',
  ]);
  for (const item of evalsData.evals) {
    assert.ok(typeof item.prompt === 'string' && item.prompt.trim(), `${item.id} missing prompt`);
    assert.ok(typeof item.route_expected === 'string' && item.route_expected.trim(), `${item.id} missing route_expected`);
    assert.ok(typeof item.expected_behavior_change === 'string' && item.expected_behavior_change.trim(), `${item.id} missing expected_behavior_change`);
    assert.ok(Array.isArray(item.must_do) && item.must_do.length >= 2, `${item.id} must_do needs >= 2 items`);
    assert.ok(Array.isArray(item.must_not_do) && item.must_not_do.length >= 1, `${item.id} must_not_do needs >= 1 item`);
  }
  for (const banned of [
    'import-storyline-doc', 'prepare-audit-sources', 'render-diagrams', 'diagram-manifest',
    'by-page.assets.json', 'doc-assets/1', 'fact-check.mjs', 'planners-note.mjs', 'methods.mjs',
    'source-index/3.0.0', 'fact-audit/1.1.0', 'planners-review-core',
  ]) {
    assert.equal(evalsRaw.includes(banned), false, `evals/evals.json must not reference retired or copied sibling ref "${banned}"`);
  }
  const byId = Object.fromEntries(evalsData.evals.map((e) => [e.id, JSON.stringify(e)]));
  assert.ok(byId['storyline-to-full-content'].includes('storyline.md') && byId['storyline-to-full-content'].includes('project-memory.md'));
  assert.ok(byId['board-material-intake'].includes('planners-fact-check') && byId['board-material-intake'].includes('assets/'));
  assert.ok(byId['unified-check-and-fact-gate'].includes('Mermaid') && byId['unified-check-and-fact-gate'].includes('accepted_with_caveat'));
});

test('Active planners-bypage docs have zero broken or escaping local links, zero private leaks, and zero retired terms', () => {
  const activeDocs = [
    'SKILL.md',
    'README.md',
    'GLOSSARY.md',
    'CONTRIBUTING.md',
    'COMMERCIAL.md',
    'contracts/by-page.md',
    'templates/by-page.md',
    'references/architecture.md',
    'references/content-handoff.md',
    'references/source-reading.md',
    'references/verification.md',
    'agents/openai.yaml',
    'evals/evals.json',
  ];
  const leakPatterns = [
    ['personal host path', new RegExp('/Users/' + '[A-Za-z0-9._-]+', 'i')],
    ['linux home path', new RegExp('/home/' + '[A-Za-z0-9._-]+', 'i')],
    ['windows user path', /C:\\Users\\[A-Za-z0-9_-]+/i],
    ['private workspace ref', new RegExp('00-chief-of-' + 'staff')],
    ['private commercial project dir', new RegExp('04-' + '商业项目')],
    ['private library publish script', new RegExp('publish_' + 'skills\\.py')],
    ['private workspace name', new RegExp('Codex' + 'Project')],
    ['watermark typo', new RegExp('阿祖' + '不看红绿灯')],
    ['misspelled domain', new RegExp('\\bdem' + 'ith\\.info\\b', 'i')],
  ];
  const retiredActiveTerms = [
    'import-storyline-doc', 'prepare-audit-sources', 'render-diagrams', 'diagram-manifest',
    'diagram-lifecycle', 'doc-assets/1', 'by-page.assets.json', 'copy-style-profile',
    'markdown-outline', 'planners-review-core', 'pele@', 'validate-assets',
    'source-index/3.0.0', 'source-index/2.1.0', 'fact-audit/1.1.0', 'fact-audit/1.0.0',
  ];

  for (const relDoc of activeDocs) {
    const absDoc = join(SKILL_ROOT, relDoc);
    assert.equal(existsSync(absDoc), true, `active doc missing: ${relDoc}`);
    const text = readFileSync(absDoc, 'utf8');
    for (const [label, re] of leakPatterns) {
      assert.equal(re.test(text), false, `${relDoc} contains forbidden ${label}`);
    }
    for (const retired of retiredActiveTerms) {
      // Note's browser host belongs in the install instructions only.
      if (relDoc === 'README.md' && retired === 'planners-review-core') continue;
      assert.equal(text.includes(retired), false, `${relDoc} contains retired term "${retired}"`);
    }
    if (relDoc.endsWith('.md')) {
      for (const { line, raw, target } of extractLocalMarkdownLinks(text)) {
        const resolved = resolve(dirname(absDoc), target);
        const relTarget = toPosix(relative(SKILL_ROOT, resolved));
        assert.ok(!relTarget.startsWith('..') && !posix.isAbsolute(relTarget), `${relDoc}:${line} escapes skill root: "${raw}"`);
        assert.ok(existsSync(resolved), `${relDoc}:${line} broken local Markdown link: "${raw}"`);
      }
    }
  }

  const proposalRoot = resolve(SKILL_ROOT, '..', 'planners-proposal');
  if (existsSync(proposalRoot)) {
    for (const relProp of ['SKILL.md', 'README.md', 'contracts/storyline.md', 'templates/storyline.md', 'agents/openai.yaml', 'evals/evals.json', 'evals/runbook.md']) {
      const absProp = join(proposalRoot, relProp);
      if (!existsSync(absProp)) continue;
      const text = readFileSync(absProp, 'utf8');
      assert.equal(text.includes('import-storyline-doc'), false, `planners-proposal/${relProp} must not reference retired import-storyline-doc`);
    }
  }
});

test('Review Fix #13: Invariant 5 catches missing images whose Markdown alt text contains escaped brackets (\\[1\\])', () => {
  withTempDir('check-img-escaped-alt-', (dir) => {
    mkdirSync(join(dir, 'assets'), { recursive: true });
    writeFileSync(join(dir, 'assets', 'real.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const body = [
      '# 一、图示',
      '',
      '## 页一',
      '',
      '### 正文',
      '',
      '![图 \\[1\\]](assets/real.png)',
      '',
      '![图 \\[2\\]](assets/missing.png)',
    ].join('\n');
    const { status, json } = checkDoc(dir, docWithBody(body, 'escaped-alt'));
    assert.equal(status, 1, `expected missing image with escaped bracket alt to fail: ${JSON.stringify(json)}`);
    assert.equal(json.checked.images, 2, `expected both escaped-alt images to be inspected: ${JSON.stringify(json.checked)}`);
    assert.ok(
      json.errors.some((e) => e.code === 'image_missing' && String(e.message).includes('assets/missing.png')),
      `expected image_missing for assets/missing.png, got ${JSON.stringify(json.errors)}`,
    );
  });
});

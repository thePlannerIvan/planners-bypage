import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = resolve(fileURLToPath(import.meta.url), '..');
const CHECK = join(HERE, 'check.mjs');

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function runCheck(args, env = process.env) {
  return spawnSync(process.execPath, [CHECK, ...args], { encoding: 'utf8', env });
}

test('check.mjs --help is informative and exits 0', () => {
  const res = runCheck(['--help']);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /--assets/);
  assert.match(res.stdout, /--manifest/);
  assert.match(res.stdout, /--source-index/);
  assert.match(res.stdout, /--final/);
  assert.match(res.stdout, /--check-render/);
  assert.match(res.stdout, /--text/);
  assert.match(res.stdout, /纯净文档/);
  assert.equal(res.stdout.includes('工作' + '稿'), false, '--help must not use retired working-draft term');
});

test('planners-bypage active docs, ADRs, and CLI scripts contain zero forbidden glossary terms', () => {
  const skillRoot = resolve(HERE, '..');
  const targets = [
    'SKILL.md',
    'README.md',
    'CONTRIBUTING.md',
    'contracts/by-page.md',
    'contracts/diagram-manifest.schema.json',
    'references/architecture.md',
    'references/content-handoff.md',
    'references/diagram-lifecycle.md',
    'references/source-reading.md',
    'references/verification.md',
    'templates/by-page.md',
    'docs/adr/0001-pure-markdown-three-section-bypage-protocol-and-unified-gate.md',
    'docs/adr/0002-deterministic-content-stage-diagram-rendering-and-source-binding.md',
    'scripts/check.mjs',
    'scripts/import-storyline-doc.mjs',
    'scripts/prepare-audit-sources.mjs',
    'scripts/render-diagrams.mjs',
    'scripts/lib/bypage-rules.mjs',
    'scripts/lib/cli-utils.mjs',
    'scripts/lib/diagram-render.mjs',
    'scripts/lib/diagram-validate.mjs',
    'scripts/lib/doc-assets.mjs',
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
    const abs = join(skillRoot, rel);
    const content = readFileSync(abs, 'utf8');
    for (const term of forbidden) {
      assert.equal(content.includes(term), false, `${rel} contains forbidden term "${term}"`);
    }
  }
});

test('check.mjs has zero spawnSync and zero planners-note dependency', () => {
  const source = readFileSync(CHECK, 'utf8');
  assert.equal(source.includes('spawnSync'), false);
  assert.equal(source.includes('planners-doc-workbench'), false);
  assert.equal(source.includes('planners-note'), false);
});

test('check.mjs enforces heading.level === 3 on 正文/口播/制作', () => {
  const dir = mkdtempSync(join(tmpdir(), 'check-level-'));
  try {
    const file = join(dir, 'by-page.md');
    writeFileSync(file, [
      '---',
      'contract: planners-doc/2',
      'doc: by-page',
      'project: 层级反例',
      '---',
      '',
      '# 一、章',
      '',
      '## 页一',
      '',
      '#### 正文',
      '',
      '误用四级标题写正文。',
      '',
      '##### 口播',
      '',
      '误用五级标题写口播。',
      '',
      '> 调研报告 P10（2026-11）。',
    ].join('\n'));

    const res = runCheck([file]);
    assert.equal(res.status, 1);
    const json = JSON.parse(res.stdout);
    const codes = json.errors.map((e) => e.code);
    assert.equal(codes.includes('page_section_level'), true, `expected page_section_level in ${JSON.stringify(codes)}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check.mjs rejects stray content before first ###', () => {
  const dir = mkdtempSync(join(tmpdir(), 'check-stray-'));
  try {
    const file = join(dir, 'by-page.md');
    writeFileSync(file, [
      '---',
      'contract: planners-doc/2',
      'doc: by-page',
      'project: 游离段落反例',
      '---',
      '',
      '# 一、章',
      '',
      '## 页一',
      '',
      '这段游离文字写在首个 ### 正文 之前。',
      '',
      '### 正文',
      '',
      '正式正文内容。',
      '',
      '> 调研报告 P10（2026-11）。',
    ].join('\n'));

    const res = runCheck([file]);
    assert.equal(res.status, 1);
    const json = JSON.parse(res.stdout);
    const codes = json.errors.map((e) => e.code);
    assert.equal(
      codes.includes('page_content_before_section'),
      true,
      `expected page_content_before_section in ${JSON.stringify(codes)}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check.mjs does NOT let trailing > quote inside ### 制作 pass as sources', () => {
  const dir = mkdtempSync(join(tmpdir(), 'check-prod-quote-'));
  try {
    const cases = [
      [
        '制作说明末尾普通引用',
        [
          '### 正文',
          '',
          '这是正式正文内容。',
          '',
          '### 制作',
          '',
          '- 左文右图排版',
          '',
          '> 制作备注：右侧留白保持在 20% 以上，不要堆叠装饰线。',
        ].join('\n'),
      ],
      [
        '制作说明末尾 callout 引用',
        [
          '### 正文',
          '',
          '这是正式正文内容。',
          '',
          '### 制作',
          '',
          '> [!note] 保持整体米白底色与高对比黑字。',
        ].join('\n'),
      ],
      [
        '制作说明末尾无空行紧接列表的引用',
        [
          '### 正文',
          '',
          '这是正式正文内容。',
          '',
          '### 制作',
          '',
          '- 主图居中',
          '> 调研报告 P10（2026-11）',
        ].join('\n'),
      ],
    ];

    for (const [label, body] of cases) {
      const file = join(dir, 'by-page.md');
      writeFileSync(file, [
        '---',
        'contract: planners-doc/2',
        'doc: by-page',
        `project: ${label}`,
        '---',
        '',
        '# 一、章',
        '',
        '## 页一',
        '',
        body,
      ].join('\n'));

      const res = runCheck([file]);
      assert.equal(res.status, 1, `${label} 必须失败，实际 status=${res.status}`);
      const json = JSON.parse(res.stdout);
      const codes = json.errors.map((e) => e.code);
      assert.equal(
        codes.includes('page_sources_empty'),
        true,
        `${label} 应报 page_sources_empty，实际：${JSON.stringify(json.errors)}`,
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check.mjs rejects trailing callouts and non-source remarks even when optional ### 制作 is omitted', () => {
  const dir = mkdtempSync(join(tmpdir(), 'check-no-prod-callout-'));
  try {
    const rejectCases = [
      [
        '省略制作小节时的 [!NOTE] 提示框（含数据字样）',
        [
          '### 正文',
          '',
          '核心留存达到 65%。',
          '',
          '> [!NOTE]',
          '> 本页数据仅作内部排版示意。',
        ].join('\n'),
      ],
      [
        '仅含正文与口播时的 **提示**：引用块',
        [
          '### 正文',
          '',
          '核心留存达到 65%。',
          '',
          '### 口播',
          '',
          '口头解释留存口径。',
          '',
          '> **提示**：请与调研报告口径对齐。',
        ].join('\n'),
      ],
      [
        '省略制作小节时的多行 **提示** 标题块',
        [
          '### 正文',
          '',
          '核心留存达到 65%。',
          '',
          '> **提示**',
          '> 左侧留白 20% 以上，参考上页数据对比。',
        ].join('\n'),
      ],
      [
        '省略制作小节时的无来源普通备注引用',
        [
          '### 正文',
          '',
          '核心留存达到 65%。',
          '',
          '> 保持整体米白底色与高对比黑字，主视觉居中。',
        ].join('\n'),
      ],
      [
        '省略制作小节时紧贴列表无空行的内联引用',
        [
          '### 正文',
          '',
          '- 核心留存达到 65%',
          '> 调研报告 P10（2026-11）',
        ].join('\n'),
      ],
    ];

    for (const [label, body] of rejectCases) {
      const file = join(dir, 'by-page.md');
      writeFileSync(file, [
        '---',
        'contract: planners-doc/2',
        'doc: by-page',
        `project: ${label}`,
        '---',
        '',
        '# 一、章',
        '',
        '## 页一',
        '',
        body,
      ].join('\n'));

      const res = runCheck([file]);
      assert.equal(res.status, 1, `${label} 必须失败，实际 status=${res.status}`);
      const json = JSON.parse(res.stdout);
      const codes = json.errors.map((e) => e.code);
      assert.equal(
        codes.includes('page_sources_empty'),
        true,
        `${label} 应报 page_sources_empty，实际：${JSON.stringify(json.errors)}`,
      );
      assert.equal(
        json.warnings.some((w) => w.code === 'page_sources_not_at_end'),
        true,
        `${label} 应提示 page_sources_not_at_end，实际：${JSON.stringify(json.warnings)}`,
      );
    }

    // Positive case: omitting ### 制作 with a callout in body followed by a real trailing source passes
    const validFile = join(dir, 'by-page-valid.md');
    writeFileSync(validFile, [
      '---',
      'contract: planners-doc/2',
      'doc: by-page',
      'project: 省略制作含提示框与真出处',
      '---',
      '',
      '# 一、章',
      '',
      '## 页一',
      '',
      '### 正文',
      '',
      '核心留存达到 65%。',
      '',
      '> [!NOTE] 提示框留在正文末尾，其后紧跟真实页末出处。',
      '',
      '> 来源：调研报告 P10（2026-11）。',
    ].join('\n'));
    const okRes = runCheck([validFile]);
    assert.equal(okRes.status, 0, okRes.stdout + okRes.stderr);
    const okJson = JSON.parse(okRes.stdout);
    assert.equal(okJson.checked.source_blocks, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check.mjs validates explicit --assets even on 0-image documents', () => {
  const dir = mkdtempSync(join(tmpdir(), 'check-zero-img-assets-'));
  try {
    const file = join(dir, 'by-page.md');
    const assetsFile = join(dir, 'by-page.assets.json');
    writeFileSync(file, [
      '---',
      'contract: planners-doc/2',
      'doc: by-page',
      'project: 零图传清单反例',
      '---',
      '',
      '# 一、章',
      '',
      '## 页一',
      '',
      '### 正文',
      '',
      '这一页没有任何图片引用。',
      '',
      '> 来源：调研报告 P01（2026-11）。',
    ].join('\n'));

    // Missing explicit --assets file must fail.
    const missingRes = runCheck([file, '--assets', assetsFile]);
    assert.equal(missingRes.status, 1);
    assert.equal(JSON.parse(missingRes.stdout).errors.some((e) => e.code === 'manifest_missing'), true);

    // Stale unreferenced asset in explicit --assets on a 0-image doc must fail.
    writeFileSync(assetsFile, JSON.stringify({
      contract: 'doc-assets/1',
      doc: 'by-page.md',
      assets: [{
        path: 'assets/stale.svg',
        kind: 'svg',
        sha256: 'a'.repeat(64),
        bytes: 10,
        anchors: [],
        alt: '旧图',
      }],
    }));
    const staleRes = runCheck([file, '--assets', assetsFile]);
    assert.equal(staleRes.status, 1);
    assert.equal(JSON.parse(staleRes.stdout).errors.some((e) => e.code === 'asset_unreferenced'), true);

    // Empty assets array on explicit --assets for 0-image doc passes.
    writeFileSync(assetsFile, JSON.stringify({
      contract: 'doc-assets/1',
      doc: 'by-page.md',
      assets: [],
    }));
    const okRes = runCheck([file, '--assets', assetsFile]);
    assert.equal(okRes.status, 0, okRes.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check.mjs diagram checks verify source_id existence, non-empty sha256, real imageReferences(), and comment/entity/boundary text_drift', () => {
  const dir = mkdtempSync(join(tmpdir(), 'check-diag-counterexamples-'));
  try {
    mkdirSync(join(dir, 'assets'), { recursive: true });
    const copyPath = join(dir, 'by-page.md');
    const manifestPath = join(dir, 'diagram-manifest.json');
    const assetsPath = join(dir, 'by-page.assets.json');
    const sourceIndexPath = join(dir, 'source-index.json');
    const svgPath = join(dir, 'assets', 'flow.svg');

    writeFileSync(sourceIndexPath, JSON.stringify({
      contract_version: 'source-index/3.0.0',
      source_root: '.',
      sources: [{
        source_id: 'src-real',
        origin: { path: 'src.md', sha256: 'a'.repeat(64), bytes: 10 },
        kind: 'document',
        provenance: 'source',
        role: '原始输入',
        audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
        coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
      }],
      blind_spots: [],
    }));

    const svgBody = '<svg xmlns="http://www.w3.org/2000/svg"><text>R&amp;D</text><text>20</text></svg>';
    writeFileSync(svgPath, svgBody);
    const svgHash = sha256(svgBody);

    // 1) Comment-only source + substring-number trap ("2026" must NOT satisfy "20"; "%% 隐藏" must be stripped)
    //    Also inline code `assets/flow.svg` must NOT satisfy real imageReferences()!
    writeFileSync(copyPath, [
      '---',
      'contract: planners-doc/2',
      'doc: by-page',
      'project: 图表反例',
      '---',
      '',
      '# 一、章',
      '',
      '## 页一',
      '',
      '### 正文',
      '',
      '这里只是行内代码 `assets/flow.svg`，不是真图块。',
      '',
      '> 来源：调研报告 P01（2026-11）。',
    ].join('\n'));

    writeFileSync(assetsPath, JSON.stringify({
      contract: 'doc-assets/1',
      doc: 'by-page.md',
      assets: [{
        path: 'assets/flow.svg',
        kind: 'svg',
        sha256: '',
        bytes: Buffer.byteLength(svgBody),
        anchors: [],
        alt: 'R&D',
      }],
    }));

    writeFileSync(manifestPath, JSON.stringify({
      contract_version: 'diagram-manifest/1.0.0',
      renderer: { name: 'pele', version: '1.6.0' },
      theme: { preset: 'paper' },
      diagrams: [{
        asset_id: 'asset-flow',
        page_number: 1,
        source_id: 'src-missing',
        intent: '验证反例',
        syntax: 'mermaid',
        source: 'flowchart TD\n  %% 注释数字 20\n  A[R&amp;D 2026]',
        output: 'assets/flow.svg',
        rendered_sha256: svgHash,
        visual_check: { status: 'passed', method: 'eye', notes: 'ok' },
      }],
    }));

    const badRes = runCheck([copyPath, '--manifest', manifestPath, '--assets', assetsPath, '--source-index', sourceIndexPath]);
    assert.equal(badRes.status, 1);
    const badCodes = JSON.parse(badRes.stdout).errors.map((e) => e.code);
    assert.equal(badCodes.includes('asset_source_id_unknown'), true, `missing asset_source_id_unknown in ${JSON.stringify(badCodes)}`);
    assert.equal(badCodes.includes('asset_hash_mismatch'), true, `empty asset.sha256 must trigger asset_hash_mismatch in ${JSON.stringify(badCodes)}`);
    assert.equal(badCodes.includes('copy_reference_missing'), true, `inline code must NOT satisfy imageReferences in ${JSON.stringify(badCodes)}`);
    assert.equal(badCodes.includes('text_drift'), true, `"20" inside "2026" and comment "%% 20" must trigger text_drift in ${JSON.stringify(badCodes)}`);

    // 2) Valid HTML entity decoding ("R&amp;D" in source matches decoded "R&D" in SVG) + exact token "20" + real image ref passes!
    writeFileSync(copyPath, [
      '---',
      'contract: planners-doc/2',
      'doc: by-page',
      'project: 图表正例',
      '---',
      '',
      '# 一、章',
      '',
      '## 页一',
      '',
      '### 正文',
      '',
      '![R&D](assets/flow.svg)',
      '',
      '> 来源：调研报告 P01（2026-11）。',
    ].join('\n'));
    writeFileSync(assetsPath, JSON.stringify({
      contract: 'doc-assets/1',
      doc: 'by-page.md',
      assets: [{
        path: 'assets/flow.svg',
        kind: 'svg',
        sha256: svgHash,
        bytes: Buffer.byteLength(svgBody),
        anchors: [],
        alt: 'R&D',
      }],
    }));
    writeFileSync(manifestPath, JSON.stringify({
      contract_version: 'diagram-manifest/1.0.0',
      renderer: { name: 'pele', version: '1.6.0' },
      theme: { preset: 'paper' },
      diagrams: [{
        asset_id: 'asset-flow',
        page_number: 1,
        source_id: 'src-real',
        intent: '验证正例',
        syntax: 'mermaid',
        source: 'flowchart TD\n  A[R&amp;D 20]',
        output: 'assets/flow.svg',
        rendered_sha256: svgHash,
        visual_check: { status: 'passed', method: 'eye', notes: 'ok' },
      }],
    }));

    const goodRes = runCheck([copyPath, '--manifest', manifestPath, '--assets', assetsPath, '--source-index', sourceIndexPath, '--final']);
    assert.equal(goodRes.status, 0, goodRes.stdout + goodRes.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check.mjs enforces zero-anchor doc-assets/1 (rejects legacy block anchors in asset.anchors)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'check-zero-anchor-assets-'));
  try {
    mkdirSync(join(dir, 'assets'), { recursive: true });
    const file = join(dir, 'by-page.md');
    const assetsFile = join(dir, 'by-page.assets.json');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>';
    writeFileSync(join(dir, 'assets', 'chart.svg'), svg);

    // Even if a legacy <!-- b:aaaaaa --> anchor sits on the markdown line, doc-assets/1 requires anchors: []
    writeFileSync(file, [
      '---',
      'contract: planners-doc/2',
      'doc: by-page',
      'project: 零锚点资产 parity',
      '---',
      '',
      '# 一、章',
      '',
      '## 页一',
      '',
      '### 正文',
      '',
      '![图表](assets/chart.svg) <!-- b:aaaaaa -->',
      '',
      '> 来源：调研报告 P01（2026-11）。',
    ].join('\n'));

    writeFileSync(assetsFile, JSON.stringify({
      contract: 'doc-assets/1',
      doc: 'by-page.md',
      assets: [{
        path: 'assets/chart.svg',
        kind: 'svg',
        sha256: sha256(svg),
        bytes: Buffer.byteLength(svg),
        anchors: ['b:aaaaaa'],
        alt: '图表',
      }],
    }));

    const badRes = runCheck([file, '--assets', assetsFile]);
    assert.equal(badRes.status, 1, 'legacy non-empty asset.anchors must be rejected');
    const badCodes = JSON.parse(badRes.stdout).errors.map((e) => e.code);
    assert.equal(badCodes.includes('asset_anchors'), true, `expected asset_anchors in ${JSON.stringify(badCodes)}`);

    writeFileSync(assetsFile, JSON.stringify({
      contract: 'doc-assets/1',
      doc: 'by-page.md',
      assets: [{
        path: 'assets/chart.svg',
        kind: 'svg',
        sha256: sha256(svg),
        bytes: Buffer.byteLength(svg),
        anchors: [],
        alt: '图表',
      }],
    }));
    const okRes = runCheck([file, '--assets', assetsFile]);
    assert.equal(okRes.status, 0, okRes.stdout + okRes.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check.mjs accepts verified_analysis source_id from source-index/3.0.0 for diagram citations', () => {
  const dir = mkdtempSync(join(tmpdir(), 'check-verified-analysis-'));
  try {
    mkdirSync(join(dir, 'assets'), { recursive: true });
    const copyPath = join(dir, 'by-page.md');
    const manifestPath = join(dir, 'diagram-manifest.json');
    const assetsPath = join(dir, 'by-page.assets.json');
    const sourceIndexPath = join(dir, 'source-index.json');
    const svgPath = join(dir, 'assets', 'va-flow.svg');

    const svgBody = '<svg xmlns="http://www.w3.org/2000/svg"><text>复购驱动</text><text>42.7%</text></svg>';
    writeFileSync(svgPath, svgBody);
    const svgHash = sha256(svgBody);

    writeFileSync(sourceIndexPath, JSON.stringify({
      contract_version: 'source-index/3.0.0',
      source_root: '.',
      sources: [{
        source_id: 'va-quanti-repurchase',
        origin: { path: 'report.md', sha256: 'a'.repeat(64), bytes: 10 },
        kind: 'document',
        provenance: 'verified_derived',
        role: '定量复购分析',
        audit_layer: {
          mode: 'verified_analysis',
          path: 'verified-analysis.json',
          sha256: 'b'.repeat(64),
          method: 'planners-quanti-box/v3',
          analysis_artifacts: [{ path: 'analysis-results.json', sha256: 'c'.repeat(64) }],
          derived_from_sources: ['src-raw-01'],
        },
        coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
      }],
      blind_spots: [],
    }));

    writeFileSync(copyPath, [
      '---',
      'contract: planners-doc/2',
      'doc: by-page',
      'project: 分析层引用',
      '---',
      '',
      '# 一、章',
      '',
      '## 页一',
      '',
      '### 正文',
      '',
      '![复购驱动](assets/va-flow.svg)',
      '',
      '> 来源：定量复购分析（va-quanti-repurchase）。',
    ].join('\n'));

    writeFileSync(assetsPath, JSON.stringify({
      contract: 'doc-assets/1',
      doc: 'by-page.md',
      assets: [{
        path: 'assets/va-flow.svg',
        kind: 'svg',
        sha256: svgHash,
        bytes: Buffer.byteLength(svgBody),
        anchors: [],
        alt: '复购驱动',
      }],
    }));

    writeFileSync(manifestPath, JSON.stringify({
      contract_version: 'diagram-manifest/1.0.0',
      renderer: { name: 'pele', version: '1.6.0' },
      theme: { preset: 'paper' },
      diagrams: [{
        asset_id: 'asset-va-flow',
        page_number: 1,
        source_id: 'va-quanti-repurchase',
        intent: '引用分析箱结果',
        syntax: 'mermaid',
        source: 'flowchart TD\n  A[复购驱动 42.7%]',
        output: 'assets/va-flow.svg',
        rendered_sha256: svgHash,
        visual_check: { status: 'passed', method: 'eye', notes: 'ok' },
      }],
    }));

    const res = runCheck([copyPath, '--manifest', manifestPath, '--assets', assetsPath, '--source-index', sourceIndexPath, '--final']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check.mjs rejects diagrams bound to unverified_summary, legacy summary, unread, or excluded sources', () => {
  const dir = mkdtempSync(join(tmpdir(), 'check-diag-ineligible-source-'));
  try {
    mkdirSync(join(dir, 'assets'), { recursive: true });
    const copyPath = join(dir, 'by-page.md');
    const manifestPath = join(dir, 'diagram-manifest.json');
    const assetsPath = join(dir, 'by-page.assets.json');
    const sourceIndexPath = join(dir, 'source-index.json');
    const svgPath = join(dir, 'assets', 'flow.svg');

    const svgBody = '<svg xmlns="http://www.w3.org/2000/svg"><text>测试节点</text></svg>';
    writeFileSync(svgPath, svgBody);
    const svgHash = sha256(svgBody);

    writeFileSync(sourceIndexPath, JSON.stringify({
      contract_version: 'source-index/3.0.0',
      source_root: '.',
      sources: [
        {
          source_id: 'src-unverified-sum',
          origin: { path: 'sum.md', sha256: 'a'.repeat(64), bytes: 10 },
          kind: 'document',
          provenance: 'unverified_summary',
          role: '无原件摘要',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
        },
        {
          source_id: 'src-legacy-sum',
          origin: { path: 'legacy.md', sha256: 'a'.repeat(64), bytes: 10 },
          kind: 'document',
          provenance: 'summary',
          role: '旧版摘要',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
        },
        {
          source_id: 'src-unread-status',
          origin: { path: 'unread.pdf', sha256: null },
          kind: 'document',
          role: '未读文件',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'unread', read_scope: null, reason: '未读', impact_if_incomplete: '不引证', counts: null },
        },
        {
          source_id: 'src-unread-scope',
          origin: { path: 'unread-scope.md', sha256: 'a'.repeat(64), bytes: 10 },
          kind: 'document',
          provenance: 'source',
          role: 'read_scope=unread',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'partial', read_scope: 'unread', reason: '未读', impact_if_incomplete: '不引证', counts: null },
        },
        {
          source_id: 'src-excluded',
          origin: { path: 'excluded.md', sha256: null },
          kind: 'document',
          provenance: 'source',
          role: '已排除',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'excluded', read_scope: null, reason: '排除', impact_if_incomplete: '不引证', counts: null },
        },
      ],
      blind_spots: [],
    }, null, 2));

    writeFileSync(copyPath, [
      '---',
      'contract: planners-doc/2',
      'doc: by-page',
      'project: 非法示意图来源拦截',
      '---',
      '',
      '# 一、章',
      '',
      '## 页一',
      '',
      '### 正文',
      '',
      '![示意图](assets/flow.svg)',
      '',
      '> 来源：调研报告 P01（2026-11）。',
    ].join('\n'));

    writeFileSync(assetsPath, JSON.stringify({
      contract: 'doc-assets/1',
      doc: 'by-page.md',
      assets: [{
        path: 'assets/flow.svg',
        kind: 'svg',
        sha256: svgHash,
        bytes: Buffer.byteLength(svgBody),
        anchors: [],
        alt: '示意图',
      }],
    }));

    for (const badId of ['src-unverified-sum', 'src-legacy-sum', 'src-unread-status', 'src-unread-scope', 'src-excluded']) {
      writeFileSync(manifestPath, JSON.stringify({
        contract_version: 'diagram-manifest/1.0.0',
        renderer: { name: 'pele', version: '1.6.0' },
        theme: { preset: 'paper' },
        diagrams: [{
          asset_id: 'asset-flow',
          page_number: 1,
          source_id: badId,
          intent: '测试拦截',
          syntax: 'mermaid',
          source: 'flowchart TD\n  A[测试节点]',
          output: 'assets/flow.svg',
          rendered_sha256: svgHash,
          visual_check: { status: 'passed', method: 'eye', notes: 'ok' },
        }],
      }, null, 2));

      const res = runCheck([copyPath, '--manifest', manifestPath, '--assets', assetsPath, '--final']);
      assert.equal(res.status, 1, `check.mjs --final must reject diagram bound to ${badId}, got status=${res.status}`);
      const out = JSON.parse(res.stdout);
      assert.equal(out.valid, false);
      assert.equal(out.errors.length >= 1, true, `expected error for ${badId}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

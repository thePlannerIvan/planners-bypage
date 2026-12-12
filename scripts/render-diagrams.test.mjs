import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = resolve(fileURLToPath(import.meta.url), '..');
const RENDER = join(HERE, 'render-diagrams.mjs');
const CHECK = join(HERE, 'check.mjs');
const SCHEMA = resolve(HERE, '..', 'contracts', 'diagram-manifest.schema.json');

function runRender(args, env = process.env) {
  return spawnSync(process.execPath, [RENDER, ...args], { encoding: 'utf8', env });
}

test('render-diagrams.mjs --help exits 0 and schema allows source_id + padding', () => {
  const help = runRender(['--help']);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--manifest/);
  assert.match(help.stdout, /--source-index/);
  assert.match(help.stdout, /--assets/);

  const schema = JSON.parse(readFileSync(SCHEMA, 'utf8'));
  const itemSchema = schema.properties.diagrams.items;
  assert.equal(itemSchema.required.includes('source_id'), true, 'schema must require source_id');
  assert.ok(itemSchema.properties.options.properties.padding, 'schema options must allow padding');
});

test('render-diagrams.mjs validates all inputs (including source_id in source-index.json) before writing any SVG or manifest', () => {
  const dir = mkdtempSync(join(tmpdir(), 'render-atomic-'));
  try {
    const sourceIndexPath = join(dir, 'source-index.json');
    const manifestPath = join(dir, 'diagram-manifest.json');
    const assetsPath = join(dir, 'by-page.assets.json');

    writeFileSync(sourceIndexPath, JSON.stringify({
      contract_version: 'source-index/3.0.0',
      source_root: '.',
      sources: [{
        source_id: 'src-valid',
        origin: { path: 'src.md', sha256: 'a'.repeat(64), bytes: 10 },
        kind: 'document',
        provenance: 'source',
        role: '原始输入',
        audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
        coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
      }],
      blind_spots: [],
    }));

    const originalManifest = JSON.stringify({
      contract_version: 'diagram-manifest/1.0.0',
      renderer: { name: 'pele', version: '1.6.0' },
      theme: { preset: 'paper' },
      diagrams: [
        {
          asset_id: 'asset-first',
          page_number: 1,
          source_id: 'src-valid',
          intent: '第一张合法图',
          syntax: 'mermaid',
          source: 'flowchart TD\n  A[起点] --> B[终点]',
          output: 'assets/first.svg',
          rendered_sha256: '0'.repeat(64),
          options: { padding: 16 },
          visual_check: { status: 'pending', method: '', notes: '' },
        },
        {
          asset_id: 'asset-second',
          page_number: 1,
          source_id: 'src-unknown',
          intent: '第二张图引用不存在的来源',
          syntax: 'mermaid',
          source: 'flowchart TD\n  C[甲] --> D[乙]',
          output: 'assets/second.svg',
          rendered_sha256: '0'.repeat(64),
          visual_check: { status: 'pending', method: '', notes: '' },
        },
      ],
    }, null, 2);
    writeFileSync(manifestPath, originalManifest);

    const res = runRender(['--manifest', manifestPath, '--assets', assetsPath, '--source-index', sourceIndexPath]);
    assert.notEqual(res.status, 0, 'unknown source_id in diagram #2 must fail');
    const out = JSON.parse(res.stdout);
    assert.equal(out.errors.some((e) => e.code === 'asset_source_id_unknown'), true, JSON.stringify(out.errors));
    assert.equal(existsSync(join(dir, 'assets', 'first.svg')), false, 'first.svg must NOT be written when second diagram fails');
    assert.equal(existsSync(assetsPath), false, 'by-page.assets.json must NOT be created on failure');
    assert.equal(readFileSync(manifestPath, 'utf8'), originalManifest, 'manifest must remain untouched on failure');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('render-diagrams.mjs creates and syncs by-page.assets.json with matching alt, anchors, and replaced_from_sha256 lineage so check.mjs passes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'render-sync-assets-'));
  try {
    const sourceIndexPath = join(dir, 'source-index.json');
    const copyPath = join(dir, 'by-page.md');
    const manifestPath = join(dir, 'diagram-manifest.json');
    const assetsPath = join(dir, 'by-page.assets.json');

    writeFileSync(sourceIndexPath, JSON.stringify({
      contract_version: 'source-index/3.0.0',
      source_root: '.',
      sources: [{
        source_id: 'src-flow',
        origin: { path: 'src.md', sha256: 'a'.repeat(64), bytes: 10 },
        kind: 'document',
        provenance: 'source',
        role: '原始输入',
        audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
        coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
      }],
      blind_spots: [],
    }));

    writeFileSync(copyPath, [
      '---',
      'contract: planners-doc/2',
      'doc: by-page',
      'project: 资产同步测试',
      '---',
      '',
      '# 一、章',
      '',
      '## 页一',
      '',
      '### 正文',
      '',
      '![正文里的真实图片说明](assets/flow.svg)',
      '',
      '> 来源：调研报告 P01（2026-11）。',
    ].join('\n'));

    const makeManifest = (mermaidSource) => ({
      contract_version: 'diagram-manifest/1.0.0',
      renderer: { name: 'pele', version: '1.6.0' },
      theme: { preset: 'paper' },
      diagrams: [{
        asset_id: 'asset-flow',
        page_number: 1,
        source_id: 'src-flow',
        intent: '图意说明（与正文 alt 不同）',
        syntax: 'mermaid',
        source: mermaidSource,
        output: 'assets/flow.svg',
        rendered_sha256: '0'.repeat(64),
        options: { padding: 14 },
        visual_check: { status: 'pending', method: '', notes: '' },
      }],
    });

    writeFileSync(manifestPath, JSON.stringify(makeManifest('flowchart TD\n  A[状态切换] --> B[复购提升]'), null, 2));
    const firstRender = runRender(['--manifest', manifestPath, '--assets', assetsPath, '--copy', copyPath]);
    if (firstRender.status !== 0) {
      const parsedErr = JSON.parse(firstRender.stdout);
      if (parsedErr.errors?.some((e) => ['renderer_unavailable', 'install'].includes(e.code))) {
        return; // pele unavailable in isolated offline env
      }
      assert.fail(`render failed: ${firstRender.stdout}\n${firstRender.stderr}`);
    }

    assert.equal(existsSync(assetsPath), true, 'missing by-page.assets.json must be created');
    const assetsDoc1 = JSON.parse(readFileSync(assetsPath, 'utf8'));
    assert.equal(assetsDoc1.assets[0].alt, '正文里的真实图片说明');
    assert.deepEqual(assetsDoc1.assets[0].anchors, []);
    const firstSha = assetsDoc1.assets[0].sha256;

    const check1 = spawnSync(process.execPath, [CHECK, copyPath, '--assets', assetsPath, '--manifest', manifestPath], { encoding: 'utf8' });
    assert.equal(check1.status, 0, `check.mjs must pass right after render: ${check1.stdout}`);

    // Second render with changed source: must set replaced_from_sha256 = firstSha and keep check.mjs green
    const m2 = JSON.parse(readFileSync(manifestPath, 'utf8'));
    m2.diagrams[0].source = 'flowchart TD\n  A[状态切换] --> B[转化翻倍]';
    writeFileSync(manifestPath, JSON.stringify(m2, null, 2));
    const secondRender = runRender(['--manifest', manifestPath, '--assets', assetsPath, '--copy', copyPath]);
    assert.equal(secondRender.status, 0, secondRender.stdout + secondRender.stderr);
    const assetsDoc2 = JSON.parse(readFileSync(assetsPath, 'utf8'));
    assert.equal(assetsDoc2.assets[0].replaced_from_sha256, firstSha);
    assert.notEqual(assetsDoc2.assets[0].sha256, firstSha);

    const check2 = spawnSync(process.execPath, [CHECK, copyPath, '--assets', assetsPath, '--manifest', manifestPath], { encoding: 'utf8' });
    assert.equal(check2.status, 0, `check.mjs must pass after re-render lineage update: ${check2.stdout}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('render-diagrams.mjs rejects unverified_summary, legacy summary, unread, and excluded sources in source-index.json', () => {
  const dir = mkdtempSync(join(tmpdir(), 'render-ineligible-source-'));
  try {
    const sourceIndexPath = join(dir, 'source-index.json');
    const manifestPath = join(dir, 'diagram-manifest.json');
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
          origin: { path: 'legacy-sum.md', sha256: 'a'.repeat(64), bytes: 10 },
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
          role: '未读材料',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'unread', read_scope: null, reason: '未核读', impact_if_incomplete: '不可引用', counts: null },
        },
        {
          source_id: 'src-unread-scope',
          origin: { path: 'unread-scope.md', sha256: 'a'.repeat(64), bytes: 10 },
          kind: 'document',
          provenance: 'source',
          role: 'read_scope 标记未读',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'partial', read_scope: 'unread', reason: '未核读', impact_if_incomplete: '不可引用', counts: null },
        },
        {
          source_id: 'src-excluded',
          origin: { path: 'excluded.md', sha256: null },
          kind: 'document',
          provenance: 'source',
          role: '已排除材料',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'excluded', read_scope: null, reason: '超出范围', impact_if_incomplete: '不纳入结论', counts: null },
        },
      ],
      blind_spots: [],
    }, null, 2));

    for (const badId of ['src-unverified-sum', 'src-legacy-sum', 'src-unread-status', 'src-unread-scope', 'src-excluded']) {
      writeFileSync(manifestPath, JSON.stringify({
        contract_version: 'diagram-manifest/1.0.0',
        renderer: { name: 'pele', version: '1.6.0' },
        theme: { preset: 'paper' },
        diagrams: [{
          asset_id: 'asset-bad-src',
          page_number: 1,
          source_id: badId,
          intent: `非法来源 ${badId}`,
          syntax: 'mermaid',
          source: 'flowchart TD\n  A[甲] --> B[乙]',
          output: 'assets/bad.svg',
          rendered_sha256: '0'.repeat(64),
          visual_check: { status: 'pending', method: '', notes: '' },
        }],
      }, null, 2));

      const res = runRender(['--manifest', manifestPath]);
      assert.equal(res.status, 1, `diagram binding to ${badId} must fail with status 1, got ${res.status}: ${res.stdout}`);
      const out = JSON.parse(res.stdout);
      assert.equal(out.valid, false);
      assert.equal(out.errors.length >= 1, true, `expected error for ${badId}`);
      assert.equal(existsSync(join(dir, 'assets', 'bad.svg')), false, `must NOT write SVG for ineligible ${badId}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('render-diagrams.mjs confines diagram.output inside manifestDir (blocks ../, external absolute paths, and symlink escapes)', () => {
  const outer = mkdtempSync(join(tmpdir(), 'render-confine-'));
  try {
    const workDir = join(outer, 'project');
    const outsideDir = join(outer, 'outside');
    mkdirSync(join(workDir, 'assets'), { recursive: true });
    mkdirSync(outsideDir, { recursive: true });

    const outsideVictim = join(outsideDir, 'victim.svg');
    writeFileSync(outsideVictim, 'ORIGINAL_VICTIM');
    symlinkSync(outsideDir, join(workDir, 'escape-dir'), 'dir');
    symlinkSync(outsideVictim, join(workDir, 'assets', 'victim-link.svg'));
    symlinkSync(join(outsideDir, 'dangling-target.svg'), join(workDir, 'assets', 'dangling-link.svg'));

    const manifestPath = join(workDir, 'diagram-manifest.json');
    const badOutputs = [
      ['relative ../ traversal', '../outside/traversal.svg', join(outsideDir, 'traversal.svg')],
      ['absolute path outside manifestDir', join(outsideDir, 'abs.svg'), join(outsideDir, 'abs.svg')],
      ['symlinked parent directory escape', 'escape-dir/via-dir-link.svg', join(outsideDir, 'via-dir-link.svg')],
      ['symlinked existing output file escape', 'assets/victim-link.svg', outsideVictim],
      ['dangling symlink output file escape', 'assets/dangling-link.svg', join(outsideDir, 'dangling-target.svg')],
    ];

    for (const [label, badOutput, targetOnDisk] of badOutputs) {
      writeFileSync(manifestPath, JSON.stringify({
        contract_version: 'diagram-manifest/1.0.0',
        renderer: { name: 'pele', version: '1.6.0' },
        theme: { preset: 'paper' },
        diagrams: [{
          asset_id: 'asset-escape',
          page_number: 1,
          source_id: 'src-1',
          intent: label,
          syntax: 'mermaid',
          source: 'flowchart TD\n  A[甲] --> B[乙]',
          output: badOutput,
          rendered_sha256: '0'.repeat(64),
          visual_check: { status: 'passed', method: 'eye', notes: 'ok' },
        }],
      }, null, 2));

      const res = runRender(['--manifest', manifestPath]);
      assert.equal(res.status, 1, `${label} must be rejected before writing: ${res.stdout}\n${res.stderr}`);
      const out = JSON.parse(res.stdout);
      assert.equal(out.valid, false, `${label} must report valid=false`);
      if (targetOnDisk === outsideVictim) {
        assert.equal(readFileSync(outsideVictim, 'utf8'), 'ORIGINAL_VICTIM', 'existing victim via symlink must remain untouched');
      } else {
        assert.equal(existsSync(targetOnDisk), false, `${label} must NOT create ${targetOnDisk}`);
      }

      const chk = spawnSync(process.execPath, [CHECK, '--manifest', manifestPath], { encoding: 'utf8' });
      assert.equal(chk.status, 1, `check.mjs must also reject ${label}`);
    }
  } finally {
    rmSync(outer, { recursive: true, force: true });
  }
});

test('render-diagrams.mjs and check.mjs --check-render normalize CRLF code fences identically, and CLI arg errors go to stderr', () => {
  const dir = mkdtempSync(join(tmpdir(), 'render-crlf-stderr-'));
  try {
    // 1) CLI argument / missing manifest errors must write to stderr (never stdout) and exit 2
    for (const badArgs of [['--unknown-flag'], [], ['--manifest', join(dir, 'missing.json')]]) {
      const bad = runRender(badArgs);
      assert.equal(bad.status, 2, `args ${JSON.stringify(badArgs)} must exit 2`);
      assert.equal(bad.stdout, '', `args ${JSON.stringify(badArgs)} must NOT write to stdout, got: ${bad.stdout}`);
      assert.notEqual(bad.stderr.trim(), '', `args ${JSON.stringify(badArgs)} must write diagnostic to stderr`);
    }

    // 2) CRLF code fences in diagram.source must render and pass check.mjs --final --check-render identically
    const manifestPath = join(dir, 'diagram-manifest.json');
    writeFileSync(manifestPath, JSON.stringify({
      contract_version: 'diagram-manifest/1.0.0',
      renderer: { name: 'pele', version: '1.6.0' },
      theme: { preset: 'paper' },
      diagrams: [{
        asset_id: 'asset-crlf',
        page_number: 1,
        source_id: 'src-crlf',
        intent: 'CRLF 围栏一致性',
        syntax: 'mermaid',
        source: '```mermaid\r\nflowchart TD\r\n  A[跨平台换行] --> B[零漂移]\r\n```',
        output: 'assets/crlf.svg',
        rendered_sha256: '0'.repeat(64),
        visual_check: { status: 'pending', method: '', notes: '' },
      }],
    }, null, 2));

    const rendered = runRender(['--manifest', manifestPath]);
    if (rendered.status !== 0) {
      const parsedErr = JSON.parse(rendered.stdout);
      if (parsedErr.errors?.some((e) => ['renderer_unavailable', 'install'].includes(e.code))) {
        return;
      }
      assert.fail(`CRLF render failed: ${rendered.stdout}\n${rendered.stderr}`);
    }

    const updated = JSON.parse(readFileSync(manifestPath, 'utf8'));
    updated.diagrams[0].visual_check = { status: 'passed', method: 'eye', notes: 'CRLF ok' };
    writeFileSync(manifestPath, JSON.stringify(updated, null, 2));

    const checkRes = spawnSync(process.execPath, [CHECK, '--manifest', manifestPath, '--final', '--check-render'], { encoding: 'utf8' });
    assert.equal(checkRes.status, 0, `check.mjs --check-render must match CRLF-fenced render without render_drift: ${checkRes.stdout}\n${checkRes.stderr}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

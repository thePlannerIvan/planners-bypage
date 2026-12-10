import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

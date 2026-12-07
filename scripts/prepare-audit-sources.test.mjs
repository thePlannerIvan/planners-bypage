import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moduleScript } from './lib/planners-modules.mjs';

const HERE = resolve(fileURLToPath(import.meta.url), '..');
const PREPARE = join(HERE, 'prepare-audit-sources.mjs');
const FACT_CHECK = moduleScript('planners-fact-check', 'scripts/fact-check.mjs');
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function runPrepare(args, env = process.env) {
  return spawnSync(process.execPath, [PREPARE, ...args], { encoding: 'utf8', env });
}

test('prepare-audit-sources.mjs --help exits 0 and invokes unified fact-check.mjs ledger (no legacy source-index.mjs)', () => {
  const help = runPrepare(['--help']);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--source-index/);
  assert.match(help.stdout, /--source-id/);

  const source = readFileSync(PREPARE, 'utf8');
  assert.equal(source.includes('scripts/fact-check.mjs'), true, 'must invoke unified scripts/fact-check.mjs');
  assert.equal(source.includes('scripts/source-index.mjs'), false, 'must not invoke legacy scripts/source-index.mjs');
  assert.equal(source.includes('register-batch'), true);
  assert.equal(source.includes('allowFailure: true'), false, 'stamp failure must not be swallowed');
});

test('prepare-audit-sources.mjs rejects unsafe source_id (traversal, colon, slash) matching source-index schema', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prep-traversal-'));
  try {
    mkdirSync(join(dir, 'sources'), { recursive: true });
    writeFileSync(join(dir, 'sources', 'a.md'), '# A\n');
    for (const badId of ['../evil', 'src:colon', 'nested/slash', '-leading-dash']) {
      const indexPath = join(dir, 'source-index.json');
      writeFileSync(indexPath, JSON.stringify({
        contract_version: 'source-index/2.1.0',
        source_root: 'sources',
        sources: [{
          source_id: badId,
          origin: { path: 'a.md', sha256: null, bytes: 0 },
          kind: 'document',
          provenance: 'primary',
          role: '非法标识',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
        }],
        blind_spots: [],
      }));

      const res = runPrepare([`--source-index=${indexPath}`]);
      assert.notEqual(res.status, 0, `unsafe source_id=${badId} must be rejected`);
      assert.equal(existsSync(join(dir, 'evil.txt')), false);
      assert.equal(existsSync(join(dir, 'audit-sources')), false);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('prepare-audit-sources.mjs validates all metadata before writing any files and fails loudly when stamp fails', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prep-stamp-fail-'));
  try {
    mkdirSync(join(dir, 'sources'), { recursive: true });
    writeFileSync(join(dir, 'sources', 'ok.md'), '# OK\n');
    writeFileSync(join(dir, 'sources', 'partial.md'), '# Partial\n');

    // 1) source 2 missing provenance -> fail before modifying index or creating audit-sources
    const badMetaIndex = join(dir, 'bad-meta.json');
    const badMetaRaw = JSON.stringify({
      contract_version: 'source-index/2.1.0',
      source_root: 'sources',
      sources: [
        {
          source_id: 'src-ok',
          origin: { path: 'ok.md', sha256: null, bytes: 0 },
          kind: 'document',
          provenance: 'primary',
          role: '正常',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
        },
        {
          source_id: 'src-bad',
          origin: { path: 'partial.md', sha256: null, bytes: 0 },
          kind: 'document',
          role: '缺少 provenance',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
        },
      ],
      blind_spots: [],
    }, null, 2);
    writeFileSync(badMetaIndex, badMetaRaw);
    const badRes = runPrepare(['--source-index', badMetaIndex]);
    assert.notEqual(badRes.status, 0);
    assert.equal(readFileSync(badMetaIndex, 'utf8'), badMetaRaw);

    // 2) partial source missing blind_spots -> stamp fails loudly (non-zero exit)!
    const unstampedIndex = join(dir, 'missing-blindspot.json');
    writeFileSync(unstampedIndex, JSON.stringify({
      contract_version: 'source-index/2.1.0',
      source_root: 'sources',
      sources: [{
        source_id: 'src-partial',
        origin: { path: 'partial.md', sha256: null, bytes: 0 },
        kind: 'document',
        provenance: 'secondary',
        role: '抽样材料',
        audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
        coverage: { status: 'partial', read_scope: '第 1 节', reason: null, impact_if_incomplete: null, counts: null },
      }],
      blind_spots: [],
    }, null, 2));
    const stampFailRes = runPrepare(['--source-index', unstampedIndex]);
    assert.notEqual(stampFailRes.status, 0, 'stamp failure (blind_spot_missing) must exit non-zero loudly');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('prepare-audit-sources.mjs skips excluded & already-hashed unsupported files, preserves read_scope and -- notes via register-batch', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prep-skip-batch-'));
  try {
    mkdirSync(join(dir, 'sources'), { recursive: true });
    const noteBytes = Buffer.from('# Note\n');
    const partialBytes = Buffer.from('# Partial\n');
    const mp4Bytes = Buffer.from('fake-mp4-header');
    writeFileSync(join(dir, 'sources', 'note.md'), noteBytes);
    writeFileSync(join(dir, 'sources', 'partial.md'), partialBytes);
    writeFileSync(join(dir, 'sources', 'video.mp4'), mp4Bytes);

    const indexPath = join(dir, 'source-index.json');
    writeFileSync(indexPath, JSON.stringify({
      contract_version: 'source-index/2.1.0',
      source_root: 'sources',
      sources: [
        {
          source_id: 'src-note',
          origin: { path: 'note.md', sha256: null, bytes: 0 },
          kind: 'document',
          provenance: 'primary',
          role: '主文档',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
          notes: '-- leading-dashes-note',
        },
        {
          source_id: 'src-partial',
          origin: { path: 'partial.md', sha256: null, bytes: 0 },
          kind: 'document',
          provenance: 'secondary',
          role: '局部文档',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'partial', read_scope: '仅第 1 章', reason: '附录缺失', impact_if_incomplete: '分区域对比不完整', counts: null },
        },
        {
          source_id: 'src-mp4',
          origin: { path: 'video.mp4', sha256: sha256(mp4Bytes), bytes: mp4Bytes.length },
          kind: 'media',
          provenance: 'primary',
          role: '视频',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
        },
        {
          source_id: 'src-excluded',
          origin: { path: 'does-not-exist-excluded.bin', sha256: null },
          kind: 'other',
          provenance: 'summary',
          role: '已排除',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'excluded', read_scope: null, reason: '超出范围', impact_if_incomplete: '已排除不影响', counts: null },
        },
      ],
      blind_spots: [
        { source_id: 'src-partial', gap_scope: '第 2-5 章附录', reason: '附录缺失', impact: '分区域对比不完整' },
      ],
    }, null, 2));

    const res = runPrepare(['--source-index', indexPath]);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const out = JSON.parse(res.stdout);
    assert.equal(out.valid, true);
    const updated = JSON.parse(readFileSync(indexPath, 'utf8'));
    assert.equal(updated.sources.find((s) => s.source_id === 'src-note').notes, '-- leading-dashes-note');
    assert.equal(updated.sources.find((s) => s.source_id === 'src-partial').coverage.read_scope, '仅第 1 章');
    assert.ok(updated.index_sha256, 'index_sha256 must be stamped');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('prepare-audit-sources.mjs preserves verified_analysis entries (including PDF report paths and stale hashes) without clobbering mode', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prep-verified-analysis-'));
  try {
    const analysisDir = join(dir, 'analysis-run');
    const rawDir = join(analysisDir, 'raw');
    mkdirSync(rawDir, { recursive: true });
    writeFileSync(join(rawDir, 'survey.csv'), 'id,score\n1,42.7\n');

    const upIdx = join(analysisDir, 'source-index.json');
    const runFC = (args) => {
      const r = spawnSync(process.execPath, [FACT_CHECK, ...args], { encoding: 'utf8' });
      assert.equal(r.status, 0, `fact-check ${args.join(' ')} failed:\n${r.stdout}\n${r.stderr}`);
      return JSON.parse(r.stdout);
    };
    runFC(['ledger', 'init', upIdx, '--source-root', 'raw']);
    runFC([
      'ledger', 'register', upIdx,
      '--id', 'src-raw-survey',
      '--path', 'survey.csv',
      '--kind', 'workbook',
      '--role', '原始问卷',
      '--provenance', 'primary',
      '--coverage', 'sampled',
      '--read-scope', '华东样本',
      '--gap-scope', '华北未覆盖',
      '--reason', '区域抽样',
      '--impact', '全国外推受限',
      '--stamp',
    ]);
    // Even if report_path ends with .pdf, verified_analysis must NOT be overwritten into audit_companion!
    writeFileSync(join(analysisDir, 'report.pdf'), 'fake-pdf-report-content');
    writeFileSync(join(analysisDir, 'analysis-results.json'), JSON.stringify({ metrics: [{ id: 'm1', value: 42.7 }] }));
    writeFileSync(join(analysisDir, 'verified-analysis.json'), JSON.stringify({
      source_id: 'va-quanti-01',
      report_path: 'report.pdf',
      source_index: 'source-index.json',
      method: 'planners-quanti-box/v3',
      role: '定量分析产出',
      derived_from_sources: ['src-raw-survey'],
      analysis_artifacts: [{ path: 'analysis-results.json', role: 'results' }],
    }));

    const projectIdx = join(dir, 'source-index.json');
    mkdirSync(join(dir, 'docs'), { recursive: true });
    writeFileSync(join(dir, 'docs', 'brief.md'), '# Brief\n');
    runFC(['ledger', 'init', projectIdx, '--source-root', 'docs']);
    runFC([
      'ledger', 'register', projectIdx,
      '--id', 'src-brief',
      '--path', 'brief.md',
      '--kind', 'document',
      '--role', '项目简报',
      '--provenance', 'primary',
    ]);
    runFC(['ledger', 'import-analysis', projectIdx, '--from-analysis', analysisDir, '--stamp', '--strict-files']);

    // Simulate updated report.pdf content so prepare-audit-sources must re-register the verified_analysis entry via register-batch
    writeFileSync(join(analysisDir, 'report.pdf'), 'updated-pdf-report-content-v2');
    const prepRes = runPrepare(['--source-index', projectIdx]);
    assert.equal(prepRes.status, 0, prepRes.stdout + prepRes.stderr);

    const refreshed = JSON.parse(readFileSync(projectIdx, 'utf8'));
    const va = refreshed.sources.find((s) => s.source_id === 'va-quanti-01');
    assert.equal(va.audit_layer.mode, 'verified_analysis', 'verified_analysis mode must be preserved');
    assert.deepEqual(va.audit_layer.derived_from_sources, ['src-raw-survey']);
    assert.ok(Array.isArray(va.audit_layer.analysis_artifacts) && va.audit_layer.analysis_artifacts.length === 1);
    assert.ok(refreshed.blind_spots.some((b) => b.gap_scope === '华北未覆盖'));
    const valRes = runFC(['ledger', 'validate', projectIdx, '--strict-files']);
    assert.equal(valRes.valid, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

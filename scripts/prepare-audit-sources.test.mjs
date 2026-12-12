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
        contract_version: 'source-index/3.0.0',
        source_root: 'sources',
        sources: [{
          source_id: badId,
          origin: { path: 'a.md', sha256: null, bytes: 0 },
          kind: 'document',
          provenance: 'source',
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
      contract_version: 'source-index/3.0.0',
      source_root: 'sources',
      sources: [
        {
          source_id: 'src-ok',
          origin: { path: 'ok.md', sha256: null, bytes: 0 },
          kind: 'document',
          provenance: 'source',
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

    // 1b) 3.0.0 ledger with legacy 2.1.0 enum or non-verified_analysis verified_derived -> fail before touching disk
    for (const badProv of ['primary', 'secondary', 'press', 'summary', 'verified_derived', 'derived']) {
      const badEnumIndex = join(dir, `bad-enum-${badProv}.json`);
      const badEnumRaw = JSON.stringify({
        contract_version: 'source-index/3.0.0',
        source_root: 'sources',
        sources: [{
          source_id: 'src-bad-enum',
          origin: { path: 'ok.md', sha256: null, bytes: 0 },
          kind: 'document',
          provenance: badProv,
          role: '非法枚举',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
        }],
        blind_spots: [],
      }, null, 2);
      writeFileSync(badEnumIndex, badEnumRaw);
      const badEnumRes = runPrepare(['--source-index', badEnumIndex]);
      assert.notEqual(badEnumRes.status, 0, `3.0.0 must reject provenance=${badProv} on source_file`);
      assert.equal(readFileSync(badEnumIndex, 'utf8'), badEnumRaw);
    }

    // 2) partial source missing blind_spots -> stamp fails loudly (non-zero exit)!
    const unstampedIndex = join(dir, 'missing-blindspot.json');
    writeFileSync(unstampedIndex, JSON.stringify({
      contract_version: 'source-index/3.0.0',
      source_root: 'sources',
      sources: [{
        source_id: 'src-partial',
        origin: { path: 'partial.md', sha256: null, bytes: 0 },
        kind: 'document',
        provenance: 'source',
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
      contract_version: 'source-index/3.0.0',
      source_root: 'sources',
      sources: [
        {
          source_id: 'src-note',
          origin: { path: 'note.md', sha256: null, bytes: 0 },
          kind: 'document',
          provenance: 'source',
          role: '主文档',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
          notes: '-- leading-dashes-note',
        },
        {
          source_id: 'src-partial',
          origin: { path: 'partial.md', sha256: null, bytes: 0 },
          kind: 'document',
          provenance: 'source',
          role: '局部文档',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'partial', read_scope: '仅第 1 章', reason: '附录缺失', impact_if_incomplete: '分区域对比不完整', counts: null },
        },
        {
          source_id: 'src-mp4',
          origin: { path: 'video.mp4', sha256: sha256(mp4Bytes), bytes: mp4Bytes.length },
          kind: 'media',
          provenance: 'source',
          role: '视频',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
        },
        {
          source_id: 'src-excluded',
          origin: { path: 'does-not-exist-excluded.bin', sha256: null },
          kind: 'other',
          provenance: 'unverified_summary',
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
    assert.equal(updated.contract_version, 'source-index/3.0.0');
    assert.equal(updated.sources.find((s) => s.source_id === 'src-note').notes, '-- leading-dashes-note');
    assert.equal(updated.sources.find((s) => s.source_id === 'src-partial').coverage.read_scope, '仅第 1 章');
    assert.ok(updated.index_sha256, 'index_sha256 must be stamped');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('prepare-audit-sources.mjs strictly refuses mutating legacy source-index/2.1.0 ledgers with deprecated_provenance_enum diagnostic', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prep-legacy-210-reject-'));
  try {
    mkdirSync(join(dir, 'sources'), { recursive: true });
    writeFileSync(join(dir, 'sources', 'a.md'), '# Primary\n');
    writeFileSync(join(dir, 'sources', 'b.md'), '# Secondary\n');
    writeFileSync(join(dir, 'sources', 'c.md'), '# Press\n');
    writeFileSync(join(dir, 'sources', 'd.md'), '# Summary\n');

    const indexPath = join(dir, 'source-index.json');
    const rawLegacy = JSON.stringify({
      contract_version: 'source-index/2.1.0',
      source_root: 'sources',
      sources: [
        {
          source_id: 'src-a',
          origin: { path: 'a.md', sha256: null, bytes: 0 },
          kind: 'document',
          provenance: 'primary',
          role: '一手资料',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
        },
        {
          source_id: 'src-b',
          origin: { path: 'b.md', sha256: null, bytes: 0 },
          kind: 'document',
          provenance: 'secondary',
          role: '行业研报',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
        },
        {
          source_id: 'src-c',
          origin: { path: 'c.md', sha256: null, bytes: 0 },
          kind: 'document',
          provenance: 'press',
          role: '媒体报道',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
        },
        {
          source_id: 'src-d',
          origin: { path: 'd.md', sha256: null, bytes: 0 },
          kind: 'document',
          provenance: 'summary',
          role: '二手摘要',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
        },
      ],
      blind_spots: [],
    }, null, 2);
    writeFileSync(indexPath, rawLegacy);

    const res = runPrepare(['--source-index', indexPath]);
    assert.notEqual(res.status, 0, 'prepare-audit-sources MUST strictly refuse mutating legacy source-index/2.1.0');
    assert.equal(res.stderr.includes('WARN [deprecated_provenance_enum]'), false, 'must refuse upfront instead of emitting partial auto-migration warnings');
    assert.equal(res.stderr.includes('fact-check ledger register-batch 失败'), false, 'must refuse upfront before delegating to fact-check');
    assert.match(`${res.stdout}\n${res.stderr}`, /legacy_ledger_write_forbidden/);
    assert.match(`${res.stdout}\n${res.stderr}`, /deprecated_provenance_enum/);
    assert.match(`${res.stdout}\n${res.stderr}`, /source-index\/3\.0\.0/);
    assert.equal(readFileSync(indexPath, 'utf8'), rawLegacy, 'legacy 2.1.0 ledger MUST remain untouched on disk');
    assert.equal(existsSync(join(dir, 'audit-sources')), false, 'must not create audit-sources when refusing 2.1.0');

    // Even a 2.1.0 ledger with ALL already-hashed files (zero pending changes!) MUST still be refused upfront!
    const hashedLegacyPath = join(dir, 'source-index-hashed-210.json');
    const aBytes = readFileSync(join(dir, 'sources', 'a.md'));
    const rawHashedLegacy = JSON.stringify({
      contract_version: 'source-index/2.1.0',
      source_root: 'sources',
      sources: [{
        source_id: 'src-a',
        origin: { path: 'a.md', sha256: sha256(aBytes), bytes: aBytes.length },
        kind: 'document',
        provenance: 'source',
        role: '一手资料',
        audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
        coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
      }],
      blind_spots: [],
    }, null, 2);
    writeFileSync(hashedLegacyPath, rawHashedLegacy);
    const hashedRes = runPrepare(['--source-index', hashedLegacyPath]);
    assert.notEqual(hashedRes.status, 0, '2.1.0 ledger MUST be refused upfront without attempting partial migration');
    assert.equal(hashedRes.stderr.includes('WARN [deprecated_provenance_enum]'), false, 'must refuse instead of emitting auto-migration warning');
    assert.match(`${hashedRes.stdout}\n${hashedRes.stderr}`, /legacy_ledger_write_forbidden/);
    assert.equal(readFileSync(hashedLegacyPath, 'utf8'), rawHashedLegacy);

    // Even a 3.0.0 ledger with legacy enum hiding in audit_layer.upstream_provenance MUST be rejected upfront before touching disk
    const badUpstreamPath = join(dir, 'source-index-bad-upstream.json');
    const rawBadUpstream = JSON.stringify({
      contract_version: 'source-index/3.0.0',
      source_root: 'sources',
      sources: [{
        source_id: 'va-bad-up',
        origin: { path: 'a.md', sha256: null, bytes: 0 },
        kind: 'document',
        provenance: 'verified_derived',
        role: '分析产出',
        audit_layer: {
          mode: 'verified_analysis',
          path: null,
          sha256: null,
          derived_from_sha256: null,
          snapshot_sha256: null,
          method: 'test/v1',
          anchor_marks: null,
          derived_from_sources: ['src-raw'],
          analysis_artifacts: [{ path: 'sources/a.md', role: 'results' }],
          upstream_provenance: ['primary'],
        },
        coverage: { status: 'full', read_scope: null, reason: null, impact_if_incomplete: null, counts: null },
      }],
      blind_spots: [],
    }, null, 2);
    writeFileSync(badUpstreamPath, rawBadUpstream);
    const badUpRes = runPrepare(['--source-index', badUpstreamPath]);
    assert.notEqual(badUpRes.status, 0, 'legacy enum in audit_layer.upstream_provenance MUST be rejected');
    assert.match(`${badUpRes.stdout}\n${badUpRes.stderr}`, /legacy_ledger_write_forbidden/);
    assert.match(`${badUpRes.stdout}\n${badUpRes.stderr}`, /deprecated_provenance_enum/);
    assert.equal(readFileSync(badUpstreamPath, 'utf8'), rawBadUpstream);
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
      '--provenance', 'source',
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
      '--provenance', 'source',
    ]);
    runFC(['ledger', 'import-analysis', projectIdx, '--from-analysis', analysisDir, '--stamp', '--strict-files']);

    // Simulate updated report.pdf content so prepare-audit-sources must re-register the verified_analysis entry via register-batch
    writeFileSync(join(analysisDir, 'report.pdf'), 'updated-pdf-report-content-v2');
    const prepRes = runPrepare(['--source-index', projectIdx]);
    assert.equal(prepRes.status, 0, prepRes.stdout + prepRes.stderr);

    const refreshed = JSON.parse(readFileSync(projectIdx, 'utf8'));
    assert.equal(refreshed.contract_version, 'source-index/3.0.0');
    const va = refreshed.sources.find((s) => s.source_id === 'va-quanti-01');
    assert.equal(va.provenance, 'verified_derived', 'verified_analysis provenance must remain verified_derived');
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

test('prepare-audit-sources.mjs recomputes SHA-256 on same-byte text/table edits and --force, and reports only unrecorded needs_blind_spots', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prep-samebyte-blindspots-'));
  try {
    mkdirSync(join(dir, 'sources'), { recursive: true });
    const mdPath = join(dir, 'sources', 'metrics.md');
    const csvPath = join(dir, 'sources', 'table.csv');
    const binPath = join(dir, 'sources', 'clip.mp4');
    const partialOkPath = join(dir, 'sources', 'partial-ok.md');
    const partialMissingPath = join(dir, 'sources', 'partial-missing.md');

    writeFileSync(mdPath, '核心留存率 65%\n');
    writeFileSync(csvPath, 'metric,val\nretention,65\n');
    writeFileSync(binPath, 'AAAA_1234_MP4');
    writeFileSync(partialOkPath, '# Partial With Blind Spot\n');

    const indexPath = join(dir, 'source-index.json');
    const runFC = (args) => {
      const r = spawnSync(process.execPath, [FACT_CHECK, ...args], { encoding: 'utf8' });
      assert.equal(r.status, 0, `fact-check ${args.join(' ')} failed:\n${r.stdout}\n${r.stderr}`);
      return JSON.parse(r.stdout);
    };

    runFC(['ledger', 'init', indexPath, '--source-root', 'sources']);
    runFC(['ledger', 'register', indexPath, '--id', 'src-md', '--path', 'metrics.md', '--kind', 'document', '--role', '主文档', '--provenance', 'source']);
    runFC(['ledger', 'register', indexPath, '--id', 'src-csv', '--path', 'table.csv', '--kind', 'workbook', '--role', '数据底表', '--provenance', 'source']);
    runFC(['ledger', 'register', indexPath, '--id', 'src-bin', '--path', 'clip.mp4', '--kind', 'media', '--role', '媒体片段', '--provenance', 'source']);
    runFC([
      'ledger', 'register', indexPath,
      '--id', 'src-partial-ok',
      '--path', 'partial-ok.md',
      '--kind', 'document',
      '--role', '局部已登记盲区',
      '--provenance', 'source',
      '--coverage', 'partial',
      '--read-scope', '第 1 章',
      '--gap-scope', '第 2 章未读',
      '--reason', '分批阅读',
      '--impact', '第二章边界待核',
      '--stamp',
    ]);

    const oldMdSha = sha256(readFileSync(mdPath));
    const oldCsvSha = sha256(readFileSync(csvPath));

    // Same-byte-length edits to text (.md) and table (.csv) files!
    writeFileSync(mdPath, '核心留存率 85%\n');
    writeFileSync(csvPath, 'metric,val\nretention,85\n');
    assert.equal(readFileSync(mdPath).length, Buffer.from('核心留存率 65%\n').length);
    assert.equal(readFileSync(csvPath).length, Buffer.from('metric,val\nretention,65\n').length);

    const res1 = runPrepare(['--source-index', indexPath]);
    assert.equal(res1.status, 0, res1.stdout + res1.stderr);
    const out1 = JSON.parse(res1.stdout);
    assert.equal(out1.changed, true, 'same-byte text/table edits MUST trigger hash refresh');
    assert.deepEqual(out1.needs_blind_spots, [], 'src-partial-ok already has blind_spots recorded so needs_blind_spots must be []');

    const updated1 = JSON.parse(readFileSync(indexPath, 'utf8'));
    assert.notEqual(updated1.sources.find((s) => s.source_id === 'src-md').origin.sha256, oldMdSha);
    assert.equal(updated1.sources.find((s) => s.source_id === 'src-md').origin.sha256, sha256(readFileSync(mdPath)));
    assert.notEqual(updated1.sources.find((s) => s.source_id === 'src-csv').origin.sha256, oldCsvSha);
    assert.equal(updated1.sources.find((s) => s.source_id === 'src-csv').origin.sha256, sha256(readFileSync(csvPath)));
    assert.equal(runFC(['ledger', 'validate', indexPath, '--strict-files']).valid, true);

    // Same-byte-length edit to binary media file refreshed with --force
    const oldBinSha = sha256(readFileSync(binPath));
    writeFileSync(binPath, 'BBBB_5678_MP4');
    assert.equal(readFileSync(binPath).length, Buffer.from('AAAA_1234_MP4').length);
    const resForce = runPrepare(['--source-index', indexPath, '--force']);
    assert.equal(resForce.status, 0, resForce.stdout + resForce.stderr);
    const updatedForce = JSON.parse(readFileSync(indexPath, 'utf8'));
    assert.notEqual(updatedForce.sources.find((s) => s.source_id === 'src-bin').origin.sha256, oldBinSha);
    assert.equal(updatedForce.sources.find((s) => s.source_id === 'src-bin').origin.sha256, sha256(readFileSync(binPath)));

    // Already-hashed partial source WITHOUT blind_spots entry is reported in needs_blind_spots
    const pmBytes = Buffer.from('# Partial Missing Blind Spot\n');
    writeFileSync(partialMissingPath, pmBytes);
    const unstampedWithUnrecorded = JSON.parse(readFileSync(indexPath, 'utf8'));
    unstampedWithUnrecorded.sources.push({
      source_id: 'src-partial-missing',
      origin: { path: 'partial-missing.md', sha256: sha256(pmBytes), bytes: pmBytes.length },
      kind: 'document',
      provenance: 'source',
      role: '尚未登记盲区的局部材料',
      audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
      coverage: { status: 'partial', read_scope: '仅摘要节', reason: '节选', impact_if_incomplete: '其余章节未核', counts: null },
    });
    writeFileSync(indexPath, JSON.stringify(unstampedWithUnrecorded, null, 2));

    const resNeeds = runPrepare(['--source-index', indexPath]);
    assert.equal(resNeeds.status, 0, resNeeds.stdout + resNeeds.stderr);
    const outNeeds = JSON.parse(resNeeds.stdout);
    assert.deepEqual(outNeeds.needs_blind_spots, ['src-partial-missing']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

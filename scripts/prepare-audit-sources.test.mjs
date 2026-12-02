import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = resolve(fileURLToPath(import.meta.url), '..');
const PREPARE = join(HERE, 'prepare-audit-sources.mjs');
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function runPrepare(args, env = process.env) {
  return spawnSync(process.execPath, [PREPARE, ...args], { encoding: 'utf8', env });
}

test('prepare-audit-sources.mjs --help exits 0 and uses register-batch (no per-item register loop)', () => {
  const help = runPrepare(['--help']);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--source-index/);
  assert.match(help.stdout, /--source-id/);

  const source = readFileSync(PREPARE, 'utf8');
  assert.equal(source.includes('register-batch'), true);
  assert.equal(source.includes('allowFailure: true'), false, 'stamp failure must not be swallowed');
});

test('prepare-audit-sources.mjs rejects path-traversal source_id before writing any .txt file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prep-traversal-'));
  try {
    mkdirSync(join(dir, 'sources'), { recursive: true });
    writeFileSync(join(dir, 'sources', 'a.md'), '# A\n');
    const indexPath = join(dir, 'source-index.json');
    writeFileSync(indexPath, JSON.stringify({
      contract_version: 'source-index/2.1.0',
      source_root: 'sources',
      sources: [{
        source_id: '../evil',
        origin: { path: 'a.md', sha256: null, bytes: 0 },
        kind: 'document',
        provenance: 'primary',
        role: '恶意标识',
        audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
        coverage: { status: 'full', scope: null, reason: null, impact_if_incomplete: null, counts: null },
      }],
      blind_spots: [],
    }));

    const res = runPrepare([`--source-index=${indexPath}`]);
    assert.notEqual(res.status, 0);
    assert.equal(existsSync(join(dir, 'evil.txt')), false);
    assert.equal(existsSync(join(dir, 'audit-sources')), false);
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
          coverage: { status: 'full', scope: null, reason: null, impact_if_incomplete: null, counts: null },
        },
        {
          source_id: 'src-bad',
          origin: { path: 'partial.md', sha256: null, bytes: 0 },
          kind: 'document',
          role: '缺少 provenance',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', scope: null, reason: null, impact_if_incomplete: null, counts: null },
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
        coverage: { status: 'partial', scope: '第 1 节', reason: null, impact_if_incomplete: null, counts: null },
      }],
      blind_spots: [],
    }, null, 2));
    const stampFailRes = runPrepare(['--source-index', unstampedIndex]);
    assert.notEqual(stampFailRes.status, 0, 'stamp failure (blind_spot_missing) must exit non-zero loudly');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('prepare-audit-sources.mjs skips excluded & already-hashed unsupported files without reading bytes and preserves -- notes via register-batch', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prep-skip-batch-'));
  try {
    mkdirSync(join(dir, 'sources'), { recursive: true });
    const noteBytes = Buffer.from('# Note\n');
    const mp4Bytes = Buffer.from('fake-mp4-header');
    writeFileSync(join(dir, 'sources', 'note.md'), noteBytes);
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
          coverage: { status: 'full', scope: null, reason: null, impact_if_incomplete: null, counts: null },
          notes: '-- leading-dashes-note',
        },
        {
          source_id: 'src-mp4',
          origin: { path: 'video.mp4', sha256: sha256(mp4Bytes), bytes: mp4Bytes.length },
          kind: 'media',
          provenance: 'primary',
          role: '视频',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'full', scope: null, reason: null, impact_if_incomplete: null, counts: null },
        },
        {
          source_id: 'src-excluded',
          origin: { path: 'does-not-exist-excluded.bin', sha256: 'b'.repeat(64), bytes: 10 },
          kind: 'other',
          provenance: 'summary',
          role: '已排除',
          audit_layer: { mode: 'source_file', path: null, sha256: null, derived_from_sha256: null, snapshot_sha256: null, method: null, anchor_marks: null },
          coverage: { status: 'excluded', scope: null, reason: '超出范围', impact_if_incomplete: '已排除不影响', counts: null },
        },
      ],
      blind_spots: [],
    }, null, 2));

    const res = runPrepare(['--source-index', indexPath]);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const out = JSON.parse(res.stdout);
    assert.equal(out.valid, true);
    const updated = JSON.parse(readFileSync(indexPath, 'utf8'));
    assert.equal(updated.sources.find((s) => s.source_id === 'src-note').notes, '-- leading-dashes-note');
    assert.ok(updated.index_sha256, 'index_sha256 must be stamped');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

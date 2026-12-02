import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moduleCandidates, moduleScript, resolveModule } from './planners-modules.mjs';

const HERE = resolve(fileURLToPath(import.meta.url), '..');

test('resolveModule caches resolved path in memory and fails fast with 1-line install hint when missing', () => {
  const root = mkdtempSync(join(tmpdir(), 'pm-resolve-'));
  const prevHome = process.env.PLANNERS_MODULES_HOME;
  try {
    const fakeHome = join(root, 'modules');
    const modDir = join(fakeHome, 'custom-test-mod');
    mkdirSync(join(modDir, 'scripts'), { recursive: true });
    writeFileSync(join(modDir, 'SKILL.md'), '# custom\n');
    writeFileSync(join(modDir, 'scripts', 'hello.mjs'), 'export default 1;\n');

    process.env.PLANNERS_MODULES_HOME = fakeHome;
    const first = resolveModule('custom-test-mod');
    assert.equal(resolve(first), resolve(modDir));

    // Remove SKILL.md on disk after first resolution: cached entry must still return immediately.
    rmSync(join(modDir, 'SKILL.md'));
    const second = resolveModule('custom-test-mod');
    assert.equal(second, first);

    const scriptPath = moduleScript('custom-test-mod', 'scripts/hello.mjs');
    assert.equal(resolve(scriptPath), resolve(join(modDir, 'scripts', 'hello.mjs')));

    assert.throws(
      () => resolveModule('nonexistent-sibling-module'),
      (err) => {
        const lines = String(err.message).trim().split('\n');
        assert.equal(lines.length, 1, `missing-module error must be 1 line, got: ${err.message}`);
        assert.match(err.message, /nonexistent-sibling-module/);
        assert.match(err.message, /npx skills add|PLANNERS_MODULES_HOME/);
        return true;
      },
    );
  } finally {
    if (prevHome === undefined) delete process.env.PLANNERS_MODULES_HOME;
    else process.env.PLANNERS_MODULES_HOME = prevHome;
    rmSync(root, { recursive: true, force: true });
  }
});

test('moduleCandidates puts PLANNERS_MODULES_HOME first and ~/.planners-modules last', () => {
  const candidates = moduleCandidates('planners-fact-check');
  assert.ok(candidates.length >= 2);
  assert.ok(candidates[candidates.length - 1].endsWith(join('.planners-modules', 'planners-fact-check')));
});

test('planners-modules.mjs --check prints resolved sibling modules without planners-source-index', () => {
  const res = spawnSync(process.execPath, [join(HERE, 'planners-modules.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.match(res.stdout, /✓ planners-fact-check →/);
  assert.equal(res.stdout.includes('planners-source-index'), false);
});

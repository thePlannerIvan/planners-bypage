import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moduleCandidates, moduleScript, resolveModule } from './planners-modules.mjs';

const HERE = resolve(fileURLToPath(import.meta.url), '..');
const RESOLVER_PATH = join(HERE, 'planners-modules.mjs');

test('resolveModule caches resolved path in memory and fails fast with 1-line install hint when missing', () => {
  const root = mkdtempSync(join(tmpdir(), 'pm-resolve-'));
  const prevHome = process.env.PLANNERS_MODULES_HOME;
  try {
    const fakeHome = join(root, 'modules');
    const emptyUserHome = join(root, 'empty-home');
    mkdirSync(emptyUserHome, { recursive: true });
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
      () => resolveModule('nonexistent-sibling-module', { startDir: join(root, 'a', 'b'), env: { HOME: emptyUserHome } }),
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

test('moduleCandidates includes PLANNERS_MODULES_HOME, ~/.planners-modules, and all 4 standard runtime skill roots', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pm-runtime-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fakeUserHome = join(root, 'user-home');
  const candidates = moduleCandidates('planners-fact-check', {
    startDir: join(root, 'isolated', 'scripts', 'lib'),
    env: { PLANNERS_MODULES_HOME: join(root, 'custom-home'), HOME: fakeUserHome },
  });
  assert.equal(candidates[0], join(root, 'custom-home', 'planners-fact-check'));
  for (const suffix of [
    join('.planners-modules', 'planners-fact-check'),
    join('.agents', 'skills', 'planners-fact-check'),
    join('.codex', 'skills', 'planners-fact-check'),
    join('.claude', 'skills', 'planners-fact-check'),
    join('.gemini', 'config', 'skills', 'planners-fact-check'),
  ]) {
    assert.ok(candidates.some((c) => c.endsWith(suffix)), `missing candidate ending with ${suffix}`);
  }

  // Resolves from ~/.gemini/config/skills fallback when higher-priority dirs are absent
  const geminiMod = join(fakeUserHome, '.gemini', 'config', 'skills', 'gemini-fallback-mod');
  mkdirSync(geminiMod, { recursive: true });
  writeFileSync(join(geminiMod, 'SKILL.md'), '---\nname: gemini-fallback-mod\n---\n');
  const resolved = resolveModule('gemini-fallback-mod', {
    startDir: join(root, 'isolated', 'scripts', 'lib'),
    env: { HOME: fakeUserHome },
  });
  assert.equal(resolved, geminiMod);
});

test('planners-modules.mjs --help exits 0 and --check works directly and via symlink with zero git clone', (t) => {
  const help = spawnSync(process.execPath, [RESOLVER_PATH, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--check/);

  const res = spawnSync(process.execPath, [RESOLVER_PATH, '--check'], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.match(res.stdout, /✓ planners-note →/);
  assert.match(res.stdout, /✓ planners-fact-check →/);
  assert.equal(res.stdout.includes('planners-review-core'), false, '--check must not require or print retired planners-review-core');
  assert.equal(res.stdout.includes('planners-source-index'), false);

  const linkDir = mkdtempSync(join(tmpdir(), 'pm-symlink-'));
  t.after(() => rmSync(linkDir, { recursive: true, force: true }));
  const symlinkPath = join(linkDir, 'planners-modules-link.mjs');
  symlinkSync(RESOLVER_PATH, symlinkPath);
  const symRes = spawnSync(process.execPath, [symlinkPath, '--check'], { encoding: 'utf8' });
  assert.equal(symRes.status, 0, symRes.stderr || symRes.stdout);
  assert.match(symRes.stdout, /✓ planners-note →/);
  assert.match(symRes.stdout, /✓ planners-fact-check →/, 'symlinked --check must still execute and print resolution');
  assert.equal(symRes.stdout.includes('planners-review-core'), false);

  const source = readFileSync(RESOLVER_PATH, 'utf8');
  assert.equal(source.includes('git clone'), false);
});

test('planners-modules.mjs --check requires only planners-note and planners-fact-check, treats planners-methods as optional, and omits planners-review-core', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pm-check-isolated-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const modulesHome = join(root, 'modules-home');
  const emptyInstall = join(root, 'empty-install');
  const emptyHome = join(root, 'empty-home');
  const isolatedAdapter = join(root, 'skill', 'scripts', 'lib', 'planners-modules.mjs');
  mkdirSync(modulesHome, { recursive: true });
  mkdirSync(emptyInstall, { recursive: true });
  mkdirSync(emptyHome, { recursive: true });
  mkdirSync(join(root, 'skill', 'scripts', 'lib'), { recursive: true });
  copyFileSync(RESOLVER_PATH, isolatedAdapter);

  const runIsolated = () => spawnSync(process.execPath, [isolatedAdapter, '--check'], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      HOME: emptyHome,
      USERPROFILE: emptyHome,
      PLANNERS_MODULES_HOME: modulesHome,
      PLANNERS_MODULES_INSTALL_DIR: emptyInstall,
    },
  });

  // Missing both required modules -> exit 1
  const missingBoth = runIsolated();
  assert.equal(missingBoth.status, 1);
  assert.match(missingBoth.stdout, /✗ planners-note：/);
  assert.match(missingBoth.stdout, /✗ planners-fact-check：/);
  assert.equal(missingBoth.stdout.includes('planners-review-core'), false);

  // Present only planners-note and planners-fact-check (no planners-review-core, no planners-methods) -> exit 0
  for (const mod of ['planners-note', 'planners-fact-check']) {
    mkdirSync(join(modulesHome, mod), { recursive: true });
    writeFileSync(join(modulesHome, mod, 'SKILL.md'), `# ${mod}\n`);
  }
  const reqOnly = runIsolated();
  assert.equal(reqOnly.status, 0, reqOnly.stderr || reqOnly.stdout);
  assert.match(reqOnly.stdout, /✓ planners-note →/);
  assert.match(reqOnly.stdout, /✓ planners-fact-check →/);
  assert.match(reqOnly.stdout, /- planners-methods（可选增强，未安装；按需跳过）/);
  assert.equal(reqOnly.stdout.includes('planners-review-core'), false);

  // Adding optional planners-methods -> reports optional module resolved
  mkdirSync(join(modulesHome, 'planners-methods'), { recursive: true });
  writeFileSync(join(modulesHome, 'planners-methods', 'SKILL.md'), '# planners-methods\n');
  const withOpt = runIsolated();
  assert.equal(withOpt.status, 0, withOpt.stderr || withOpt.stdout);
  assert.match(withOpt.stdout, /✓ planners-methods（可选增强）→/);
  assert.equal(withOpt.stdout.includes('planners-review-core'), false);
});

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMarkdownOutline } from './lib/markdown-outline.mjs';

const HERE = resolve(fileURLToPath(import.meta.url), '..');
const IMPORTER = join(HERE, 'import-storyline-doc.mjs');
const CHECK = join(HERE, 'check.mjs');

function runImporter(args, env = process.env) {
  return spawnSync(process.execPath, [IMPORTER, ...args], { encoding: 'utf8', env });
}

test('import-storyline-doc.mjs has zero spawnSync and zero planners-note dependency', () => {
  const source = readFileSync(IMPORTER, 'utf8');
  assert.equal(source.includes('spawnSync'), false);
  assert.equal(source.includes('planners-doc-workbench'), false);
  assert.equal(source.includes('planners-note'), false);
});

test('import-storyline-doc.mjs runs full storyline validation in-process first (rejects missing supports)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'import-full-val-'));
  try {
    const storyline = join(dir, 'storyline.md');
    const output = join(dir, 'by-page.md');
    writeFileSync(storyline, [
      '---',
      'contract: planners-doc/2',
      'doc: storyline',
      'project: 缺失支撑反例',
      '---',
      '',
      '# 一、章',
      '',
      '## 页一',
      '',
      '主张：这一页有主张但没有列表支撑。',
      '',
      '> 来源：调研 P01（2026-11）。',
    ].join('\n'));

    const res = runImporter(['--storyline', storyline, '--output', output]);
    assert.notEqual(res.status, 0, 'missing supports in storyline must fail full validation');
    assert.equal(existsSync(output), false);
    assert.equal(existsSync(`${output}.candidate`), false, '.candidate must not be left on disk');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('import-storyline-doc.mjs escapes claim text starting with #, -, ---, > and round-trips quoted project', () => {
  const dir = mkdtempSync(join(tmpdir(), 'import-escape-'));
  try {
    const storyline = join(dir, 'storyline.md');
    const output = join(dir, 'by-page.md');
    writeFileSync(storyline, [
      '---',
      'contract: planners-doc/2',
      'doc: storyline',
      'project: \'Brand \'\'Alpha\'\': "Beta" \\ 2026\'',
      '---',
      '',
      '# 一、特殊主张测试',
      '',
      '## 主张以井号开头',
      '',
      '主张：# 1 品牌不能直接写未转义井号',
      '',
      '- 支撑一',
      '',
      '> 来源：调研 P01（2026-11）。',
      '',
      '## 主张以横线开头',
      '',
      '主张：---',
      '',
      '- 支撑二',
      '',
      '> 来源：调研 P02（2026-11）。',
      '',
      '## 主张以列表和引用开头',
      '',
      '主张：- 假列表开头主张',
      '',
      '- 支撑三',
      '',
      '> 来源：调研 P03（2026-11）。',
      '',
      '## 主张以引用开头',
      '',
      '主张：> 假引用开头主张',
      '',
      '- 支撑四',
      '',
      '> 来源：调研 P04（2026-11）。',
    ].join('\n'));

    const res = runImporter(['--storyline', storyline, '--output', output]);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const json = JSON.parse(res.stdout);
    assert.equal(json.valid, true);
    assert.equal(json.pages, 4);
    assert.equal(json.project, 'Brand \'Alpha\': "Beta" \\ 2026');

    const checkRes = spawnSync(process.execPath, [CHECK, output], { encoding: 'utf8' });
    assert.equal(checkRes.status, 0, checkRes.stdout + checkRes.stderr);
    const checked = JSON.parse(checkRes.stdout);
    assert.equal(checked.checked.pages, 4, 'escaped claim must never split pages');
    assert.equal(checked.checked.project, 'Brand \'Alpha\': "Beta" \\ 2026');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('import-storyline-doc.mjs preserves duplicate-title chapters, empty chapters, and non-first images/tables', () => {
  const dir = mkdtempSync(join(tmpdir(), 'import-chapters-media-'));
  try {
    mkdirSync(join(dir, 'assets'), { recursive: true });
    writeFileSync(join(dir, 'assets', 'img1.png'), 'png1');
    writeFileSync(join(dir, 'assets', 'img2.png'), 'png2');

    const storyline = join(dir, 'storyline.md');
    const output = join(dir, 'by-page.md');
    writeFileSync(storyline, [
      '---',
      'contract: planners-doc/2',
      'doc: storyline',
      'project: 章节与多图多表保留',
      '---',
      '',
      '# 重复章节',
      '',
      '## 第一章第一页',
      '',
      '主张：包含多张图与多张表。',
      '',
      '- 支撑一',
      '',
      '![图一](assets/img1.png)',
      '',
      '| 表一A | 表一B |',
      '|---|---|',
      '| 1 | 2 |',
      '',
      '![图二](assets/img2.png)',
      '',
      '| 表二A | 表二B |',
      '|---|---|',
      '| 3 | 4 |',
      '',
      '> 来源：调研 P01（2026-11）。',
      '',
      '# 空章节占位',
      '',
      '# 重复章节',
      '',
      '## 同名第二章的页',
      '',
      '主张：同名章节不得被静默合并。',
      '',
      '- 支撑二',
      '',
      '> 来源：调研 P02（2026-11）。',
      '',
      '# 相邻同名',
      '',
      '## 相邻页一',
      '',
      '主张：紧邻的第一个同名章节。',
      '',
      '- 支撑三',
      '',
      '> 来源：调研 P03（2026-11）。',
      '',
      '# 相邻同名',
      '',
      '## 相邻页二',
      '',
      '主张：紧邻的第二个同名章节不得合并。',
      '',
      '- 支撑四',
      '',
      '> 来源：调研 P04（2026-11）。',
    ].join('\n'));

    const res = runImporter(['--storyline', storyline, '--output', output]);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const json = JSON.parse(res.stdout);
    assert.equal(json.chapters, 5, `expected 5 chapters, got ${json.chapters}`);
    assert.equal(json.pages, 4);

    const parsed = parseMarkdownOutline(readFileSync(output, 'utf8'), { checkImages: false });
    assert.equal(parsed.chapters.length, 5, 'duplicate-title, adjacent same-title, and empty chapters must all be preserved');
    assert.equal(parsed.chapters[0].title, '重复章节');
    assert.equal(parsed.chapters[0].pages.length, 1);
    assert.equal(parsed.chapters[1].title, '空章节占位');
    assert.equal(parsed.chapters[1].pages.length, 0);
    assert.equal(parsed.chapters[2].title, '重复章节');
    assert.equal(parsed.chapters[2].pages.length, 1);
    assert.equal(parsed.chapters[3].title, '相邻同名');
    assert.equal(parsed.chapters[3].pages.length, 1);
    assert.equal(parsed.chapters[4].title, '相邻同名');
    assert.equal(parsed.chapters[4].pages.length, 1);

    const outText = readFileSync(output, 'utf8');
    assert.equal(outText.includes('![图一](assets/img1.png)'), true);
    assert.equal(outText.includes('![图二](assets/img2.png)'), true);
    assert.equal(outText.includes('| 表一A | 表一B |'), true);
    assert.equal(outText.includes('| 表二A | 表二B |'), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('import-storyline-doc.mjs removes .candidate temp file on error', () => {
  const dir = mkdtempSync(join(tmpdir(), 'import-cleanup-'));
  try {
    const storyline = join(dir, 'storyline.md');
    const output = join(dir, 'by-page.md');
    writeFileSync(storyline, [
      '---',
      'contract: planners-doc/2',
      'doc: storyline',
      'project: 清理临时文件',
      '---',
      '',
      '# 一、章',
      '',
      '## 缺少主线主张的页',
      '',
      '- 仅有支撑没有主张',
    ].join('\n'));

    const res = runImporter(['--storyline', storyline, '--output', output]);
    assert.notEqual(res.status, 0);
    assert.equal(existsSync(`${output}.candidate`), false, '.candidate temp file must be removed on error');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('import-storyline-doc.mjs supports README positional usage (defaulting output to sibling by-page.md) and rejects unknown flags on stderr', () => {
  const dir = mkdtempSync(join(tmpdir(), 'import-cli-contract-'));
  try {
    const plannersDir = join(dir, '.planners');
    mkdirSync(plannersDir, { recursive: true });
    const storyline = join(plannersDir, 'storyline.md');
    writeFileSync(storyline, [
      '---',
      'contract: planners-doc/2',
      'doc: storyline',
      'project: CLI 参数契约对齐',
      '---',
      '',
      '# 一、核心章',
      '',
      '## 核心页',
      '',
      '主张：位置参数与显式开关用法一致。',
      '',
      '- 支撑一',
      '',
      '> 来源：调研报告 P01（2026-11）。',
    ].join('\n'));

    // 1) Unknown --* or -* flags must exit non-zero (2) with stderr diagnostic and zero stdout
    for (const badArgs of [
      ['--storyline', storyline, '--output', join(plannersDir, 'never.md'), '--bogus'],
      ['--unknown=1', storyline],
      ['-x', storyline],
      [storyline, '--storyline', storyline],
    ]) {
      const bad = runImporter(badArgs);
      assert.equal(bad.status, 2, `args ${JSON.stringify(badArgs)} must exit 2, got ${bad.status}`);
      assert.equal(bad.stdout, '', `args ${JSON.stringify(badArgs)} must NOT write to stdout`);
      assert.notEqual(bad.stderr.trim(), '', `args ${JSON.stringify(badArgs)} must emit stderr diagnostic`);
    }
    assert.equal(existsSync(join(plannersDir, 'never.md')), false);

    // 2) Single positional arg (as shown in README.md) defaults output to sibling by-page.md
    const posRes = runImporter([storyline]);
    assert.equal(posRes.status, 0, posRes.stdout + posRes.stderr);
    const defaultByPage = join(plannersDir, 'by-page.md');
    assert.equal(existsSync(defaultByPage), true, 'default sibling by-page.md must be created');
    const posJson = JSON.parse(posRes.stdout);
    assert.equal(posJson.output, defaultByPage);
    assert.equal(posJson.valid, true);

    // 3) Two positional args (<storyline.md> <output.md>) also supported cleanly
    const customOut = join(dir, 'custom-by-page.md');
    const twoPosRes = runImporter([storyline, customOut]);
    assert.equal(twoPosRes.status, 0, twoPosRes.stdout + twoPosRes.stderr);
    assert.equal(existsSync(customOut), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// 验证增量合并只更新目标行，并能识别主规范冲突和缺失的修改对象。

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { mergeSpec, mergeUnit, staleDelta } from './merge-unit-spec.mjs';

const base = '# 服务\n\n## 1. 状态\n\n| ID | 值 |\n|---|---|\n| A | 原文 |\n| B | 保留 |\n';
const delta = '# 服务（增量）\n\n## 1. 状态\n\n| 变更 | ID | 值 |\n|---|---|---|\n| 修改 | A | 当前 |\n';

test('更新指定行，保留同表其他约束', () => {
  const result = mergeSpec(base, delta);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.match(result.md, /当前/);
  assert.match(result.md, /保留/);
  assert.doesNotMatch(result.md, /原文/);
});

test('主规范中同一行被另一变更修改后须重新核对', () => {
  const doc = (md) => ({ md, html: null });
  assert.deepEqual(staleDelta(doc(base), doc(base.replace('保留', '其他')), doc(delta)), []);
  const conflicts = staleDelta(doc(base), doc(base.replace('原文', '冲突')), doc(delta));
  assert.deepEqual(conflicts.map((c) => c.code), ['DELTA_STALE']);
});

test('找不到修改对象时禁止把修改当成新增', () => {
  const result = mergeSpec(base, delta.replace(' A ', ' C '));
  assert.equal(result.ok, false);
  assert.ok(result.errors.length);
});

test('自定义原型目录与同名 HTML 均按画面合并，并保留其他活跃增量的冲突提示', async t => {
  const root = mkdtempSync(path.join(tmpdir(), 'view-index-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const unitDir = path.join(root, 'changes/edit/units/demo-view-home');
  const other = path.join(root, 'changes/other/units/demo-view-home');
  const outPath = path.join(root, 'specs/home.md');
  for (const dir of [unitDir, other, path.join(root, 'specs/art')]) mkdirSync(dir, { recursive: true });
  const changes = delta.replace('1. 状态', '3.2 状态画面');
  writeFileSync(path.join(unitDir, 'spec.md'), changes);
  writeFileSync(path.join(other, 'spec.md'), changes.replace('当前', '另一版本'));
  writeFileSync(path.join(unitDir, 'prototype.html'), '<section data-scene="A">当前</section>');
  for (const file of ['home.html', 'art/preview.html']) {
    const protoOutPath = path.join(root, 'specs', file);
    const link = file === 'home.html' ? '—' : '[原型](art/preview.html)';
    writeFileSync(path.join(root, 'specs/index.md'), '| 单元 ID | 主规范 | 原型 |\n|---|---|---|\n| demo-view-home | [首页](home.md) | ' + link + ' |');
    writeFileSync(outPath, base.replace('服务', 'demo-view-home').replace('1. 状态', '3.2 状态画面'));
    writeFileSync(protoOutPath, '<main id="scenes"><section data-scene="B">保留 ' + file + '</section></main>');
    const result = await mergeUnit({ unitDir, outPath, protoOutPath });
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.deepEqual(result.staleDeltas.map(item => item.change), ['other']);
    const html = readFileSync(protoOutPath, 'utf8');
    assert.match(html, /当前/);
    assert.ok(html.includes('保留 ' + file));
  }
});

test('增量单元身份必须与目录和索引一致', async t => {
  const root = mkdtempSync(path.join(tmpdir(), 'unit-id-check-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const unitDir = path.join(root, 'changes/edit/units/demo-module-target');
  const target = path.join(root, 'specs/target.md');
  mkdirSync(unitDir, { recursive: true });
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, '# 目标 (demo-module-target)\n\n## 1. 状态\n\n| ID | 值 |\n|---|---|\n| A | 原 |');
  writeFileSync(path.join(root, 'specs/index.md'), '| 单元 ID | 类型 | 主规范 |\n|---|---|---|\n| demo-module-target | module | [目标](target.md) |');
  const spec = path.join(unitDir, 'spec.md');
  const delta = '# 目标 (demo-module-target)（增量）\n\n## 1. 状态\n\n| 变更 | ID | 值 |\n|---|---|---|\n| 修改 | A | 新 |';
  writeFileSync(spec, delta);
  assert.equal((await mergeUnit({ unitDir, outPath: target })).written, true);
  assert.equal(readFileSync(target, 'utf8').includes('新'), true);
  writeFileSync(spec, delta.replace('demo-module-target', 'demo-module-other'));
  const mismatch = await mergeUnit({ unitDir, outPath: target });
  assert.equal(mismatch.errors[0].code, 'UNIT_ID_MISMATCH');

  writeFileSync(spec, delta);
  writeFileSync(path.join(root, 'specs/index.md'), '| 单元 ID | 类型 | 主规范 |\n|---|---|---|\n| demo-module-target | view | [目标](target.md) |');
  const typeConflict = await mergeUnit({ unitDir, outPath: target });
  assert.equal(typeConflict.errors[0].code, 'UNIT_TYPE_CONFLICT');
});

test('归档接续重新核对索引，损坏链接返回结构化错误', async t => {
  const root = mkdtempSync(path.join(tmpdir(), 'archive-index-resume-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const archive = path.join(root, 'changes/archive/2026-01-01-demo');
  const unitDir = path.join(archive, 'units/demo-module-resume');
  const target = path.join(root, 'specs/resume.md');
  mkdirSync(unitDir, { recursive: true });
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(path.join(unitDir, 'spec.md'), '# Resume (demo-module-resume)（增量）\n\n## 1. 状态\n\n| 变更 | ID | 值 |\n|---|---|---|\n| 新增 | C | 新行 |');
  writeFileSync(target, '# Resume (demo-module-resume)\n\n## 1. 状态\n\n| ID | 值 |\n|---|---|\n| A | 原 |');
  writeFileSync(path.join(root, 'specs/index.md'), '| 单元 ID | 类型 | 主规范 |\n|---|---|---|\n| demo-module-resume | module | [恢复](resume.md) |');
  const options = { unitDir, outPath: target };
  assert.equal((await mergeUnit(options)).written, true);
  const state = JSON.parse(readFileSync(path.join(archive, 'archive-progress.json'), 'utf8'));
  const current = readFileSync(target, 'utf8');
  const after = createHash('sha256').update(current).digest('hex');
  const updated = current + '\n新版本';
  state.units['demo-module-resume'].pending = { spec: { before: after, after: createHash('sha256').update(updated).digest('hex') } };
  writeFileSync(path.join(archive, 'archive-progress.json'), JSON.stringify(state));
  const staged = target + '.pmcoder-' + state.units['demo-module-resume'].pending.spec.after;
  writeFileSync(staged, updated);
  writeFileSync(path.join(root, 'specs/index.md'), '| 单元 ID | 类型 | 主规范 |\n|---|---|---|\n| demo-module-resume | module | [恢复](other.md) |');
  const stopped = await mergeUnit(options);
  assert.equal(stopped.errors[0].code, 'UNIT_BASE');
  assert.equal(readFileSync(target, 'utf8'), current);
  assert.equal(existsSync(staged), true);
});

test('归档中断后重跑：已合并的单元直接跳过并返回当时的 staleDeltas，改动过的主规范不被覆盖', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'merge-progress-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (rel, text) => (mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }), writeFileSync(path.join(root, rel), text), path.join(root, rel));
  const added = delta.replace('| 修改 | A | 当前 |', '| 修改 | A | 当前 |\n| 新增 | C | 新行 |');
  const out = put('.pmcoder/specs/features/m/units/u/spec.md', base);
  const unitDir = path.dirname(put('.pmcoder/changes/archive/2026-01-01-demo/units/u/spec.md', added));
  const second = path.dirname(put('.pmcoder/changes/archive/2026-01-01-demo/units/v/spec.md', base));
  put('.pmcoder/changes/other/units/u/spec.md', delta.replace('当前', '另一变更'));
  const progress = path.join(root, '.pmcoder/changes/archive/2026-01-01-demo/archive-progress.json');

  const first = await mergeUnit({ unitDir, outPath: out });
  assert.equal(first.ok, true, JSON.stringify(first.errors));
  assert.equal(first.written, true);
  assert.deepEqual(first.staleDeltas.map((d) => d.change), ['other'], '另一变更改的是同一行，已过时');
  assert.ok(existsSync(progress));
  assert.equal(mergeSpec(readFileSync(out, 'utf8'), added).ok, false, '不记进度时重跑会报「新增的行已存在」');

  const again = await mergeUnit({ unitDir, outPath: out });
  assert.equal(again.ok, true, JSON.stringify(again.errors));
  assert.equal(again.skipped, true);
  assert.deepEqual(again.staleDeltas, first.staleDeltas);
  const wrong = await mergeUnit({ unitDir, outPath: path.join(root, 'wrong/spec.md') });
  assert.equal(wrong.errors[0].code, 'ARCHIVE_PROGRESS_CONFLICT');
  const remaining = await mergeUnit({ unitDir: second, outPath: path.join(root, '.pmcoder/specs/features/m/units/v/spec.md') });
  assert.equal(remaining.written, true);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(progress, 'utf8')).units), ['u', 'v']);

  writeFileSync(out, readFileSync(out, 'utf8') + '\n手工改动\n');
  const touched = await mergeUnit({ unitDir, outPath: out });
  assert.equal(touched.ok, false);
  assert.equal(touched.errors[0].code, 'ARCHIVE_PROGRESS_CONFLICT');
  assert.match(readFileSync(out, 'utf8'), /手工改动/);
});

test('单单元重跑不重复新增，输入或目标变化时停止并保留原文', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'merge-one-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const archive = path.join(root, '.pmcoder/changes/archive/2026-01-01-demo');
  const unitDir = path.join(archive, 'units/u');
  const outPath = path.join(root, '.pmcoder/specs/features/m/units/u/spec.md');
  const spec = path.join(unitDir, 'spec.md');
  const progress = path.join(archive, 'archive-progress.json');
  mkdirSync(unitDir, { recursive: true });
  mkdirSync(path.dirname(outPath), { recursive: true });
  const added = delta.replace('修改 | A', '新增 | C');
  writeFileSync(spec, added);
  writeFileSync(outPath, base);
  assert.equal((await mergeUnit({ unitDir })).ok, true);
  assert.equal(existsSync(progress), false, '只读预检不记进度');
  assert.equal((await mergeUnit({ unitDir, outPath })).written, true);
  const merged = readFileSync(outPath, 'utf8');
  assert.equal(mergeSpec(merged, added).errors[0].code, 'DELTA_ROW_EXISTS');
  assert.equal((await mergeUnit({ unitDir, outPath })).skipped, true);
  writeFileSync(spec, delta);
  assert.equal((await mergeUnit({ unitDir, outPath })).errors[0].code, 'ARCHIVE_PROGRESS_CONFLICT');
  assert.equal(readFileSync(outPath, 'utf8'), merged);
});

test('规范已写入、原型待写时只补齐剩余文件，目标被改动时不覆盖', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'merge-resume-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const archive = path.join(root, '.pmcoder/changes/archive/2026-01-01-demo');
  const unitDir = path.join(archive, 'units/u');
  const outPath = path.join(root, 'u/spec.md');
  const protoOutPath = path.join(root, 'u/u.html');
  const progress = path.join(archive, 'archive-progress.json');
  const opts = { unitDir, outPath, protoOutPath };
  const html = '<main id="scenes">已合并</main>';
  mkdirSync(unitDir, { recursive: true });
  writeFileSync(path.join(unitDir, 'spec.md'), base);
  writeFileSync(path.join(unitDir, 'prototype.html'), html);
  assert.equal((await mergeUnit(opts)).written, true);
  const state = JSON.parse(readFileSync(progress, 'utf8'));
  const after = createHash('sha256').update(html).digest('hex');
  state.units.u.pending = { spec: { before: null, after: state.units.u.output }, proto: { before: null, after } };
  writeFileSync(progress, JSON.stringify(state));
  writeFileSync(protoOutPath + '.pmcoder-' + after, html);
  writeFileSync(protoOutPath, '用户修改');
  assert.equal((await mergeUnit(opts)).errors[0].code, 'ARCHIVE_PROGRESS_CONFLICT');
  assert.equal(readFileSync(protoOutPath, 'utf8'), '用户修改');
  rmSync(protoOutPath);
  assert.equal((await mergeUnit(opts)).written, true);
  assert.equal(readFileSync(protoOutPath, 'utf8'), html);
  assert.equal((await mergeUnit(opts)).skipped, true);
  assert.equal(JSON.parse(readFileSync(progress, 'utf8')).units.u.pending, undefined);
});

test('活跃变更合并不记归档进度', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'merge-progress-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const unitDir = path.join(root, '.pmcoder/changes/demo/units/u');
  mkdirSync(unitDir, { recursive: true });
  writeFileSync(path.join(unitDir, 'spec.md'), base);
  const r = await mergeUnit({ unitDir, outPath: path.join(root, 'out/spec.md') });
  assert.equal(r.ok, true);
  assert.equal(existsSync(path.join(root, '.pmcoder/changes/demo/archive-progress.json')), false);
});

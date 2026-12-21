import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { mergeUnit } from '../../pmcoder-write-implspec/scripts/merge-unit-spec.mjs';
import { checkSpecs } from '../../pmcoder-archive-change/scripts/check-specs.mjs';
import { checkBaseline } from './check-baseline.mjs';

const id = 'notes-module-list';
const full = `# 列表 (notes-module-list)
## 1. 模块概述
* 模块职责：列出笔记
* 运行与依赖边界：本地文件
* 关联实现单元 ID：notes-module-list
* 关联上游能力：代码逆向推导
## 2. 对外契约与运行约束
### 2.1 外部使用方式
| 使用方式 | 类别 | 输入/触发条件 | 输出/副作用 | 失败表现 |
|---|---|---|---|---|
| list | 命令 | 目录 | 笔记列表 | 读取失败退出 1 |
### 2.2 运行与兼容约束
| 维度 | 约束规则 |
|---|---|
| 权限 | 只读 |
## 3. 核心逻辑与不变式
### 3.1 列出笔记 (ID: MOD-001)
前置条件与不变式：目录可读

| 步骤/分支 | 处理内容 | 输入 | 输出 | 校验/约束 |
|---|---|---|---|---|
| 列出 | 按名称排序 | 文件 | 列表 | 排除隐藏文件 |
`;

function workspace(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'check-baseline-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const features = path.join(root, 'specs/features');
  const dir = path.join(features, 'notes/units', id);
  mkdirSync(dir, { recursive: true });
  const spec = path.join(dir, 'spec.md');
  const requirement = path.join(features, 'notes/requirement.md');
  writeFileSync(path.join(features, 'feature-index.md'), `## notes

| 实现单元 ID | 类型 | 说明 | 来源变更 | 状态 | 链接 |
|---|---|---|---|---|---|
| notes-module-list | module | 列表 | init-from-codebase | active | [列表](./notes/requirement.md#notes-module-list) |
`);
  writeFileSync(requirement, '## notes-module-list\n\n[主规范](units/notes-module-list/spec.md)\n');
  return { root, features, spec, requirement };
}

test('有需求章节但缺少完整基准时不能交付，补齐后可直接合并增量', async t => {
  const { root, spec } = workspace(t);
  assert.equal((await checkBaseline(root)).errors[0].code, 'UNIT_BASE');
  writeFileSync(spec, full);
  assert.deepEqual((await checkBaseline(root)).completed, [id]);
  const unitDir = path.join(root, 'changes/sort/specs', id);
  mkdirSync(unitDir, { recursive: true });
  writeFileSync(path.join(unitDir, 'spec.md'), `# 列表 (notes-module-list)（增量）
## 3. 核心逻辑与不变式
### 3.1 列出笔记 (ID: MOD-001)
| 变更 | 步骤/分支 | 处理内容 | 输入 | 输出 | 校验/约束 |
|---|---|---|---|---|---|
| 修改 | 列出 | 按日期排序 | | | |
`);
  const result = await mergeUnit({ unitDir });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.base, spec);
  assert.match(result.md, /按日期排序/);
  assert.match(result.md, /排除隐藏文件/);
  assert.equal(readFileSync(spec, 'utf8'), full);
});

test('指定清单能发现漏登记的单元，同名基准和其他章节的链接不能代替本单元', async t => {
  const { root, features, requirement, spec } = workspace(t);
  writeFileSync(spec, full);
  const partial = await checkBaseline(root, [id, 'notes-module-write']);
  assert.deepEqual(partial.completed, [id]);
  assert.equal(partial.errors[0].code, 'UNIT_INVALID');
  writeFileSync(requirement, '## notes-module-list\n\n## 其他\n\n[主规范](units/notes-module-list/spec.md)');
  const duplicate = path.join(features, 'other/units', id);
  mkdirSync(duplicate, { recursive: true });
  writeFileSync(path.join(duplicate, 'spec.md'), full);
  const report = await checkBaseline(root);
  assert.deepEqual(report.completed, []);
  assert.deepEqual(report.errors.map(error => error.code), ['UNIT_LINK', 'UNIT_BASE']);
});

test('拒绝增量标题、空章节及缺少核心逻辑编号的主规范', async t => {
  const { root, spec } = workspace(t);
  writeFileSync(spec, full.replace('(notes-module-list)', '(notes-module-list)（增量）'));
  assert.equal((await checkBaseline(root)).errors[0].code, 'UNIT_TITLE');
  writeFileSync(spec, '# 列表 (notes-module-list)\n## 1. 模块概述\n## 2. 对外契约与运行约束\n## 3. 核心逻辑与不变式');
  assert.equal((await checkBaseline(root)).errors[0].code, 'SECTION_EMPTY');
  writeFileSync(spec, full.replace('(ID: MOD-001)', ''));
  assert.equal((await checkBaseline(root)).errors[0].code, 'MOD_ID_INVALID');
});

test('索引直链决定合并目标，旧布局中同名单元不能掩盖错误登记', async t => {
  const { root, spec } = workspace(t);
  writeFileSync(spec, full);
  const index = path.join(root, 'specs/index.md');
  const target = path.join(root, 'specs/笔记/管理/查找 列表.md');
  const unitDir = path.join(root, 'changes/archive/2026-01-01-sort/specs', id);
  mkdirSync(path.dirname(target), { recursive: true });
  mkdirSync(unitDir, { recursive: true });
  writeFileSync(target, full);
  writeFileSync(path.join(unitDir, 'spec.md'), `# 列表 (notes-module-list)（增量）
## 3. 核心逻辑与不变式
### 3.1 列出笔记 (ID: MOD-001)
| 变更 | 步骤/分支 | 处理内容 | 输入 | 输出 | 校验/约束 |
|---|---|---|---|---|---|
| 修改 | 列出 | 按日期排序 | | | |
`);
  const header = '### 内容管理\n\n| 主规范 | 单元 ID | 说明 |\n|---|---|---|\n';
  const row = '| [列表](笔记/管理/查找%20列表.md) | notes-module-list | 浏览 |\n';
  writeFileSync(index, header + row);
  assert.deepEqual((await checkBaseline(root)).completed, [id]);
  assert.equal(checkSpecs(root).stats.units, 1);
  const script = path.resolve(import.meta.dirname, '../../pmcoder-write-implspec/scripts/merge-unit-spec.mjs');
  const run = () => spawnSync(process.execPath, [script, unitDir, '--out', target], { encoding: 'utf8' });
  writeFileSync(path.join(root, 'outside.md'), full);
  for (const [body, code] of [
    [header + row + row, 'UNIT_DUPLICATE'],
    [header + row.replace('列表.md', '缺失.md'), 'UNIT_BASE'],
    [header + row.replace('笔记/管理/查找%20列表.md', '../outside.md'), 'UNIT_BASE'],
    [header + row.replace(id, 'notes-module-other'), 'UNIT_TITLE'],
    [header.replace('主规范', '说明') + row, 'INDEX_COLUMNS'],
    [header.replace('| 单元 ID |', '| 单元 ID | 类型 |').replace('|---|---|---|', '|---|---|---|---|') + row.replace('notes-module-list | 浏览', 'notes-module-list | view | 浏览'), 'UNIT_TYPE_CONFLICT'],
  ]) {
    writeFileSync(index, body);
    assert.ok(checkSpecs(root).errors.some(error => error.code === code));
    assert.equal((await checkBaseline(root)).errors[0].code, code);
    const failed = run();
    assert.equal(failed.status, 1);
    assert.equal(JSON.parse(failed.stdout).errors[0].code, code);
    assert.equal(readFileSync(target, 'utf8'), full);
  }
  writeFileSync(index, header + row);
  const result = run();
  assert.equal(result.status, 0, result.stdout);
  assert.equal(JSON.parse(result.stdout).base, target);
  assert.match(readFileSync(target, 'utf8'), /按日期排序/);
  assert.equal(readFileSync(spec, 'utf8'), full);
  assert.equal(JSON.parse(run().stdout).skipped, true);
  assert.equal(checkSpecs(root).ok, true);
  assert.equal((await checkBaseline(root, [id])).ok, true);
});

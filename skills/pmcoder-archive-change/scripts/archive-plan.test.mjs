// 验证归档范围、链接和索引，确保中断续跑不重复写入，校验失败时保留进度。

import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, symlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
const schemaDir = path.resolve(import.meta.dirname, '../../../openspec/schemas/pmcoder-spec-driven');
process.env.PMCODER_SCHEMA_DIR = schemaDir;
const { archivePlan, brokenLinks, shared } = await import('./archive-plan.mjs');
const { sync, renderEntry } = await import('./archive-sync.mjs');
const { read, digest } = await shared('files.mjs');

function fixture(t) {
  const project = realpathSync(mkdtempSync(path.join(tmpdir(), 'archive-')));
  const root = path.join(project, 'openspec');
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const put = (name, data) => {
    const file = path.join(root, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, data);
    return file;
  };
  const targetName = '2026-10-25-demo';
  const config = { mode: 'outputs', schemaDir, specsRoot: path.join(root, 'specs'), changeRoot: path.join(root, 'changes/archive', targetName),
    targetName, archived: true, outputs: [
      { id: 'changelog-entry', generates: 'changelog/PR-change/' + targetName + '.md' },
      { id: 'changelog-index', generates: 'changelog/PR-change-index.md' },
    ] };
  const scope = { units: {}, summary: '订单' };
  put('changes/archive/' + targetName + '/proposal.md', '## 订单');
  return { root, put, config, scope };
}

test('直接交付的页面按任务归档，未改变的模块架构按核实结果跳过', async (t) => {
  const { put, config, scope } = fixture(t);
  const folder = 'changes/archive/' + config.targetName;
  put(folder + '/pmcoder.json', JSON.stringify({ units: { 'order-view-list': 'tasks' } }));
  await assert.rejects(archivePlan(config, scope), /遗漏交付单元.*order-view-list/);
  scope.units['order-view-list'] = { module: 'orders', description: '订单列表', prototype: false };
  put(folder + '/tasks.md', '## 1. 订单\n- [x] 1.1 调整列表\n  引用：proposal.md :: "order-view-list"\n  验证：列表标题正确');
  config.outputs.push({ id: 'feature-arch', generates: 'features/{module}/feature-arch.md' });
  const file = 'features/orders/feature-arch.md';
  scope.omit = { [file]: '只改文案' };
  assert.deepEqual((await archivePlan(config, scope)).skipped, [{ file, reason: '只改文案' }]);
  delete scope.omit[file];
  assert.equal((await archivePlan(config, scope)).files.at(-1).file, file);
});

test('已验收的文案改动只写日志，主规范变化、任务未完成或遗漏规范时拒绝复用', async (t) => {
  const { put, config, scope } = fixture(t);
  const folder = 'changes/archive/' + config.targetName;
  const unit = 'order-view-list';
  const main = 'features/orders/units/' + unit + '/spec.md';
  const source = put('specs/' + main, '# 订单列表');
  put(folder + '/.openspec.yaml', 'archive_state: in_progress\n');
  const manifest = (output) => put(folder + '/pmcoder.json', JSON.stringify({ units: { [unit]: output } }));
  manifest('tasks');
  delete scope.units;
  const detail = config.outputs[0].generates;
  const log = put('specs/' + detail, '# 已验证订单列表标题');
  scope.approved = { [main]: digest(read(source)), [detail]: digest(read(log)) };
  config.outputs.push({ id: 'requirement', generates: 'features/{module}/requirement.md' },
    { id: 'feature-index', generates: 'features/feature-index.md' });
  const tasks = '## 1. 订单\n- [ ] 1.1 调整标题\n  文件：src/order.ts\n  依赖：无\n  引用：proposal.md :: "order-view-list"\n  验证：标题符合需求';
  put(folder + '/tasks.md', tasks);
  await assert.rejects(sync(config, scope), /任务进度/);
  put(folder + '/tasks.md', tasks.replace('[ ]', '[x]'));
  const result = await sync(config, scope);
  assert.deepEqual(result.files, [config.outputs[1].generates]);
  assert.deepEqual(result.retained, [{ file: main, module: 'orders', tasks: ['1.1'] }]);
  assert.equal(read(source), '# 订单列表');
  assert.equal((await sync(config, scope)).written, false);
  put('specs/' + main, '# 列表行为改变');
  await assert.rejects(sync(config, scope), /主规范版本变化/);
  manifest('spec');
  await assert.rejects(sync(config, scope), /遗漏交付单元/);
});

test('混合归档保留无差异的单元，按清单合并页面原型及接口', async (t) => {
  const { put, config, scope } = fixture(t);
  const folder = 'changes/archive/' + config.targetName;
  const main = 'features/orders/units/order-view-detail/spec.md';
  const file = put('specs/' + main, '# 订单详情');
  scope.approved = { [main]: digest(read(file)) };
  scope.units['order-view-list'] = { module: 'orders', description: '订单列表' };
  put(folder + '/pmcoder.json', JSON.stringify({ units: { 'order-view-list': 'prototype', 'order-view-detail': 'tasks' } }));
  put(folder + '/tasks.md', '## 1. 订单\n- [x] 1.1 调整文案\n  引用：proposal.md :: "order-view-detail"\n  验证：标题正确');
  put(folder + '/specs/order-view-list/spec.md', '# 列表');
  put(folder + '/specs/order-view-list/prototype.html', '<main>列表</main>');
  put(folder + '/api.md', '# 查询订单');
  config.outputs.push({ id: 'view-unit-prototype', generates: 'features/{module}/units/{domain}-view-{feature}/page.html' },
    { id: 'api', generates: 'features/{module}/api.md' });
  const result = await archivePlan(config, scope);
  assert.deepEqual(result.retained.map((r) => r.file), [main]);
  assert.deepEqual(result.files.slice(2).map((r) => r.file), ['features/orders/units/order-view-list/page.html', 'features/orders/api.md']);
  scope.units['order-view-list'].prototype = false;
  await assert.rejects(archivePlan(config, scope), /要求原型/);
});

test('中断续跑以变更名更新，重复登记与无效链接阻止完成', async (t) => {
  const { put, config, scope } = fixture(t);
  const check = () => archivePlan(config, scope, true);
  assert.equal((await check()).errors.length, 3);
  put('specs/' + config.outputs[0].generates, '[需求](../../../changes/archive/' + config.targetName + '/proposal.md#订单)');
  const file = 'specs/' + config.outputs[1].generates;
  const table = '| 日期 | 变更名称 | 概要 | 详细记录 |\n|---|---|---|---|\n';
  const row = '| ' + (await check()).files[1].rows[0].cells.join(' | ') + ' |\n';
  put(file, table + row);
  const report = await check();
  assert.equal(report.ok, true);
  assert.deepEqual(await check(), report);
  assert.equal(report.files[1].rows[0].action, 'update');
  put(file, table + row + row);
  assert.equal((await check()).errors[0].count, 2);
  put(file, table + row.replace('demo.md', 'missing.md'));
  assert.equal((await check()).ok, false);
});

test('按声明展开单元，保留必需来源与跳过原因', async (t) => {
  const { put, config, scope } = fixture(t);
  config.archived = false;
  config.changeRoot = path.join(config.specsRoot, '../active/demo');
  put('active/demo/specs/order-service-edit/spec.md', '## 订单');
  scope.units['order-service-edit'] = { module: 'billing', description: '订单' };
  config.outputs.push({ id: 'service-unit-spec', generates: 'features/{module}/units/{domain}-service-{feature}/spec.md' },
    { id: 'missing', missing: true, whenMissing: 'error', requires: [{ id: 'spec', present: false }] },
    { id: 'ipc', missing: true, whenMissing: 'skip' });
  const report = await archivePlan(config, scope);
  assert.deepEqual(report.errors[0].missing, ['spec']);
  assert.deepEqual(report.skipped, ['ipc']);
  assert.equal(report.files.at(-1).file, 'features/billing/units/order-service-edit/spec.md');
});

test('画面链接按目标 HTML 验证，禁止跨单元误命中', (t) => {
  const { root, put } = fixture(t);
  put('a.html', '<main id="scenes"><div data-scene="PAGE-001@edit"></div></main>');
  put('b.html', '<main id="scenes"></main>');
  const file = put('index.md', '[a](a.html#PAGE-001@edit) [b](b.html#PAGE-001@edit)');
  assert.deepEqual(brokenLinks(file, root), ['b.html#PAGE-001@edit']);
});

test('自动写入变更索引，续跑不重复追加，保留无关行', async (t) => {
  const { config, scope, put } = fixture(t);
  put('changes/archive/' + config.targetName + '/.openspec.yaml', 'archive_state: in_progress\n');
  const detail = config.outputs[0].generates;
  const file = put('specs/' + detail, '# 订单');
  scope.approved = { [detail]: digest(read(file)) };
  const result = await sync(config, scope);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal((await sync(config, scope)).written, false);
  const index = read(path.join(config.specsRoot, config.outputs[1].generates));
  assert.equal(index.match(/\| demo\s*\|/g).length, 1);
  const content = '## billing\n\n| 实现单元 ID | 说明 |\n|---|---|\n| old | **保留** |';
  const entry = { id: 'feature-index', rows: [{ key: 'new', cells: ['new', '订单'] }] };
  const units = { new: { module: 'billing' } };
  const next = renderEntry(content, entry, { units });
  assert.ok(next.includes('**保留**'));
  assert.equal(renderEntry(next, entry, { units }), next);
});

test('真实 OpenSpec 校验通过才完成，失效链接保持进行中', async (t) => {
  const { config, root, scope, put } = fixture(t);
  const base = path.join(root, 'schemas/pmcoder-spec-driven');
  mkdirSync(base, { recursive: true });
  for (const f of ['schema.yaml', 'templates']) cpSync(path.join(schemaDir, f), path.join(base, f), { recursive: true });
  symlinkSync(path.join(schemaDir, 'scripts'), path.join(base, 'scripts'), 'dir');
  config.schemaDir = base;
  put('config.yaml', 'schema: pmcoder-spec-driven\n');
  const meta = put('changes/archive/' + config.targetName + '/.openspec.yaml', 'schema: pmcoder-spec-driven\narchive_state: in_progress\n');
  const detail = config.outputs[0].generates;
  const file = put('specs/' + detail, '[失效](missing.md)');
  scope.approved = { [detail]: digest(read(file)) };
  assert.equal((await sync(config, scope, true)).ok, false);
  assert.match(read(meta), /in_progress/);
  put('specs/' + detail, '# 订单');
  scope.approved[detail] = digest(read(file));
  const result = await sync(config, scope, true);
  assert.equal(result.done, true, JSON.stringify(result));
  assert.equal(result.validation.length, 2);
  assert.match(read(meta), /archive_state: done/);
  assert.match(read(meta), /schema: pmcoder-spec-driven/);
  assert.equal(existsSync(path.join(config.changeRoot, '.pmcoder')), false);
});

test('方案 A：无单元主规范的 tasks 单元直接归档至功能索引与模块文档，并回收孤儿 pmcoder-auto-*', async (t) => {
  const { config, root, scope, put } = fixture(t);
  const folder = 'changes/archive/' + config.targetName;
  const orphan = path.join(root, 'schemas/pmcoder-auto-0123456789abcdef');
  mkdirSync(orphan, { recursive: true });
  writeFileSync(path.join(orphan, 'schema.yaml'), 'name: pmcoder-auto-0123456789abcdef\n');
  const base = path.join(root, 'schemas/pmcoder-spec-driven');
  mkdirSync(base, { recursive: true });
  for (const f of ['schema.yaml', 'templates']) cpSync(path.join(schemaDir, f), path.join(base, f), { recursive: true });
  symlinkSync(path.join(schemaDir, 'scripts'), path.join(base, 'scripts'), 'dir');
  config.schemaDir = base;
  put('config.yaml', 'schema: pmcoder-spec-driven\n');
  put(folder + '/.openspec.yaml', 'schema: pmcoder-auto-0123456789abcdef\narchive_state: in_progress\n');
  put(folder + '/pmcoder.json', JSON.stringify({ units: { 'order-service-quick': 'tasks' } }));
  put(folder + '/tasks.md', '## 1. 订单\n- [x] 1.1 实现快捷服务\n  引用：proposal.md :: "order-service-quick"\n  验证：接口返回预期结果');
  put(folder + '/req-draft.md', '# orders\n\n## 变更历史\n\n| 日期 | 来源变更 | 变更说明 |\n|---|---|---|\n\n## order-service-quick\n\n**主规范**：无（按任务直接交付）\n');
  put(folder + '/arch-draft.md', '# orders arch\n\n## 变更历史\n\n| 日期 | 来源变更 | 变更说明 |\n|---|---|---|\n');
  const detail = config.outputs[0].generates;
  const log = put('specs/' + detail, '# 订单快捷服务');
  config.outputs.push(
    { id: 'service-unit-spec', generates: 'features/{module}/units/{domain}-service-{feature}/spec.md' },
    { id: 'requirement', generates: 'features/{module}/requirement.md' },
    { id: 'feature-arch', generates: 'features/{module}/feature-arch.md' },
    { id: 'feature-index', generates: 'features/feature-index.md' },
  );
  scope.units = { 'order-service-quick': { module: 'orders', description: '订单快捷服务' } };
  scope.modules = { orders: '订单管理模块' };
  scope.approved = { [detail]: digest(read(log)) };
  scope.documents = {
    'features/orders/requirement.md': { file: 'req-draft.md' },
    'features/orders/feature-arch.md': { file: 'arch-draft.md' },
  };
  const planned = await archivePlan(config, scope);
  assert.equal(planned.ok, true);
  assert.equal(planned.direct.length, 1);
  assert.ok(!planned.files.some((f) => f.id === 'service-unit-spec'));
  assert.ok(planned.files.some((f) => f.file === 'features/orders/requirement.md'));
  assert.ok(planned.files.some((f) => f.file === 'features/orders/feature-arch.md'));
  assert.ok(planned.files.some((f) => f.file === 'features/feature-index.md'));
  const finished = await sync(config, scope, true);
  assert.equal(finished.done, true, JSON.stringify(finished));
  assert.equal(existsSync(path.join(root, 'specs/features/orders/units/order-service-quick/spec.md')), false);
  assert.match(read(path.join(root, 'specs/features/feature-index.md')), /order-service-quick/);
  assert.equal(existsSync(orphan), false);
  assert.deepEqual(finished.cleanedSchemas, ['pmcoder-auto-0123456789abcdef']);
});

test('独立安装的归档技能无需设置 PMCODER_SCHEMA_DIR 即可规划与同步', (t) => {
  const { config, root, scope, put } = fixture(t);
  const installed = path.join(root, '../独立 归档技能');
  cpSync(import.meta.dirname, installed, { recursive: true });
  put('changes/archive/' + config.targetName + '/.openspec.yaml', 'archive_state: in_progress\n');
  const detail = config.outputs[0].generates;
  const file = put('specs/' + detail, '# 订单');
  scope.approved = { [detail]: digest(read(file)) };
  const input = put('instructions.json', JSON.stringify({ archive: config }));
  const scopeFile = put('scope.json', JSON.stringify(scope));
  const env = { ...process.env };
  delete env.PMCODER_SCHEMA_DIR;
  const call = (name, ...args) => JSON.parse(execFileSync(process.execPath,
    [path.join(installed, name), input, scopeFile, ...args], { cwd: root, encoding: 'utf8', env }));
  assert.equal(call('archive-plan.mjs').files.length, 2);
  assert.equal(call('archive-sync.mjs', '--sync').written, true);
  assert.equal(call('archive-sync.mjs', '--sync').written, false);
  assert.equal(call('archive-plan.mjs', '--check').ok, true);
});

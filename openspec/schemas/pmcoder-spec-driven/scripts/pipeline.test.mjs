// 验证动态规划与 OpenSpec 的衔接，以及审核失效、规约写回和测试报告采集。

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parse, stringify } from 'yaml';
import { accept, advance, init, plan } from './pipeline.mjs';
import { binding } from './schema-plan.mjs';
import { acceptance, resolveTestPlan, snapshot, verify } from './evidence.mjs';
import { derive } from './derive.mjs';
import { impact } from './impact.mjs';
import { json, read, readState, saveJson, writeState } from './files.mjs';

const here = import.meta.dirname;
const copy = { template: 'minor-change', units: { 'order-view-list': 'tasks' }, artifacts: [] };
const proposalFor = (...ids) => [
  '### 2.1 能力清单', '', '| 编号 | 能力名称 | 优先级 |', '|---|---|---|', '| CAP-1 | 调整订单 | P1 |', '',
  '### CAP-1：调整订单', '- BR-01：保持口径一致', '- 验收要点：页面与服务行为符合预期', '',
  '### 5.1 实现单元', '', '| 类型 | 实现单元 ID | 需求来源 | 变更说明 |', '|---|---|---|---|',
  ...ids.map((id) => '| 修改 | `' + id + '` | CAP-1 | 调整 ' + id + ' |'),
].join('\n');
function fixture(t) {
  const project = realpathSync(mkdtempSync(path.join(tmpdir(), 'pmcoder-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const dir = path.join(project, 'openspec/changes/demo');
  const put = (file, value) => {
    const target = path.join(dir, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, value);
    return target;
  };
  put('.openspec.yaml', 'schema: pmcoder-spec-driven\ncreated: 2026-01-01\n');
  put('../../specs/features/orders/units/order-view-list/spec.md', '# orders');
  const base = path.join(dir, '../../schemas/pmcoder-spec-driven');
  mkdirSync(base, { recursive: true });
  for (const f of ['schema.yaml', 'templates']) cpSync(path.join(here, '..', f), path.join(base, f), { recursive: true });
  symlinkSync(here, path.join(base, 'scripts'), 'dir');
  const config = (input) => saveJson(path.join(dir, 'pmcoder.json'), input);
  const cli = (...args) => JSON.parse(execFileSync('openspec', [...args, '--change', 'demo', '--json'], { cwd: project, encoding: 'utf8' }));
  return { project, dir, put, config, cli };
}

test('布局、文案和服务规则同时调整时，仅交付清单里的六个文件', async (t) => {
  const { dir, put, config, cli } = fixture(t);
  const units = { 'order-view-list': 'prototype', 'order-view-detail': 'tasks', 'order-service-cancel': 'spec' };
  put('proposal.md', proposalFor(...Object.keys(units)));
  config({ template: 'minor-change', units, artifacts: ['testcase.md'] });
  const preview = plan(dir);
  assert.deepEqual(preview.nodes.flatMap((n) => n.files), ['proposal.md', 'specs/order-view-list/spec.md',
    'specs/order-view-list/prototype.html', 'specs/order-service-cancel/spec.md', 'testcase.md', 'tasks.md']);
  assert.deepEqual(preview.nodes.at(-1).direct, ['order-view-detail']);
  const coverage = preview.nodes.find((n) => n.id === 'testcase');
  assert.ok(coverage.requires.includes('proposal'));
  put('proposal.md', proposalFor(...Object.keys(units)).replace('调整 order-view-detail', '调整详情文案'));
  assert.notEqual(plan(dir).nodes.find((n) => n.id === 'testcase').version, coverage.version);
  assert.equal((await advance(dir)).ok, true);
  assert.deepEqual(cli('status').artifacts.map((a) => a.id).sort(), preview.nodes.flatMap((n) => n.artifacts).sort());
  const minor = binding(dir);
  config({ template: 'proposal', units, artifacts: ['testcase.md'] });
  const standard = binding(dir);
  assert.deepEqual(standard.nodes.slice(1), minor.nodes.slice(1));
  assert.deepEqual(standard.schema.apply, minor.schema.apply);
  assert.deepEqual(standard.schema.archive, minor.schema.archive);
});

test('交付清单必须逐个覆盖需求单元，漏项、重复和多余单元都不能绑定', async (t) => {
  const { dir, put, config } = fixture(t);
  const original = read(path.join(dir, '.openspec.yaml'));
  config(copy);
  put('proposal.md', proposalFor('order-view-list', 'order-view-detail'));
  await assert.rejects(advance(dir), /交付清单.*order-view-detail/);
  put('proposal.md', proposalFor('order-view-list', 'order-view-list'));
  assert.throws(() => plan(dir), /重复/);
  put('proposal.md', proposalFor('order-view-list'));
  config({ ...copy, units: { ...copy.units, 'extra-service-api': 'spec' } });
  assert.throws(() => plan(dir), /需求表缺少.*extra-service-api/);
  assert.equal(read(path.join(dir, '.openspec.yaml')), original);
});

test('拒绝未知模板、服务原型和未声明的共享工件', (t) => {
  const { dir, put, config } = fixture(t);
  assert.throws(() => init(dir, 'typo'), /需求模板/);
  put('proposal.md', proposalFor('order-service-edit'));
  config({ ...copy, units: { 'order-service-edit': 'prototype' } });
  assert.throws(() => plan(dir), /服务单元/);
  const service = { template: 'proposal', units: { 'order-service-edit': 'spec' } };
  config({ ...service, artifacts: ['api.txt'] });
  assert.throws(() => plan(dir), /未声明/);
  config({ ...service, artifacts: ['data-model.md', 'api.md', 'testcase.md'] });
  assert.deepEqual(plan(dir).nodes.map((n) => n.id), ['proposal', 'spec:order-service-edit', 'data-model', 'api-design', 'testcase', 'tasks']);
});

test('微迭代续跑沿用需求模板，文案调整只计划需求和任务，按导航变化归档', async (t) => {
  const { dir, put, cli, config } = fixture(t);
  assert.equal(cli('instructions', 'proposal').schemaDir, path.resolve(dir, '../../schemas/pmcoder-spec-driven'));
  const selected = init(dir, 'minor-change');
  assert.equal(selected.schema, 'pmcoder-spec-driven');
  assert.equal(selected.template, 'minor-change');
  assert.equal(plan(dir).ready[0].template, selected.template);
  assert.equal((await advance(dir)).ready[0].template, selected.template);
  assert.match(cli('instructions', 'proposal').instruction, /pipeline\.mjs plan/);
  const proposal = '# 修改文案\n\n' + proposalFor('order-view-list');
  put('proposal.md', proposal);
  assert.equal((await advance(dir)).ok, false);
  config(copy);
  const progress = await advance(dir);
  assert.equal(progress.ready[0].template, selected.template);
  assert.deepEqual(cli('status').artifacts.map((a) => a.id), ['proposal', 'tasks']);
  assert.match(cli('instructions', 'proposal').instruction, /--template minor-change/);
  const archive = cli('instructions', 'archive').archive;
  assert.equal(archive.mode, 'outputs');
  assert.match(archive.instruction, /无单元主规范的 `tasks` 单元/);
  assert.ok(!archive.outputs.some((o) => ['data-model', 'api', 'ipc'].includes(o.id)));
  assert.deepEqual(archive.outputs.find((o) => o.id === 'view-unit-spec').requires.map((r) => r.id), ['proposal']);
  put('tasks.md', '## 1. 文案\n- [ ] 1.1 调整标题');
  const apply = cli('instructions', 'apply');
  assert.match(apply.instruction, /pmcoder-subagent-apply-change/);
  assert.deepEqual(Object.keys(apply.contextFiles).sort(), ['proposal', 'tasks']);
  put('proposal.md', proposal + '\n\n### 5.5 页面架构与导航\n\n调整列表入口');
  await advance(dir);
  const arch = cli('instructions', 'archive').archive.outputs.find((o) => o.id === 'feature-arch');
  assert.match(arch.instruction, /5\.5.*其余章节保持原样/);
});

test('仅交付需求与任务时，动态配置让规划范围与实施条件一致，仍须独立审核', async (t) => {
  const { put, dir, config, cli } = fixture(t);
  put('proposal.md', proposalFor('order-view-list'));
  put('tasks.md', '## 1. 订单\n- [ ] 1.1 配置标题\n  文件：src/order.ts\n  依赖：无\n  引用：proposal.md :: "order-view-list"\n  验证：打开列表核实标题');
  config(copy);
  assert.equal(cli('status').isPlanningComplete, false);
  assert.equal(cli('instructions', 'apply').state, 'ready');
  assert.ok(cli('status').artifacts.some((a) => a.id === 'spec' && a.status !== 'done'));
  await advance(dir);
  assert.equal(cli('status').isPlanningComplete, true);
  assert.equal(cli('instructions', 'apply').state, 'ready');
  assert.equal(plan(dir).phase, 'planning');
});

test('OpenSpec 真实命令识别同批单元、裁剪后的 API 依赖及归档范围', async (t) => {
  const { dir, config, put, cli } = fixture(t);
  config({ template: 'proposal', units: { 'order-view-list': 'prototype', 'order-service-edit': 'spec' }, artifacts: ['api.md', 'testcase.md'] });
  put('proposal.md', proposalFor('order-view-list', 'order-service-edit'));
  const first = await advance(dir);
  assert.equal(first.written, true);
  assert.equal((await advance(dir)).written, false);
  const status = cli('status');
  assert.equal(status.schemaName, first.schema);
  assert.equal(status.artifacts.filter((a) => a.status === 'ready').length, 2);
  put('specs/order-service-edit/spec.md', '# 服务');
  assert.equal(cli('status').artifacts.find((a) => a.id === 'api-design').status, 'ready');
  const out = cli('instructions', 'archive').archive.outputs;
  assert.match(cli('instructions', 'proposal').instruction, /--template proposal/);
  assert.match(out.find((o) => o.id === 'feature-arch').instruction, /5\.2~5\.5/);
  assert.ok(out.some((o) => o.id === 'api'));
  assert.ok(!out.some((o) => ['ipc', 'data-model'].includes(o.id)));
  put('tasks.md', '## 1. 服务\n- [ ] 1.1 实现');
  assert.equal(cli('instructions', 'apply').state, 'blocked');
  for (const f of ['api.md', 'testcase.md', 'specs/order-view-list/spec.md', 'specs/order-view-list/prototype.html']) put(f, 'sample');
  assert.equal(cli('status').isPlanningComplete, true);
  const apply = cli('instructions', 'apply');
  assert.equal(apply.state, 'ready');
  const { nodes } = plan(dir);
  assert.deepEqual(Object.keys(apply.contextFiles).sort(), nodes.flatMap((n) => n.artifacts).sort());
  for (const node of nodes) {
    for (const [i, key] of node.artifacts.entries()) {
      assert.deepEqual(apply.contextFiles[key], [path.join(dir, node.files[i])]);
    }
  }
  assert.equal(plan(dir).phase, 'planning');
  assert.equal(plan(dir).ready[0].id, 'proposal');
});

test('新建变更按需绑定，缺少清单时提示初始化，范围切换自动回收旧配置', async (t) => {
  const { project, dir, put } = fixture(t);
  const old = read(path.join(dir, '.openspec.yaml'));
  assert.equal((await advance(dir)).ok, false);
  assert.equal(read(path.join(dir, '.openspec.yaml')), old);
  assert.equal(existsSync(path.join(dir, 'pmcoder.json')), false);
  const cli = (...args) => JSON.parse(execFileSync('openspec', [...args, '--json'], { cwd: project, encoding: 'utf8' }));
  const created = init('new-orders', 'proposal', { create: true, project });
  const change = created.changeRoot;
  assert.equal(created.written, true);
  assert.equal(plan(change).ready[0].state, 'create');
  assert.equal(plan(change).ready[0].template, 'proposal');
  put('../new-orders/proposal.md', proposalFor('order-view-create').replace('修改', '新增'));
  saveJson(path.join(change, 'pmcoder.json'), { template: 'proposal', units: { 'order-view-create': 'prototype' }, artifacts: ['testcase.md'] });
  const preview = plan(change);
  assert.equal(preview.pending, true);
  assert.equal(existsSync(path.join(project, 'openspec/schemas', preview.schema)), false);
  await assert.rejects(accept(change, 'proposal', {}), /advance/);
  const progress = await advance(change);
  assert.equal(progress.written, true);
  assert.equal(cli('status', '--change', 'new-orders').schemaName, preview.schema);
  assert.equal((await advance(change)).written, false);
  // 切换交付范围后，旧的 pmcoder-auto-* 目录自动回收
  saveJson(path.join(change, 'pmcoder.json'), { template: 'proposal', units: { 'order-view-create': 'spec' }, artifacts: [] });
  const switched = await advance(change);
  assert.equal(switched.ok, true);
  assert.notEqual(switched.schema, preview.schema);
  assert.equal(existsSync(path.join(project, 'openspec/schemas', preview.schema)), false);
  assert.equal(existsSync(path.join(project, 'openspec/schemas', switched.schema)), true);
  const node = switched.ready[0];
  const approved = await accept(change, node.id, { version: node.version, evidence: { product: '范围已核实' } });
  assert.equal(approved.ready[0].artifacts[0], 'spec-order-view-create');
  assert.match(cli('instructions', 'spec-order-view-create', '--change', 'new-orders').instruction, /order-view-create/);
  assert.equal(read(path.join(dir, '.openspec.yaml')), old);
});

test('动态范围不能跳过未决项，双协议按独立工件交付', (t) => {
  const { dir, put, config } = fixture(t);
  put('proposal.md', proposalFor('order-view-list'));
  const input = { template: 'proposal', units: { 'order-view-list': 'spec' }, artifacts: ['ipc.md', 'api.md'] };
  config({ template: 'proposal' });
  assert.match(plan(dir).fix, /交付清单/);
  config(input);
  const nodes = plan(dir).nodes;
  assert.deepEqual(nodes[1].review, ['spec']);
  assert.deepEqual(nodes[2].artifacts, ['api-design', 'api-design-ipc']);
  put('ipc.md', '# IPC');
  config({ ...input, artifacts: ['api.md'] });
  assert.throws(() => plan(dir), /冲突/);
});

test('单处修改配置同时决定 PMCoder 审核、OpenSpec 依赖和原型范围', (t) => {
  const { dir, put, config } = fixture(t);
  config({ ...copy, units: { 'order-view-list': 'prototype' }, artifacts: ['testcase.md'] });
  put('proposal.md', proposalFor('order-view-list'));
  const file = '../../schemas/pmcoder-spec-driven/schema.yaml';
  const base = parse(read(path.join(dir, file)));
  base.dynamic.spec.prototype.review = ['layout'];
  base.artifacts.find((a) => a.id === 'tasks').requires = ['testcase'];
  put(file, stringify(base));
  const { nodes, schema } = binding(dir);
  assert.deepEqual(nodes[1].review, ['spec', 'layout']);
  assert.deepEqual(nodes[1].files, ['specs/order-view-list/spec.md', 'specs/order-view-list/prototype.html']);
  assert.deepEqual(nodes.at(-1).requires, ['testcase']);
  assert.deepEqual(schema.artifacts.at(-1).requires, ['testcase']);
  assert.match(schema.artifacts[0].instruction, /minor-change/);
  base.artifacts.at(-1).requires.push('typo');
  put(file, stringify(base));
  assert.throws(() => plan(dir), /前置工件必须先声明 typo/);
});

test('交付范围改变须复核需求，来源明确且范围未变的单元保留版本', async (t) => {
  const { dir, put, config } = fixture(t);
  const units = { 'order-view-list': 'spec', 'order-service-edit': 'spec' };
  config({ ...copy, units });
  put('proposal.md', [
    '### 2.1 能力清单', '', '| 编号 | 能力名称 | 优先级 |', '|---|---|---|',
    '| CAP-1 | 查看订单 | P1 |', '| CAP-2 | 编辑订单 | P1 |', '',
    '### CAP-1：查看订单', '- 验收要点：列表展示订单', '',
    '### CAP-2：编辑订单', '- 验收要点：订单可更新', '',
    '### 5.1 实现单元', '', '| 类型 | 实现单元 ID | 需求来源 |', '|---|---|---|',
    '| 修改 | order-view-list | CAP-1 |', '| 修改 | order-service-edit | CAP-2 |',
  ].join('\n'));
  const initial = (await advance(dir)).ready[0];
  const approval = { version: initial.version, evidence: { product: '核实单元范围' } };
  await accept(dir, 'proposal', approval);
  const before = plan(dir);
  config({ ...copy, units: { ...units, 'order-view-list': 'prototype' } });
  const after = plan(dir);
  assert.equal(after.ready[0].stale, true);
  assert.notEqual(after.nodes[1].version, before.nodes[1].version);
  assert.equal(after.nodes[2].version, before.nodes[2].version);
  await advance(dir);
  await assert.rejects(accept(dir, 'proposal', approval), /当前版本/);
});

test('未确认和过期的审核均不能解锁下游，重新审核后才推进', async (t) => {
  const { dir, put, config } = fixture(t);
  config(copy);
  put('proposal.md', proposalFor('order-view-list'));
  const proposal = (await advance(dir)).ready[0];
  await assert.rejects(accept(dir, 'proposal', proposal), /确认记录/);
  const approval = { version: proposal.version, evidence: { product: '确认记录' } };
  await accept(dir, 'proposal', approval);
  assert.equal(plan(dir).ready[0].id, 'tasks');
  put('tasks.md', '## 1. 订单\n- [ ] 1.1 配置\n  文件：src/order.ts\n  依赖：无\n  引用：proposal.md :: "order-view-list"\n  验证：订单标题符合需求');
  await accept(dir, 'tasks', { version: plan(dir).ready[0].version, evidence: { plan: '计划审核' } });
  assert.equal(plan(dir).phase, 'apply');
  const tasks = read(path.join(dir, 'tasks.md'));
  put('tasks.md', tasks.replace('[ ]', '[x]'));
  assert.equal(plan(dir).phase, 'apply');
  put('tasks.md', tasks.replace('order.ts', 'invoice.ts'));
  assert.equal(plan(dir).phase, 'planning');
  put('tasks.md', tasks);
  put('proposal.md', '# 数量限制\n\n' + proposalFor('order-view-list'));
  assert.equal(plan(dir).nodes[1].state, 'blocked');
  await assert.rejects(accept(dir, 'proposal', approval), /当前版本/);
  const revised = await accept(dir, 'proposal', { ...approval, version: plan(dir).ready[0].version });
  assert.equal(revised.revised, true);
  assert.equal(plan(dir).ready[0].state, 'revise');
});

test('一条文案任务可验收，跨进程复用仅对已确认的实现和计划有效', async (t) => {
  const { dir, project, put, config } = fixture(t);
  config(copy);
  const proposal = ['### 2.1 能力清单', '', '| 编号 | 名称 | 优先级 |', '|---|---|---|', '| CAP-1 | 查询订单 | P1 |',
    '', '### CAP-1 查询订单', '验收要点：列表标题显示我的订单', '', '### 5.1 实现单元', '',
    '| 类型 | 实现单元 ID | 需求来源 | 变更说明 |', '|---|---|---|---|', '| 修改 | order-view-list | CAP-1 | 订单改为我的订单 |'].join('\n');
  const document = put('proposal.md', proposal);
  const docCheck = JSON.parse(execFileSync(process.execPath, [path.join(here, 'check-doc.mjs'), document], { encoding: 'utf8' }));
  assert.equal(docCheck.ok, true);
  // proposal 残留 [待确认] 时 advance 自动阻断
  put('proposal.md', proposal + '\n\n[待确认: 标题文案]');
  assert.equal((await advance(dir)).ok, false);
  put('proposal.md', proposal);
  const node = (await advance(dir)).ready[0];
  await accept(dir, 'proposal', { version: node.version, evidence: { product: '确认仅改标题' } });
  const task = '## 1. 订单\n- [ ] 1.1 实现标题\n  文件：src/order.ts\n  依赖：无\n  引用：proposal.md :: "order-view-list"\n  验证：打开列表看到我的订单';
  put('tasks.md', task);
  await accept(dir, 'tasks', { version: plan(dir).ready[0].version, evidence: { plan: '审核通过' } });
  assert.throws(() => acceptance(dir, project), /完成全部任务/);
  put('tasks.md', task.replace('[ ]', '[x]'));
  put('../../../src/order.ts', '我的订单');
  const waiting = acceptance(dir, project);
  assert.equal(waiting.accepted, false);
  const approval = { version: waiting.version, verification: '核实页面标题和点击行为', confirmation: '用户确认验收' };
  assert.throws(() => acceptance(dir, project, { ...approval, confirmation: ' ' }), /验收记录/);
  const command = [path.join(here, 'evidence.mjs'), 'acceptance', dir, project];
  const saved = execFileSync(process.execPath, [...command, '-'], { input: JSON.stringify(approval) });
  assert.equal(JSON.parse(saved).written, true);
  put('../../../src/unrelated.ts', '无关');
  const response = execFileSync(process.execPath, command);
  assert.deepEqual(JSON.parse(response).evidence, approval);
  put('../../../src/order.ts', '其他标题');
  assert.equal(acceptance(dir, project).stale, true);
  assert.throws(() => acceptance(dir, project, approval), /当前版本/);
  put('tasks.md', task);
  assert.throws(() => acceptance(dir, project), /完成全部任务/);
  put('proposal.md', proposal.replace('我的订单', '订单记录'));
  assert.throws(() => acceptance(dir, project), /规划和审核/);
});

test('缺失文件须明确确认删除，脚手架目录内变动会使验收过期', async (t) => {
  const { dir, project, put, config } = fixture(t);
  config(copy);
  put('proposal.md', proposalFor('order-view-list'));
  const node = (await advance(dir)).ready[0];
  await accept(dir, 'proposal', { version: node.version, evidence: { product: '替换旧页面' } });
  put('tasks.md', '## 1. 页面\n- [x] 1.1 配置目录并移除旧入口\n  文件：src/list, src/old.ts\n  依赖：无\n  引用：proposal.md :: "order-view-list"\n  验证：只有新入口');
  await accept(dir, 'tasks', { version: plan(dir).ready[0].version, evidence: { plan: '审核通过' } });
  put('../../../src/list/page.ts', '订单');
  const { version, missing } = acceptance(dir, project);
  assert.deepEqual(missing, ['src/old.ts']);
  const approval = { version, verification: '检查入口', confirmation: '确认删除并验收' };
  assert.throws(() => acceptance(dir, project, approval), /删除/);
  assert.equal(acceptance(dir, project, { ...approval, deleted: missing }).accepted, true);
  put('../../../src/list/page.ts', '改名');
  assert.equal(acceptance(dir, project).stale, true);
});

const cases = ['## 测试规划总表', '', '| TC-ID | 测试点 | 优先级 | 关联场景/来源 |', '|---|---|---|---|',
  '| TC-IT.1 | 下单 | P0 | CAP-1 |', '', '### 统计概览', '', '| 类型 | 数量 |', '|---|---|', '| old | 0 |',
  '', '### TC-IT.1: 下单', '', '| 步骤 | 预期 |', '|---|---|', '| 1 | 成功 |', '', '## 测试覆盖概览',
  '', '| 测试类型 | 数量 |', '|---|---|', '| old | 0 |'].join('\n');

test('框架全绿仍要阻止未决预期冲突，解决后需重测', (t) => {
  const { dir, put } = fixture(t);
  put('testcase.md', cases);
  put('order.ts', '立即取消');
  put('order.test.ts', '取消测试');
  const expected = [{ id: 'TC-IT.1', file: 'order.test.ts' }];
  const run = { sources: ['order.ts'], expected, conflicts: ['TC-IT.1 待审批还是立即取消'] };
  const { version } = snapshot(dir, dir, run);
  put('test-report.md', version);
  const results = { version, actual: [{ ...expected[0], status: 'passed' }] };
  const blocked = verify(dir, dir, run, results);
  assert.equal(blocked.ok, false);
  assert.deepEqual(blocked.conflicts, run.conflicts);
  assert.equal(verify(dir, dir, { ...run, conflicts: [] }, results).stale, true);
  const clean = { ...run, conflicts: [] };
  const prior = { actual: results.actual, version: snapshot(dir, dir, clean).version };
  put('test-report.md', prior.version);
  assert.equal(verify(dir, dir, clean, prior).ok, true);
  assert.equal(verify(dir, dir, run, prior).ok, false);
  assert.equal(verify(dir, dir, clean, prior).stale, true);
});

test('已通过后出现冲突，跨进程清空冲突不能恢复旧报告，重跑后才能放行', (t) => {
  const { dir, put } = fixture(t);
  put('testcase.md', cases);
  put('order.test.mjs', "import test from 'node:test'; test('TC-IT.1 下单', () => {});");
  const input = { framework: 'node', sources: ['testcase.md'], expected: [{ id: 'TC-IT.1', file: 'order.test.mjs' }] };
  const runner = path.resolve(here, '../../../../skills/pmcoder-test-runner/scripts');
  const run = (raw) => {
    const out = execFileSync(process.execPath, [path.join(runner, 'run-tests.mjs'), path.dirname(here), dir, dir, raw,
      process.execPath, '--test', '--test-reporter=' + path.join(runner, 'node-reporter.mjs'), 'order.test.mjs'], { cwd: dir });
    put('test-report.md', JSON.parse(out).version);
  };
  const check = () => execFileSync(process.execPath, [path.join(here, 'evidence.mjs'), 'verify', dir, dir]);
  put('test-plan.json', JSON.stringify(input));
  run('first.json');
  assert.equal(JSON.parse(check()).ok, true);
  put('test-plan.json', JSON.stringify({ ...input, conflicts: ['审批规则不明确'] }));
  assert.throws(check, (e) => JSON.parse(e.stdout).conflicts.length === 1);
  put('test-plan.json', JSON.stringify(input));
  assert.throws(check, (e) => JSON.parse(e.stdout).stale);
  run('second.json');
  assert.equal(JSON.parse(check()).ok, true);
});

test('复用同版本的检查，改动来源或产物后重查，独立审核始终必需', async (t) => {
  const { dir, put, config } = fixture(t);
  config({ ...copy, artifacts: ['testcase.md'], sources: { testcase: ['rules.md'] } });
  put('../../../rules.md', '订单校验');
  put('proposal.md', proposalFor('order-view-list'));
  const node = (await advance(dir)).ready[0];
  await accept(dir, node.id, { version: node.version, evidence: { product: '需求通过' } });
  put('testcase.md', cases);
  const running = advance(dir);
  put('testcase.md', cases.replace('成功', '检查期间替换'));
  const interrupted = await running;
  assert.equal(interrupted.ok, false);
  assert.match(interrupted.reports[0].message, /检查期间/);
  assert.equal(interrupted.ready[0].checked, false);
  put('testcase.md', cases);
  const first = await advance(dir);
  assert.equal(first.reports[0].reused, false);
  assert.equal(first.ready[0].state, 'review');
  assert.equal((await advance(dir)).reports[0].reused, true);
  const approval = { version: first.ready[0].version, evidence: { coverage: '独立审核' } };
  await assert.rejects(accept(dir, 'testcase', { version: approval.version }), /确认记录/);
  put('../../../rules.md', '订单限额');
  await assert.rejects(accept(dir, 'testcase', approval), /当前版本/);
  assert.equal((await advance(dir)).reports[0].reused, false);
  put('testcase.md', cases.replace('成功', '成功并扣款'));
  const latest = await advance(dir);
  assert.equal(latest.reports[0].reused, false);
  assert.equal(latest.ready[0].checked, true);
  const pending = accept(dir, 'testcase', { ...approval, version: latest.ready[0].version });
  put('testcase.md', cases);
  await assert.rejects(pending, /检查期间/);
  const refreshed = await advance(dir);
  const accepted = await accept(dir, 'testcase', { ...approval, version: refreshed.ready[0].version });
  assert.equal(accepted.reused, true);
  assert.equal(accepted.ready[0].id, 'tasks');
  const original = readState(dir).nodes.testcase;
  const versions = plan(dir).nodes.map((n) => n.version);
  writeState(dir, (s) => ({ ...s, nodes: { ...s.nodes, testcase: { ...original, checked: '其他工具版本' } } }));
  const waiting = plan(dir);
  assert.deepEqual(waiting.nodes.map((n) => n.version), versions);
  assert.equal(waiting.ready[0].state, 'check');
  assert.equal(waiting.nodes.at(-1).state, 'blocked');
  const rerun = await advance(dir);
  assert.equal(rerun.reports[0].reused, false);
  assert.equal(rerun.ready[0].id, 'tasks');
  assert.deepEqual(readState(dir).nodes.testcase, original);
});

test('派生区域写回幂等，保留详细用例和原有额外内容', (t) => {
  const { put } = fixture(t);
  const file = put('testcase.md', cases);
  assert.equal(derive('tests', file, null, '--check').ok, false);
  assert.equal(derive('tests', file, null, '--write').written, true);
  assert.equal(derive('tests', file, null, '--write').written, false);
  assert.match(read(file), /1 \| 成功/);
});

test('真实 Node 运行自动采集报告，文件替换与旧报告都不能通过', (t) => {
  const { dir, put } = fixture(t);
  put('testcase.md', cases);
  put('order.test.mjs', "import test from 'node:test'; test('TC-IT.1 下单', () => {});");
  const config = { framework: 'node', sources: ['testcase.md'], expected: [{ id: 'TC-IT.1', file: 'order.test.mjs' }] };
  put('test-plan.json', JSON.stringify(config));
  const installed = path.join(dir, '测试 技能');
  cpSync(path.resolve(here, '../../../../skills/pmcoder-test-runner/scripts'), installed, { recursive: true });
  const runTests = () => JSON.parse(execFileSync(process.execPath, [
    path.join(installed, 'run-tests.mjs'), path.join(dir, '../../schemas/pmcoder-spec-driven'), dir, dir, 'raw.json',
    process.execPath, '--test', '--test-reporter=' + path.join(installed, 'node-reporter.mjs'), 'order.test.mjs',
  ], { cwd: dir, encoding: 'utf8' }));
  const result = runTests();
  assert.equal(result.ok, true);
  put('test-report.md', result.version);
  const results = readState(dir).tests;
  assert.equal(verify(dir, dir, config, results).ok, true);
  put('raw.json', '[]');
  assert.equal(verify(dir, dir, config, results).ok, false);
  assert.throws(runTests, (error) => JSON.parse(error.stdout).message.includes('本轮独有'));
});

test('省略 test-plan.json 时从 tasks.md 自动推导清单并写入 .pmcoder/runs', (t) => {
  const { dir, project, put } = fixture(t);
  put('testcase.md', cases);
  put('../../../package.json', JSON.stringify({ scripts: { test: 'node --test' } }));
  put('../../../src/order.mjs', 'export const ok = true;\n');
  put('../../../src/order.test.mjs', "import test from 'node:test'; test('TC-IT.1 下单', () => {});\n");
  put('tasks.md', '## 1. 订单\n- [x] 1.1 测试\n  文件：src/order.mjs, src/order.test.mjs\n  依赖：无\n  引用：testcase.md :: "TC-IT.1"\n');
  const autoPlan = resolveTestPlan(dir, project);
  assert.equal(autoPlan.framework, 'node');
  assert.deepEqual(autoPlan.expected, [{ id: 'TC-IT.1', file: 'src/order.test.mjs' }]);
  const runner = path.resolve(here, '../../../../skills/pmcoder-test-runner/scripts');
  const result = JSON.parse(execFileSync(process.execPath, [
    path.join(runner, 'run-tests.mjs'), path.join(dir, '../../schemas/pmcoder-spec-driven'), dir, project, '-',
    process.execPath, '--test', '--test-reporter=' + path.join(runner, 'node-reporter.mjs'), 'src/order.test.mjs',
  ], { cwd: project, encoding: 'utf8' }));
  assert.equal(result.ok, true);
  assert.match(result.raw, /^\.pmcoder\/runs\//);
  assert.equal(verify(dir, project, autoPlan, readState(dir).tests).ok, true);
});

test('accept 保存需求快照，修订后 impact 自动识别变更与需重开的下游任务', async (t) => {
  const { dir, put, config } = fixture(t);
  config({ template: 'proposal', units: { 'order-service-edit': 'spec' }, artifacts: [] });
  const baseDoc = proposalFor('order-service-edit');
  put('proposal.md', baseDoc);
  const first = (await advance(dir)).ready[0];
  await accept(dir, 'proposal', { version: first.version, evidence: { product: '需求通过' } });
  put('specs/order-service-edit/spec.md', '# 服务\n校验 demo:CAP-1/BR-01');
  put('tasks.md', [
    '## 1. 服务',
    '- [x] 1.1 实现服务', '  文件：src/order.ts', '  依赖：无', '  引用：specs/order-service-edit/spec.md :: "服务"',
    '- [x] 1.2 组装导出', '  文件：src/index.ts', '  依赖：1.1', '  引用：proposal.md :: "order-service-edit"',
  ].join('\n'));
  put('proposal.md', baseDoc.replace('保持口径一致', '上限调整为 100'));
  const report = impact(dir);
  assert.deepEqual(report.units[0].related, ['demo:CAP-1/BR-01']);
  assert.deepEqual(report.reopenTasks, ['1.1', '1.2']);
});

test('能力级修订沿引用失效，共享上下文修订影响所有单元', (t) => {
  const { dir, put, config } = fixture(t);
  config({ template: 'proposal', units: { 'order-service-edit': 'spec', 'inventory-service-edit': 'spec' }, artifacts: ['testcase.md'] });
  const source = ['# 共享约束', '', '### 5.1 实现单元', '', '| 类型 | 实现单元 ID | 需求来源 |', '|---|---|---|',
    '| 新增 | order-service-edit | CAP-1 |', '| 新增 | inventory-service-edit | CAP-2 |', '',
    '### CAP-1 订单', '', '- BR-01：阈值 1', '', '### CAP-2 库存', '', '- BR-01：保留'].join('\n');
  const versions = (value) => {
    put('proposal.md', value);
    return plan(dir).nodes.map((n) => n.version);
  };
  const before = versions(source);
  const after = versions(source.replace('阈值 1', '阈值 200'));
  assert.notEqual(before[1], after[1]);
  assert.equal(before[2], after[2]);
  const row = versions(source.replace('新增 | order-service-edit', '修改 | order-service-edit'));
  assert.notEqual(before[1], row[1]);
  assert.equal(before[2], row[2]);
  const missing = source.replace('CAP-2 |', '待核实 |');
  assert.notEqual(versions(missing)[2], versions(missing.replace('阈值 1', '阈值 2'))[2]);
  assert.notEqual(before[2], versions(source.replace('共享约束', '新约束'))[2]);
  put('specs/inventory-service-edit/spec.md', '依赖 demo:CAP-1/BR-01');
  assert.notEqual(versions(source)[2], versions(source.replace('阈值 1', '阈值 2'))[2]);
});

test('接口和 ER 图只覆盖派生区域，再次运行无变化', (t) => {
  const { put } = fixture(t);
  const api = put('api.md', ['## 接口总览', '', '| 编号 | 接口 |', '|---|---|', '',
    '## 接口详细定义', '', '#### API-001 `GET /orders`', '', '- 类型：Query', '- 调用方：order-view-list',
    '- 调用语义：取订单', '- 认证：Bearer'].join('\n'));
  const er = put('data-model.md', ['## 文档信息', '- **实体总数：** 0 个', '', '## 1. ER 关系图 (Mermaid)', '',
    '~~~mermaid', 'erDiagram', '~~~', '', '## 2. 数据字典', '### 2.1 Order', '',
    '| 字段名 | 类型 | 约束 | 描述 |', '|---|---|---|---|', '| id | int | PK | 编号 |'].join('\n'));
  for (const [type, file] of [['api', api], ['er', er]]) {
    assert.equal(derive(type, file, null, '--write').written, true);
    assert.equal(derive(type, file, null, '--check').ok, true);
  }
  assert.match(read(er), /int id PK/);
  assert.match(read(api), /取订单/);
});

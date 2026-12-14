// 验证规约汇总、变更影响追踪和测试证据校验。

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { apiSummary, derive, erDiagram, testSummary } from './derive.mjs';
import { impact } from './impact.mjs';
import { snapshot, verify } from './evidence.mjs';

function fixture(t) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'workflow-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'openspec/changes/demo');
  const put = (name, content) => {
    const file = path.join(dir, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
    return file;
  };
  return { dir, put };
}

test('直接交付任务的单元必须引用需求并提供验收方法', (t) => {
  const { dir, put } = fixture(t);
  const unit = 'order-view-list';
  put('proposal.md', '| 实现单元 ID |\n|---|\n| ' + unit + ' |');
  const task = '## 1. 订单\n- [ ] 1.1 调整文案\n  引用：proposal.md :: "' + unit + '"';
  put('tasks.md', task);
  assert.equal(impact(dir, {}, [unit]).errors[0].code, 'UNIT_UNCOVERED');
  put('tasks.md', task + '\n  验证：订单页展示确认的按钮文案');
  const result = impact(dir, {}, [unit]);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.unknown, []);
  assert.deepEqual(result.units[0].tasks, ['1.1']);
});

const cases = [
  '| TC-ID | 测试点 | 优先级 | 关联场景/来源 |', '|---|---|---|---|',
  '| TC-IT.1 | 下单 | P0 | CAP-1/BR-01 |', '', '### TC-IT.1: 下单', '',
  '| 步骤 | 预期 |', '|---|---|', '| 1 | 成功 |',
].join('\n');

test('总表有记录但缺少明细、来源或优先级时不能通过', () => {
  assert.deepEqual(testSummary(cases).ids, ['TC-IT.1']);
  assert.match(testSummary(cases).stats, /集成测试/);
  assert.throws(() => testSummary(cases.split('###')[0]), /明细/);
  assert.throws(() => testSummary(cases.replace('P0', '')), /优先级/);
  assert.throws(() => testSummary(cases.replace('CAP-1/BR-01', '')), /来源/);
});

test('接口明细生成总览，校验调用方、错误码和模块已有编号', () => {
  const api = ['#### API-001 `GET /orders`', '', '- **类型：** Query', '- **认证：** Bearer',
    '- **调用方：** order-view-edit', '- **调用语义：** 加载订单'].join('\n');
  const out = apiSummary(api);
  assert.match(out.summary, /order-view-edit/);
  const ipc = api.replace('GET /orders', 'order.query').replace('认证：** Bearer', 'preload 暴露：** window.order.query()');
  assert.match(apiSummary(ipc).summary, /是/);
  assert.throws(() => apiSummary(api + '\n\n' + api), /重复定义/);
  assert.throws(() => apiSummary(api.replace('调用方', '未知')), /调用方/);
  assert.throws(() => apiSummary(api, out.summary.replace('orders', 'items')), /冲突/);
  assert.throws(() => apiSummary(api + '\n\n| code | 触发条件 |\n|---|---|\n| BAD | 超限 |'), /未声明错误码/);
});

test('ER 图要求已确认的基数与有效的外键字段', () => {
  const model = ['### 2.1 Order（订单）', '', '| 字段名 | 类型 | 约束 | 描述 |', '|---|---|---|---|',
    '| id | int | PK | 编号 |', '| parent_id | int | FK Order.id | 母订单 |', '',
    '## 4. 关系约束', '', '| 主实体 | 从实体 | 关系 | 业务说明 |', '|---|---|---|---|',
    '| Order | Order | \\|\\|--o{ | 包含 |'].join('\n');
  assert.match(erDiagram(model).diagram, /Order \|\|--o\{ Order/);
  assert.throws(() => erDiagram(model.replace('Order.id', 'Order.deleted')), /外键/);
  assert.throws(() => erDiagram(model.replace('--o{', '')), /基数/);
});

test('derive 自动扫描多模块主数据模型校验跨模块外键，空汇总表头也能从明细生成', (t) => {
  const { put } = fixture(t);
  put('../../specs/features/users/data-model.md', '## 实体定义\n\n### User\n\n| 字段 | 类型 | 约束 |\n|---|---|---|\n| id | string | PK |\n');
  put('../../specs/features/billing/data-model.md', '## 实体定义\n\n### Invoice\n\n| 字段 | 类型 | 约束 |\n|---|---|---|\n| id | string | PK |\n');
  const dm = put('data-model.md', [
    '## 文档信息', '- **实体总数：** 0 个', '', '## 1. ER 关系图 (Mermaid)', '', '```mermaid', 'erDiagram', '```', '',
    '## 2. 数据字典', '### 2.1 Order', '', '| 字段名 | 类型 | 约束 | 描述 |', '|---|---|---|---|',
    '| id | string | PK | 编号 |', '| user_id | string | FK users.User.id | 下单人 |', '| invoice_id | string | FK billing.Invoice.id | 发票 |',
  ].join('\n'));
  assert.equal(derive('er', dm, null, '--write').ok, true);
  assert.equal(derive('er', dm, null, '--check').ok, true);

  const tc = put('testcase.md', [
    '## 测试规划总表', '', '| TC-ID | 测试点 | 优先级 | 关联场景/来源 |', '|---|---|---|---|', '',
    '### 统计概览', '', '| 类型 | 数量 |', '|---|---|', '',
    '## 功能测试 (FT)', '', '### TC-001.FT.1: 下单主流程', '',
    '- **优先级：** P0', '- **关联场景/来源：** S-001', '',
    '| 步骤 | 测试数据 | 验证要点 |', '|---|---|---|', '| 1 | 有效商品 | 创建成功 |', '',
    '## 测试覆盖概览', '', '| 测试类型 | 用例数量 | 关联来源 | 覆盖范围 |', '|---|---|---|---|',
  ].join('\n'));
  assert.equal(derive('tests', tc, null, '--write').count, 1);
  assert.equal(derive('tests', tc, null, '--check').ok, true);
});

test('编号不变的阈值修改按变更与单元追溯至用例、任务和代码', (t) => {
  const { dir, put } = fixture(t);
  const proposal = '### CAP-1 下单\n\n- BR-01：数量上限 3';
  const old = put('base.md', proposal);
  put('proposal.md', proposal.replace('3', '5'));
  put('specs/order-view-edit/spec.md', '校验 demo:CAP-1/BR-01');
  put('specs/item-view-edit/spec.md', '无变化');
  put('testcase.md', cases);
  put('tasks.md', '## 1. 订单\n- [ ] 1.1 测试\n  文件：order.test.ts\n  引用：testcase.md :: "TC-IT.1"');
  const report = impact(dir, { 'order-view-edit': old, 'item-view-edit': old });
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.units[0].tasks, []);
  assert.deepEqual(report.units[1].related, ['demo:CAP-1/BR-01']);
  assert.deepEqual(report.units[1].files, ['order.test.ts']);
  assert.equal(impact(dir).units[0].changes, null);
  put('proposal.md', proposal + '\n- BR-01：冲突');
  assert.equal(impact(dir).ok, false);
});

test('5.1 修改单行仅关联本单元，能力编号按完整编号匹配', (t) => {
  const { dir, put } = fixture(t);
  const source = ['### 5.1 实现单元', '', '| 实现单元 ID | 需求来源 | 变更说明 |', '|---|---|---|',
    '| a-view-list | CAP-1 | 列表标题 |', '| b-view-list | CAP-10 | 其他 |', '',
    '### CAP-1 列表', '', '- BR-01：阈值 3'].join('\n');
  const old = put('base.md', source);
  put('proposal.md', source.replace('列表标题', '列表文案').replace('阈值 3', '阈值 5'));
  put('specs/a-view-list/spec.md', '# 列表');
  put('specs/b-view-list/spec.md', '# 其他');
  const report = impact(dir, { 'a-view-list': old, 'b-view-list': old });
  assert.deepEqual(report.units[0].related, ['demo:CAP-1/BR-01', '5.1/a-view-list']);
  assert.deepEqual(report.units[1].related, []);
});

test('服务重名须明确单元，字段删除及状态拼写差异须报告', (t) => {
  const { dir, put } = fixture(t);
  put('proposal.md', '### 3.1 Order 状态\n\n| 状态标识 |\n|---|\n| paid |');
  for (const id of ['order', 'item']) put('specs/' + id + '-service-edit/spec.md', '### 3.1 更新 (ID: SVC-001)');
  const file = 'specs/order-view-edit/spec.md';
  const view = '| 后端能力 |\n|---|\n| SVC-001 |';
  put(file, view);
  assert.equal(impact(dir).errors[0].code, 'SVC_AMBIGUOUS');
  put(file, view.replace('SVC', 'order-service-edit:SVC'));
  assert.equal(impact(dir).ok, true);
  put('data-model.md', '### 2.1 Order\n\n| 字段名 |\n|---|\n| status |\n\n### 3.1 状态 (Order.status)\n\n| 枚举值 |\n|---|\n| PAID |');
  put('api.md', '| 字段 | 来源字段 |\n|---|---|\n| total | Order.total |');
  assert.deepEqual(impact(dir).errors.map((e) => e.code), ['ENUM_MISMATCH', 'FIELD_UNKNOWN']);
});

test('文件、报告版本、执行状态必须全部匹配', (t) => {
  const { dir, put } = fixture(t);
  put('testcase.md', cases);
  put('order.ts', 'v1');
  put('order.test.ts', 'test');
  const expected = [{ id: 'TC-IT.1', file: 'order.test.ts' }];
  const plan = { sources: ['order.ts'], expected };
  const { version } = snapshot(dir, dir, plan);
  const result = (actual) => verify(dir, dir, plan, { version, actual });
  const pass = [{ ...expected[0], status: 'passed' }];
  put('test-report.md', 'old');
  assert.equal(result(pass).ok, false);
  put('test-report.md', version);
  assert.equal(result(pass).ok, true);
  assert.equal(result([]).missing.length, 1);
  for (const status of ['failed', 'skipped']) assert.equal(result([{ ...expected[0], status }]).ok, false);
  assert.throws(() => result([...pass, ...pass]), /重复/);
  put('order.ts', 'v2');
  assert.equal(result(pass).stale, true);
});


// 在空项目通过独立进程验证任务进度、恢复与归档。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkServiceSpec } from './check-service-format.mjs';
import { checkModuleSpec } from './check-module-format.mjs';
import { checkTasks } from '../../pmcoder-write-plans/scripts/check-tasks.mjs';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { mergeUnit } from './merge-unit-spec.mjs';

const workspace = path.resolve(import.meta.dirname, '../../pmcoder-write-plans/scripts/workspace.mjs');
function project(t, customRoot) {
  const cwd = realpathSync(mkdtempSync(path.join(tmpdir(), 'pmcoder-workflow-')));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env, PATH: '', PMCODER_ROOT: customRoot };
  const run = (...args) => {
    const child = spawnSync(process.execPath, [workspace, ...args], { cwd, encoding: 'utf8', env });
    assert.ok(child.stdout, child.stderr);
    const result = JSON.parse(child.stdout);
    assert.equal(child.status, result.ok ? 0 : 1, child.stderr);
    return result;
  };
  const { root, active } = run('list');
  assert.deepEqual(active, []);
  assert.equal(existsSync(root), false, '查询不能初始化目录');
  assert.equal(root, path.join(cwd, customRoot ?? 'openspec'));
  return { root, run };
}

test('归档拒绝同名历史及越界路径，保留两边文件', (t) => {
  const { root, run } = project(t);
  assert.equal(run('create', '../other').ok, false);
  assert.equal(run('create', '2026-01-01-other').ok, false);
  const { changeRoot } = run('create', 'other');
  const file = path.join(changeRoot, 'tasks.md');
  writeFileSync(file, '- [x] 1. 已验证');
  const history = path.join(root, 'changes/archive/2026-01-01-other');
  mkdirSync(history, { recursive: true });
  assert.equal(run('archive', 'other').errors[0].code, 'CONFLICT');
  assert.ok(existsSync(file));
  assert.ok(existsSync(history));
});

for (const [change, docs] of [['tasks-only', []], ['proposal-backed', ['proposal.md']]]) {
  test(`${change}：任务独立跟踪，恢复和归档保留全部设计资料`, async (t) => {
    const { root, run } = project(t);
    const { changeRoot: dir } = run('create', change);
    assert.deepEqual(run('list').active, [change]);
    assert.equal(run('status', change).errors[0].code, 'FILE_MISSING');
    const resolvedOutputPath = path.join(dir, 'tasks.md');
    for (const file of docs) writeFileSync(path.join(dir, file), '# 使用约束\n');
    const examples = readFileSync(new URL('../../pmcoder-write-plans/references/examples.md', import.meta.url), 'utf8');
    const sample = unified().use(remarkParse).parse(examples).children.find((n) => n.type === 'code' && n.lang === 'markdown');
    const plan = docs.length
      ? '- [x] 1. 明确约束\n- [ ] 2. 实现\n  引用：proposal.md :: "使用约束"\n  验证：运行项目测试并核对退出码。\n'
      : sample.value.replace('[ ]', '[x]');
    writeFileSync(resolvedOutputPath, plan);
    const checked = run('status', change);
    assert.equal(checked.done, 1);
    assert.equal(run('archive', change).errors[0].code, 'INCOMPLETE');
    assert.deepEqual(checked.ready, ['2']);
    writeFileSync(resolvedOutputPath, plan.replace('[ ]', '[x]'));
    const archived = run('archive', change);
    assert.equal(archived.ok, true);
    assert.deepEqual(run('list').archived, [archived.archivedAs]);
    assert.equal(run('create', change).errors[0].code, 'CONFLICT');
    assert.equal(existsSync(dir), false);
    assert.equal(path.dirname(archived.path), path.join(root, 'changes/archive'));
    assert.equal((await checkTasks(archived.path)).done, 2);
    for (const file of docs) assert.equal(readFileSync(path.join(archived.path, file), 'utf8'), '# 使用约束\n');
    assert.equal(existsSync(path.join(archived.path, 'archive-progress.json')), false);
  });
}

test('活跃增量的任务引用能通过规划技能 CLI 定位主规范中保留的行', (t) => {
  const { root } = project(t);
  const dir = path.join(root, 'changes/demo');
  const base = path.join(root, 'specs/features/m/units/u');
  mkdirSync(base, { recursive: true });
  mkdirSync(path.join(dir, 'specs/u'), { recursive: true });
  writeFileSync(path.join(base, 'spec.md'), '# u\n\n## 1. 状态\n\n| ID | 值 |\n|---|---|\n| A | 原文 |\n');
  writeFileSync(path.join(dir, 'specs/u/spec.md'), '# u（增量）\n\n## 1. 状态\n\n| 变更 | ID | 值 |\n|---|---|---|\n| 新增 | NEW-ROW | 新 |\n');
  writeFileSync(path.join(dir, 'tasks.md'), '- [ ] 1. 检查状态\n  引用：specs/u/spec.md :: "A", specs/u/spec.md :: "NEW-ROW"\n');
  const checker = path.resolve(import.meta.dirname, '../../pmcoder-write-plans/scripts/check-tasks.mjs');
  const output = execFileSync(process.execPath, [checker, dir, '--implspec-dir', path.dirname(import.meta.dirname)], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(output).ready, ['1']);
});

test('归档后从原计划仍能核对长期规范锚点', async (t) => {
  const { root, run } = project(t);
  const { changeRoot } = run('create', 'review');
  const mainSpec = path.join(root, 'specs/features/core/units/cli-module-runner/spec.md');
  mkdirSync(path.dirname(mainSpec), { recursive: true });
  writeFileSync(mainSpec, '# 执行器\n\n### 3.1 参数解析 (ID: MOD-001)\n');
  writeFileSync(path.join(changeRoot, 'tasks.md'), '- [x] 1. 核实约束\n  引用：../../specs/features/core/units/cli-module-runner/spec.md :: "MOD-001"\n');
  const archived = run('archive', 'review');
  assert.equal(archived.ok, true);
  assert.equal((await checkTasks(archived.path)).ok, true);
});

test('业务变更：归档后合并单元，规则链接指向永久位置', async (t) => {
  const { root, run } = project(t, 'custom workspace');
  const change = 'refund';
  const id = 'order-service-refund';
  const { changeRoot: dir } = run('create', change);
  const unit = path.join('specs', id);
  mkdirSync(path.join(dir, unit), { recursive: true });
  writeFileSync(path.join(dir, 'proposal.md'), '### FEAT-1 退款\n\n- BR-01：只允许已支付的订单退款。\n');
  writeFileSync(path.join(dir, 'tasks.md'), '- [x] 1. 实现退款\n  引用：specs/order-service-refund/spec.md :: "SVC-001"\n  验证：未支付时拒绝退款。\n');
  writeFileSync(path.join(dir, unit, 'spec.md'), `# 退款服务 (${id})

## 1. 服务概述

服务职责：退款。服务类型：同步。关联实现单元 ID：${id}。关联上游能力：refund:FEAT-1。

## 2. 触发、调度与全局容错

| 属性 | 规则与参数 |
|---|---|
| 触发与调度 | 用户申请 |
| 并发与互斥锁 | 订单锁 |
| 超时与重试策略 | 不重试 |
| 幂等与补偿原则 | 按订单去重 |

## 3. 核心业务逻辑

### 3.1 退款 (ID: SVC-001)

触发条件：提交。前置条件：有订单。状态变更：已支付转已退款。事务边界：单订单。

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束 |
|---|---|---|---|---|
| 1 | 退款 | 订单 | 结果 | refund:FEAT-1/BR-01 |
`);
  const spec = await checkServiceSpec({ unitDir: path.join(dir, unit) });
  assert.equal(spec.ok, true, JSON.stringify(spec.errors));
  assert.equal((await checkTasks(dir)).ok, true);
  assert.equal(run('status', change).done, 1);
  const archived = run('archive', change);
  assert.equal(archived.ok, true);
  const out = path.join(root, 'specs/features/orders/units', id, 'spec.md');
  assert.equal(existsSync(out), false);
  const result = await mergeUnit({ unitDir: path.join(archived.path, unit), outPath: out });
  assert.equal(result.written, true, JSON.stringify(result.errors));
  assert.equal((await checkServiceSpec({ specPath: out })).ok, true);
  assert.ok(readFileSync(out, 'utf8').includes(`changes/archive/${archived.archivedAs}/proposal.md#`));
  assert.equal(existsSync(path.join(archived.path, 'archive-progress.json')), true);
  const resumed = await mergeUnit({ unitDir: path.join(archived.path, unit), outPath: out });
  assert.equal(resumed.skipped, true);
  assert.equal(resumed.written, false);
});

test('无 proposal.md 的模块变更：校验、任务锚点绑定与归档合并闭环', async (t) => {
  const { root, run } = project(t);
  const change = 'cli-runner';
  const id = 'cli-module-runner';
  const { changeRoot: dir } = run('create', change);
  const unit = path.join('specs', id);
  mkdirSync(path.join(dir, unit), { recursive: true });
  writeFileSync(path.join(dir, 'tasks.md'), '- [x] 1. 实现参数解析\n  引用：specs/cli-module-runner/spec.md :: "MOD-001"\n  验证：缺失必填参数时退出码为 2。\n');
  writeFileSync(path.join(dir, unit, 'spec.md'), `# 执行器 (${id})

## 1. 模块概述

* **模块职责：** 解析命令行参数并执行校验任务
* **运行与依赖边界：** 仅依赖 Node.js 24 标准库
* **关联实现单元 ID：** \`${id}\`
* **关联上游能力：** —

## 2. 对外契约与运行约束

### 2.1 外部使用方式

| 使用方式 | 类别 | 输入/触发条件 | 输出/副作用 | 失败表现 |
|:---|:---|:---|:---|:---|
| \`run <target>\` | 子命令 | 目标路径 | JSON 摘要输出到 stdout | 参数缺失退出码 2 |

### 2.2 运行与兼容约束

| 维度 | 约束规则 |
|:---|:---|
| 兼容与扩展边界 | 输出结构保持 \`ok\` 与 \`errors\` 字段稳定 |

## 3. 核心逻辑与不变式

### 3.1 参数解析 (ID: MOD-001)

* **前置条件与不变式：** 错误提示必须包含具体修复动作

**处理规则：**

| 步骤/分支 | 处理内容 | 输入 | 输出 | 校验/约束 |
|:---:|:---|:---|:---|:---|
| 1 | 解析器校验必填参数 | \`argv\` | 选项对象 | 缺失 \`target\` 时返回 \`ARG_MISSING\` 且退出码为 2 |
`);
  const spec = await checkModuleSpec({ unitDir: path.join(dir, unit) });
  assert.equal(spec.ok, true, JSON.stringify(spec.errors));
  assert.equal((await checkTasks(dir)).ok, true);
  const archived = run('archive', change);
  assert.equal(archived.ok, true);
  const out = path.join(root, 'specs/features/cli-runner/units', id, 'spec.md');
  const result = await mergeUnit({ unitDir: path.join(archived.path, unit), outPath: out });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.written, true);
  assert.equal((await checkModuleSpec({ specPath: out })).ok, true);
});

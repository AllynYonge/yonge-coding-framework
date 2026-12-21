// 验证 module 实现规范完整校验、增量合并校验以及缺失字段和重复编号拦截。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkModuleSpec } from './check-module-format.mjs';

function makeWorkspace(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'module-spec-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (rel, content) => {
    const abs = path.join(root, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, content);
    return abs;
  };
  return { root, put };
}

const cliSpec = `# 任务执行器 (cli-module-runner)

## 1. 模块概述

* **模块职责：** 解析命令行参数并输出结构化 JSON 执行结果
* **运行与依赖边界：** 运行于 Node.js 24，零第三方依赖，禁止读取宿主全局状态
* **关联实现单元 ID：** \`cli-module-runner\`
* **关联上游能力：** —

## 2. 对外契约与运行约束

### 2.1 外部使用方式

| 使用方式 | 类别 | 输入/触发条件 | 输出/副作用 | 失败表现 |
|:---|:---|:---|:---|:---|
| \`run <target> [--json]\` | 子命令 | 目标路径与输出标志 | 标准输出 JSON 摘要 | 参数非法退出码 2，执行失败退出码 1 |

### 2.2 运行与兼容约束

| 维度 | 约束规则 |
|:---|:---|
| 兼容与扩展边界 | JSON 顶层字段 \`ok\` 与 \`errors\` 必须保持向后兼容，新增字段只允许追加 |

## 3. 核心逻辑与不变式

### 3.1 参数解析与校验 (ID: MOD-001)

* **前置条件与不变式：** 标准输出只承载结构化结果，诊断日志必须输出到标准错误

**处理规则：**

| 步骤/分支 | 处理内容 | 输入 | 输出 | 校验/约束 |
|:---:|:---|:---|:---|:---|
| 1 | 解析器校验必填位置参数 \`target\` | \`argv\` | 解析后的选项对象 | 缺失 \`target\` 时输出 \`ARG_MISSING\` 并以退出码 2 结束 |
`;

test('无 proposal.md 的完整 module 规范通过格式校验', async (t) => {
  const { put } = makeWorkspace(t);
  const spec = put('openspec/changes/add-cli/specs/cli-module-runner/spec.md', cliSpec);
  const res = await checkModuleSpec({ unitDir: path.dirname(spec) });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.deepEqual(res.stats, { mods: 1, entries: 1, constraints: 1, steps: 1, rules: 0 });
});

test('未填写固定形态的 module 规范可校验规则引用', async (t) => {
  const { put } = makeWorkspace(t);
  put('openspec/changes/lib-parser/proposal.md', '### FEAT-1 解析标题\n\n- BR-01：空输入必须抛出语法错误。\n');
  const libSpec = cliSpec
    .replace('cli-module-runner', 'parser-module-markdown')
    .replace('**关联上游能力：** —', '**关联上游能力：** `lib-parser:FEAT-1`')
    .replace('缺失 `target` 时输出 `ARG_MISSING` 并以退出码 2 结束', '空输入必须抛出语法错误（`lib-parser:FEAT-1/BR-01`）');
  const spec = put('openspec/changes/lib-parser/specs/parser-module-markdown/spec.md', libSpec);
  const res = await checkModuleSpec({ unitDir: path.dirname(spec) });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(res.stats.rules, 2);
});

test('增量 module 规范自动合并主规范并通过格式校验', async (t) => {
  const { put } = makeWorkspace(t);
  put('openspec/specs/features/cli-runner/units/cli-module-runner/spec.md', cliSpec);
  const deltaSpec = `# 任务执行器 (cli-module-runner)（增量）

## 2. 对外契约与运行约束

### 2.1 外部使用方式

| 变更 | 使用方式 | 类别 | 输入/触发条件 | 输出/副作用 | 失败表现 |
|:---|:---|:---|:---|:---|:---|
| 修改 | \`run <target> [--json]\` | | 目标路径、\`--json\` 与 \`--dry-run\` | | |

## 3. 核心逻辑与不变式

### 3.1 参数解析与校验 (ID: MOD-001)

| 变更 | 步骤/分支 | 处理内容 | 输入 | 输出 | 校验/约束 |
|:---|:---:|:---|:---|:---|:---|
| 新增 | 2 | 解析器识别 \`--dry-run\` 开关 | 选项对象 | 只读执行计划 | \`--dry-run\` 生效时禁止写入任何文件 |

### 3.2 只读预演执行 (ID: MOD-002)（新增）

* **前置条件与不变式：** 预演过程不得产生磁盘副作用

**处理规则：**

| 步骤/分支 | 处理内容 | 输入 | 输出 | 校验/约束 |
|:---:|:---|:---|:---|:---|
| 1 | 执行器计算目标变更清单并返回预览结果 | 只读执行计划 | 预览 JSON | 清单为空时返回 \`ok: true\` 且 \`changes: []\` |
`;
  const spec = put('openspec/changes/add-dry-run/specs/cli-module-runner/spec.md', deltaSpec);
  const res = await checkModuleSpec({ unitDir: path.dirname(spec) });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(res.stats.mods, 2);
  assert.equal(res.stats.steps, 3);
});

test('拦截缺失概述字段、缺表、非法与重复 MOD 编号', async (t) => {
  const { put } = makeWorkspace(t);
  const broken = `# 损坏规范 (bad-module-demo)

## 1. 模块概述

* **模块职责：** 示例

## 2. 对外契约与运行约束

这里没有表格。

## 3. 核心逻辑与不变式

### 3.1 缺少编号

没有前置条件也没有表格。

### 3.2 正常一 (ID: MOD-001)

* **前置条件与不变式：** 不变式

| 步骤/分支 | 处理内容 | 输入 | 输出 | 校验/约束 |
|:---:|:---|:---|:---|:---|
| 1 | 动作 | a | b | c |

### 3.3 重复一 (ID: MOD-001)

* **前置条件与不变式：** 不变式

| 步骤/分支 | 处理内容 | 输入 | 输出 | 校验/约束 |
|:---:|:---|:---|:---|:---|
| 1 | 动作 | a | b | c |
`;
  const spec = put('openspec/changes/bad/specs/bad-module-demo/spec.md', broken);
  const res = await checkModuleSpec({ unitDir: path.dirname(spec) });
  assert.equal(res.ok, false);
  const codes = new Set(res.errors.map((e) => e.code));
  for (const code of [
    'OVERVIEW_FIELD_MISSING',
    'ENTRY_TABLE_MISSING',
    'CONSTRAINT_TABLE_MISSING',
    'MOD_ID_INVALID',
    'MOD_ID_DUPLICATE',
    'MOD_FIELD_MISSING',
    'RULE_TABLE_MISSING',
  ]) {
    assert.equal(codes.has(code), true, `expected ${code}, got ${[...codes]}`);
  }
});

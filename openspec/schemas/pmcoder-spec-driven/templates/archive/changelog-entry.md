# 变更记录：{{change-name}}

> 日期：{{date}}

## 变更概要

<!-- 从 proposal.md 提取 2-3 句简要描述 -->

{{summary}}

> 来源：[changes/archive/{{target-name}}/proposal.md](../../../changes/archive/{{target-name}}/proposal.md)

## 架构变更说明

<!-- 仅列出本次实际变更的架构文件，未变更的不列出 -->
<!-- 使用表格形式，每行说明具体变动了什么 -->

### 项目架构

| 章节/位置 | 操作 | 变动说明 | 变更参考 |
|-----------|------|----------|----------|
| {{§N section-name}} | {{新增/更新/删除}} | {{具体变动说明，如：技术栈新增 electron-store 依赖}} | [changes/archive/{{target-name}}/proposal.md#5.6 架构影响分析](../../../changes/archive/{{target-name}}/proposal.md#56-架构影响分析) |

### 系统架构

| 章节/位置 | 操作 | 变动说明 | 变更参考 |
|-----------|------|----------|----------|
| {{§N section-name}} | {{新增/更新/删除}} | {{具体变动说明，如：数据存储补充 SQLite 三张核心表字段定义}} | [changes/archive/{{target-name}}/proposal.md#5.6 架构影响分析](../../../changes/archive/{{target-name}}/proposal.md#56-架构影响分析) |

## 功能模块变更说明

<!-- 每个模块一个子章节，包含涉及的功能实现单元 -->

### {{module-name}}（{{新建/更新}}）

**涉及功能实现单元**：

| 实现单元 ID | 类型 | 操作 | 变更说明 | 变更参考 |
|-------------|------|------|----------|----------|
| `{{unit-id-1}}` | {{view/service}} | {{新增/更新/删除}} | {{变更说明}} | [changes/archive/{{target-name}}/specs/{{unit-id-1}}/spec.md](../../../changes/archive/{{target-name}}/specs/{{unit-id-1}}/spec.md) |
| `{{unit-id-2}}` | {{view/service}} | {{新增/更新/删除}} | {{变更说明}} | [changes/archive/{{target-name}}/specs/{{unit-id-2}}/spec.md](../../../changes/archive/{{target-name}}/specs/{{unit-id-2}}/spec.md) |

---

### {{module-name-2}}（{{新建/更新}}）

<!-- 重复上述结构 -->

## 文件变更

<!-- 补充章节：列出"架构变更说明"和"功能模块变更说明"中未提及的其他文件变更 -->
<!-- 如 ipc.md、data-model.md、tasks.md 等辅助产物 -->

| 文件 | 操作 | 内容说明 |
|------|------|----------|
| [changes/archive/{{target-name}}/ipc.md](../../../changes/archive/{{target-name}}/ipc.md) | {{新建/更新}} | {{接口内容概要}} |
| [changes/archive/{{target-name}}/data-model.md](../../../changes/archive/{{target-name}}/data-model.md) | {{新建/更新}} | {{数据模型概要}} |
| [changes/archive/{{target-name}}/tasks.md](../../../changes/archive/{{target-name}}/tasks.md) | {{新建/更新}} | {{任务清单概要}} |

---
name: openspec-archive-change
description: Archive a completed change in the experimental workflow. Use when the user wants to finalize and archive a change after implementation is complete.
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: "1.0"
  generatedBy: "1.3.0"
---

在实验性工作流中归档已完成的更改。

**输入**：在 `/openspec-archive-change` 之后可选指定更改名称（例如 `/openspec-archive-change add-auth`）。如果省略，则检查是否可以从对话上下文中推断。如果模糊或不明确，您必须提示可用的更改。

**步骤**

1. **如果没有提供更改名称，提示进行选择**

   运行 `openspec list --json` 获取可用更改。使用 **AskUserQuestion 工具** 让用户选择。

   仅显示活动更改（尚未归档）。
   如果可用，包含每个更改所使用的模式。

   **重要提示**：请勿猜测或自动选择更改。始终让用户选择。

2. **检查产物完成状态**

   运行 `openspec status --change "<name>" --json` 检查产物完成情况。

   解析 JSON 以了解：
   - `schemaName`：正在使用的工作流
   - `artifacts`：产物列表及其状态（`done` 或其他）

   **如果任何产物未处于 `done` 状态：**
   - 显示列出未完成产物的警告
   - 提示用户确认是否继续
   - 如果用户确认，则继续

3. **检查任务完成状态**

   读取任务文件（通常为 `tasks.md`）以检查未完成的任务。

   统计标记为 `- [ ]`（未完成）与 `- [x]`（已完成）的任务。

   **如果发现未完成的任务：**
   - 显示显示未完成任务数量的警告
   - 提示用户确认是否继续
   - 如果用户确认，则继续

   **如果不存在任务文件**：继续，不显示任务相关警告。

4. **评估 delta spec 同步状态**

   在 `openspec/changes/<name>/specs/` 检查 delta specs。如果不存在，则继续，不显示同步提示。

   **如果存在 delta specs：**

   **4a. 扫描变更目录**
   - 扫描 `openspec/changes/<name>/` 下的所有文件（`proposal.md`、`arch.md`、`specs/*/spec.md`、`ipc.md`、`data-model.md` 等），确认可用的源文件

   **4b. 评估功能模块同步状态**
   - 扫描 `openspec/specs/features/` 下已有的功能模块目录
   - 解析 `arch.md`（如存在）中的需求拆解表格，识别本次变更涉及的功能实现单元及其所属模块
   - 对每个涉及的功能模块，检查 `openspec/specs/features/{module}/` 下的文件（`requirement.md`、`feature-arch.md`、`ipc.md`/`api.md`、`data-model.md`）是否已包含本次变更的内容
   - 确定哪些模块文件需要新建或更新
   - 在提示之前显示综合摘要（列出各模块的同步状态）

   **提示选项：**
   - 如果需要同步：”立即同步（推荐）”、”归档但不同步”
   - 如果已经同步：”立即归档”、”仍然同步”、”取消”

   如果用户选择同步，使用 Task 工具（subagent_type: “general-purpose”, prompt: “使用 Skill 工具为更改 '<name>' 调用 openspec-sync-specs。Delta spec 分析：<包含分析后的 delta spec 摘要>”）。无论选择如何，都继续归档。

5. **执行归档**

   如果归档目录不存在，则创建它：
   ```bash
   mkdir -p openspec/changes/archive
   ```

   使用当前日期生成目标名称：`YYYY-MM-DD-<change-name>`

   **检查目标是否已存在：**
   - 如果是：失败并报错，建议重命名现有归档或使用不同的日期
   - 如果否：将更改目录移动到归档中

   ```bash
   mv openspec/changes/<name> openspec/changes/archive/YYYY-MM-DD-<name>
   ```

6. **知识沉淀提示**

   检查 `openspec/changes/{name}/learnings-draft.md` 是否存在。

   **如果存在且非空：**
   - 读取草稿内容
   - 对每条条目，用一句话向用户展示摘要
   - 问："要把这些正式沉淀为 knowledge 文档吗？"
     - 是 → 对每条调用 `knowledge-deposit` 技能（根据 suggested tags 如 pitfall/best-practice/pattern/library/technique 归类）
     - 跳过 → 草稿随变更目录一起进入 archive，不丢失

   **如果不存在：** 静默跳过，不提示。

7. **显示总结**

   显示归档完成摘要，包括：
   - 更改名称
   - 所使用的模式
   - 归档位置
   - Spec 同步状态（已同步 / 已跳过同步 / 无 delta specs）
   - 关于任何警告的说明（未完成的产物/任务）

**成功时的输出**

```
## 归档完成

**更改：** <change-name>
**模式：** <schema-name>
**归档至：** openspec/changes/archive/YYYY-MM-DD-<name>/
**Specs：** ✓ 已同步到主要 specs

所有产物已完成。所有任务已完成。
```

**成功时的输出（无 Delta Specs）**

```
## 归档完成

**更改：** <change-name>
**模式：** <schema-name>
**归档至：** openspec/changes/archive/YYYY-MM-DD-<name>/
**Specs：** 无 delta specs

所有产物已完成。所有任务已完成。
```

**带警告的成功输出**

```
## 归档完成（带警告）

**更改：** <change-name>
**模式：** <schema-name>
**归档至：** openspec/changes/archive/YYYY-MM-DD-<name>/
**Specs：** 已跳过同步（用户选择跳过）

**警告：**
- 归档时有 2 个未完成的产物
- 归档时有 3 个未完成的任务
- Delta spec 同步已跳过（用户选择跳过）

如果这不是故意的，请检查归档。
```

**错误时的输出（归档已存在）**

```
## 归档失败

**更改：** <change-name>
**目标：** openspec/changes/archive/YYYY-MM-DD-<name>/

目标归档目录已存在。

**选项：**
1. 重命名现有归档
2. 如果是重复的，删除现有归档
3. 等到不同的日期再归档
```

**护栏**

- 如果未提供，始终提示选择更改
- 使用产物图 (openspec status --json) 进行完成情况检查
- 不要因为警告而阻止归档 - 仅通知并确认
- 移动到归档时保留 .openspec.yaml（它随目录一起移动）
- 显示发生的清晰总结
- 如果请求同步，使用 Skill 工具调用 `openspec-sync-specs`（由 agent 驱动）
- 如果存在 delta specs，在提示之前始终运行同步评估并显示综合摘要

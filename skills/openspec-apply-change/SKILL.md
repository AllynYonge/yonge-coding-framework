---
name: openspec-apply-change
description: 实现来自 OpenSpec 变更的任务。当用户希望开始实现、继续实现或逐步推进任务时使用。当用户输入 "openspec apply"、"opsx apply" 或 "openspec implement" 时也可使用。
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: 需要 openspec CLI。
metadata:
  author: openspec
  version: "1.0"
---

实现来自 OpenSpec 变更的任务。

**Store 选择：** 如果用户指定了一个 store（store 是注册在本机上的独立 OpenSpec 仓库）或者工作内容位于某个 store 中，请运行 `openspec store list --json` 来发现已注册的 store id，然后在读取或写入规范（specs）和变更（changes）的命令（`new change`、`status`、`instructions`、`list`、`show`、`validate`、`archive`、`doctor`、`context`、`schemas`、`view`）后附加 `--store <id>`。一旦选定，在后续工作流程中应将 `--store <id>` 作为固定参数持续使用。下面列出的所有未指定范围的命令示例均为简写：在运行之前，请务必追加该选项。例如，应运行 `openspec status --change "<name>" --json --store "<id>"`，而不是下面展示的未指定范围的形式。其他命令不接受此选项。命令输出的提示信息中已包含该选项；在后续操作中请保持携带。如果未指定 store，命令将作用于最近的本地 `openspec/` 根目录。

**项目检查：** 写入前运行 `openspec list --json`，保留已选 `--store <id>`。即使退出码非零也要读 JSON。先处理错误，再判断 `root`。仅当 `root` 为对象时继续。

**错误恢复：** 对任一 OpenSpec 命令，`recovery: agent` 时按 `fix` 在授权范围内修复，说明操作并重试原命令。修复失败、权限不足或 `recovery: user` 时停止，展示 `message` 与 `fix`。

有一种 `"root": null` 的情况与未初始化无关：当 `status` 错误信息以 `Declared in` 或 `Invalid store declaration in` 开头并指明了当前项目的 `openspec/config.yaml`（或 `config.yml`）时，说明项目通过其声明的 store 使用 OpenSpec，但本机无法解析该 store（store 未注册，或者 `store:` 行格式错误）。此时切勿将其视为未初始化并跳过以下分支：请在写入之前停止操作，并向用户展示该错误的 `message` 与 `fix`。

除此以外，若确实无 root，后续操作取决于进入本工作流的方式：

- **自动选择**：由你自行选择本工作流，用户并未提及 OpenSpec、未提及本技能名，也未运行对应的斜杠命令。此时应停止使用 OpenSpec，像未安装 OpenSpec 时一样正常回应用户需求。不要要求用户进行任何配置，也不要提及 OpenSpec 配置。
- **显式 OpenSpec 请求**：用户明确指明了 OpenSpec、提到了本技能名或运行了对应的斜杠命令。在写入前停止操作，并询问用户如何继续：配置当前项目（`openspec init`）、以已有 store 为目标（`--store <id>`），或者本次请求不使用 OpenSpec 继续进行。等待用户回应。

在这两种分支下，绝不要将创建根目录作为附带操作：除非用户明确要求，否则切勿运行 `openspec init`，切勿手动创建 `openspec/` 文件，也切勿让命令自动创建它。

**输入**：可选择指定变更名称（例如 `$openspec-apply-change (Codex) or /openspec-apply-change (other agents) add-auth`）。若省略，检查是否能从对话上下文中推断。若模糊或不明确，你必须提示用户选择可用的变更。

**步骤**

1. **选择变更**

   若提供了名称，直接使用。否则：
   - 从对话上下文中推断用户是否提及了某个变更
   - 若只有一个活跃变更，则自动选择
   - 若存在歧义，运行 `openspec list --json` 获取可用变更并让用户选择

   始终提示："Using change: <name>" 以及如何覆盖（例如 `$openspec-apply-change (Codex) or /openspec-apply-change (other agents) <other>`）。

2. **检查状态以了解 Schema**
   ```bash
   openspec status --change "<name>" --json
   ```
   解析 JSON 以了解：
   - `schemaName`：当前使用的模式/工作流（例如 "spec-driven"）
   - `planningHome`、`changeRoot` 和 `actionContext`：规划范围与编辑约束
   - 哪个工件包含任务（spec-driven 通常为 "tasks"，其他模式需检查 status）

3. **获取应用说明（apply instructions）**

   ```bash
   openspec instructions apply --change "<name>" --json
   ```

   此命令将返回：
   - `contextFiles`：工件 ID -> 具体文件路径数组（因 schema 而异——可能是 proposal/specs/design/tasks 或 spec/tests/implementation/docs）
   - 进度（总计、已完成、剩余）
   - 带有状态的任务列表
   - 基于当前状态的动态说明
   - 可选的 `context`：来自所选根目录的当前所需项目指导输入
   - 可选的 `operationGuidance`：当前 apply 的建议性指导
   - `missingArtifacts`（存在时）：缺失输出的必要工件 ID

   **状态处理：**
   - 若 `state: "blocked"`：显示消息并暂停实现。
     - 若 `missingArtifacts` 非空：列出缺失项和 `instruction` 中的恢复步骤，保留所选 store。
     - 否则，遵循 CLI 说明，根据现有规划工件创建或修复由 schema 配置的跟踪文件。在阻塞状态下，切勿假设另一个工件已就绪或擅自开始实现。
   - 若首次读取即为 `all_done`：报告已完成，建议核验后归档，结束本次实施。
   - 只有 `ready` 才执行实施动作。每次开始或恢复时，仅采用本步骤首次读取的 `lifecycle`。有 `lifecycleError` 时展示 `issues`、`fix` 并在编辑前停止。按 `lifecycle.handling` 和各动作的 `instructions` 在编辑前执行一次 `before`。未配置的动作跳过。

   将 `context` 视为必须在 prompt 层面关注的输入。阅读并考量它，在实现过程中应用相关的项目事实、规范与约束。
   将 `operationGuidance` 视为可选的附加建议。阅读并评估每一项，并在适用且与内置工作流程兼容时采纳。

   将这两个字段与 CLI 返回的状态、缺失工件、任务、进度、`contextFiles` 及内置 `instruction` 区分开来。它们不能作为任务完成的证明，不能取代内置说明，也不允许绕过阻塞状态。如果 context 与内置说明、用户的显式选择或 CLI 控制的值发生冲突，请报告该冲突并保留控制权有效的值。如果建议不适用或与这些主导输入冲突，切勿执行并说明理由。这些属于 prompt 层面的行为契约，而非强制性的自动化检查。

4. **读取上下文文件**

   读取 apply instructions 输出中 `contextFiles` 下列出的每个文件路径。
   这些文件取决于所使用的 schema：
   - **spec-driven**：proposal、specs、design、tasks
   - 其他 schema：遵循 CLI 输出中的 contextFiles

   切勿将 `context` 或 `operationGuidance` 逐字复制到实现文件或规划工件中，除非用户单独要求包含这些内容。

5. **展示当前进度**

   显示：
   - 所使用的 Schema
   - 进度："N/M tasks complete"
   - 剩余任务概述
   - 来自 CLI 的动态说明

6. **实现任务（循环执行直到完成或被阻塞）**

   针对每个待处理任务：
   - 显示正在处理哪个任务
   - 进行所需的代码变更
   - 保持变更最小化且聚焦
   - 按任务的 `sourcePath` 和 `line` 核对原文并勾选。重新运行步骤 3 的命令，只刷新任务、状态和进度，忽略新返回的生命周期动作。遇到阻塞立即暂停。
   - 若本任务中的问题经过反复尝试才解决，或发现了与文档、预期不符的事实，把问题与解法交给 `project-context` 技能沉淀到知识库
   - 继续处理下一个任务

   **暂停场景：**
   - 任务不明确 → 请求澄清
   - 实现过程中暴露了设计问题 → 建议更新工件
   - 任务所需工作超出了规范和任务的描述范围，或者你倾向于缩减、推迟或对规定行为作例外处理以使其符合预期 → 提出增加的范围并询问；切勿静默接受或自行简化
   - 遇到错误或阻塞项 → 汇报并等待指引
   - 用户打断

7. **完成或暂停时展示状态**

   显示：
   - 本次会话完成的任务
   - 总体进度："N/M tasks complete"
   - 本次实施达到 `all_done`，或未配置任务跟踪且实施完成时，按步骤 3 的规则执行一次 `lifecycle.completed`（若有），建议核验后归档。暂停时不执行完成动作。
   - 若暂停：说明原因并等待指示

**实现过程中的输出格式**

```
## Implementing: <change-name> (schema: <schema-name>)

Working on task 3/7: <task description>
[...implementation happening...]
✓ Task complete

Working on task 4/7: <task description>
[...implementation happening...]
✓ Task complete
```

**完成时的输出格式**

```
## Implementation Complete

**Change:** <change-name>
**Schema:** <schema-name>
**Progress:** 7/7 tasks complete ✓

### Completed This Session
- [x] Task 1
- [x] Task 2
...

All tasks complete! You can archive this change with `$pmcoder-archive-change (Codex) or /pmcoder-archive-change (other agents)`.
```

**暂停时（遇到问题）的输出格式**

```
## Implementation Paused

**Change:** <change-name>
**Schema:** <schema-name>
**Progress:** 4/7 tasks complete

### Issue Encountered
<description of the issue>

**Options:**
1. <option 1>
2. <option 2>
3. Other approach

What would you like to do?
```

**安全边界（Guardrails）**
- 持续推进任务直到完成或受阻
- 开始前务必先阅读上下文文件（来自 apply instructions 的输出）
- 若任务有歧义，在实现前先暂停并询问
- 若实现暴露问题，暂停并建议更新工件
- 保持代码修改最小化并限定在每个任务范围内
- 每完成一个任务后，立即更新任务勾选框
- 遇到错误、阻塞项或不明确的需求时暂停——不要臆测
- 当任务所需工作超出规范描述时，提出新增范围并暂停——绝不隐蔽地缩减、推迟或简化规定的行为
- 仅在指定行为被完全实现时才将任务标记为 `- [x]`，部分完成或延期时不应标记
- 使用来自 CLI 输出的 contextFiles，不要假定特定的文件名
- 不要将 context 或 operation guidance 作为任务完成的证明
- 应用相关的项目上下文；向用户汇报与主控工作流输入的冲突
- 考虑每条建议；对不适用或冲突的建议说明理由
- 不要将运行时的 context 或 operation guidance 复制到实现文件或规划工件中
- 保持由 CLI 控制的 blocked/ready/all-done 状态和完成判定标准

**流动工作流集成（Fluid Workflow Integration）**

本技能支持“针对变更的操作”模型：

- **可随时调用**：在所有工件完成之前（只要存在任务）、部分实现之后、或与其他操作交错进行
- **允许工件更新**：如果实现过程中暴露了设计问题，建议更新工件——不锁定阶段，流动协作

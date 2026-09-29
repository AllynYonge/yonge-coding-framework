---
name: openspec-archive-change
description: Archive a completed OpenSpec change in the experimental workflow. Use when the user wants to finalize and archive a change after implementation is complete. Also use when the user says "openspec archive" or "opsx archive".
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: "1.0"
  generatedBy: "1.13.2"
---
在实验性工作流中归档已完成的变更。

**存储库（Store）选择：**如果用户指定了存储库（存储库是指在当前机器上注册的独立 OpenSpec 代码仓库）或当前工作位于其中，运行 `openspec store list --json` 来发现已注册的存储库 ID，然后在读取或写入规范及变更的命令（`new change`、`status`、`instructions`、`list`、`show`、`validate`、`archive`、`doctor`、`context`、`schemas`、`view`）后传入 `--store <id>`。一旦选定，在工作流的后续部分将 `--store <id>` 视为持久保留的参数。下文中所有未加限定范围的命令示例均为简写：在运行之前，请附加该标志。例如，应运行 `openspec status --change "<name>" --json --store "<id>"`，而不是下文所示的未限定形式。其他命令不接受该标志。命令打印的提示信息已带有该标志；请在后续操作中继续保留。如果不指定存储库，命令将在最近的本地 `openspec/` 根目录下执行。

**项目检查：**这些步骤要求项目已在使用 OpenSpec。在首个执行写入操作的步骤（`new change`、`archive`、`sync specs`，或编写工件文件）之前，请确认项目存在根目录：运行 `openspec list --json`（若已选择存储库，则带上 `--store <id>`，因为此时存储库即为根目录）并读取 `root`。存在根对象表示项目已配置完毕。`"root": null` 表示未配置——当前不存在 `openspec/` 目录，且像 `openspec new change` 这样的写入操作会附带创建该目录。该命令还会以非零状态退出，这属于正常反馈而非 CLI 故障，因此请读取 JSON 数据，而不是重试或尝试绕过。

有一种 `"root": null` 与配置无关：当 `status` 错误消息以 `Declared in` 或 `Invalid store declaration in` 开头并指明本项目的 `openspec/config.yaml`（或 `config.yml`）时，说明该项目确实通过其声明的存储库使用了 OpenSpec，但当前机器无法解析该存储库（存储库未注册，或 `store:` 配置行格式错误）。切勿将其视为未初始化而跳过以下分支：在写入前停止操作，并向用户展示该错误的 `message` 与 `fix`。

否则，在没有根目录的情况下，后续操作取决于进入本工作流的方式：

- **自动选择**：由你自行选择本工作流，用户并未提及 OpenSpec、未提及本技能，也未运行其斜杠命令。停止使用 OpenSpec，按未安装 OpenSpec 的常规方式正常回答请求。不要要求用户进行任何配置，也不要提及 OpenSpec 配置。
- **显式 OpenSpec 请求**：用户指明了 OpenSpec、提及了本技能，或运行了其斜杠命令。在写入前停止操作，并询问用户后续如何处理：配置本项目（`openspec init`）、以用户已有的存储库为目标（`--store <id>`），或在本次请求中不使用 OpenSpec 继续进行。等待用户答复。

在这两个分支中，切勿顺带创建根目录：在用户明确要求之前不要运行 `openspec init`，不要手动创建 `openspec/` 文件，也不要让任何命令自动创建它。

`<capability-path>` 是相对于 `specs/` 的规范目录（例如 `user-auth` 或 `identity/user-auth`）。在解析增量规范对应的主规范时，请保留其完整路径。

**输入**：可选在 `/opsx-archive` 后指定变更名称（例如 `/opsx-archive add-auth`）。若省略，检查是否能从对话上下文中推断。若不明确或存在歧义，必须提示用户选择可用变更。
**提供的参数**：$@

**步骤**

1. **选择变更**

   若提供了名称，直接使用。否则：
   - 如果用户提到了变更，从对话上下文中推断
   - 若仅存在一个活跃变更，则自动选择
   - 若存在歧义，运行 `openspec list --json` 获取可用变更并让用户选择一个

   提示用户时，仅展示活跃的变更（尚未归档的变更）。
   若可用，附带展示每个变更所使用的模式。

   始终声明："使用变更：<name>" 以及如何覆盖（例如 `/opsx-archive <other>`）。

   **在现有的归档检查之前加载当前的归档输入：**

   在解析出所选变更与规划根目录后，运行：
   ```bash
   openspec instructions archive --change "<name>" --json
   ```
   在此命令上保留相同的已选根目录标志。此查询仅供参考且是可选的：它仅提供额外的提示输入，因此绝不能阻塞归档流程。如果它以非零状态退出或返回无效的 JSON（例如在尚不支持此命令的旧版 CLI 上），请在没有 context 和 operationGuidance 的情况下继续归档工作流。不要报错，也不要停止。

   成功的响应可能会省略这两个可选字段。将 `context` 视为必须关注的提示层级输入：阅读并考量它，并应用相关的项目事实、约定与约束条件。将 `operationGuidance` 视为可选的附加建议：阅读并考量每一项，并遵循适用且与内置归档工作流兼容的条目。

   将这两个字段与内置步骤、用户的明确选择、已解析的路径、CLI 检查以及命令约定区分开来。如果 context 与这些控制性输入之一冲突，报告冲突并保留控制值。如果指导不适用或与控制性输入冲突，不要遵循它并说明原因。不要从任一字段中推断替代路径、跳过提示或标志，也不要将它们的文本原样复制到规范、变更工件或归档摘要中，除非用户单独要求这样做。这些属于提示词层级的行为约定，并非强制性检查。

2. **检查工件完成状态**

   运行 `openspec status --change "<name>" --json` 检查工件完成情况。

   解析 JSON 以了解：
   - `schemaName`：当前使用的工作流
   - `planningHome`、`changeRoot`、`artifactPaths` 和 `actionContext`：路径与范围上下文
   - `artifacts`：工件列表及其状态（`done`、`skipped` 或其他）

   **若有任何工件既非 `done` 也非 `skipped`**（跳过的工件满足要求——变更声明了 skip_specs）：
   - 显示列出未完成工件的警告
   - 提示用户确认是否继续
   - 若用户确认，则继续

3. **检查任务完成状态**

   使用相同的已选根目录标志运行 `openspec list --json`，并在 `changes` 中找到其 `name` 与所选变更完全匹配的条目。
   要求必须恰好有一个匹配项，且 `totalTasks` 和 `completedTasks` 为非负整数，满足 `completedTasks <= totalTasks`。CLI 会解析该模式跟踪的任务文件，包括自定义工件名称、输出路径和通配符匹配（globs）。
   未完成的任务数 = `totalTasks - completedTasks`。

   不要从工件状态或顶层缺少 `tasks.md` 来推断任务已完成。如果查询失败、返回无效 JSON、遗漏或重复了所选变更，或者返回了无效的计数，请在同步或归档之前报告问题并停止。
   CLI 仅将 `x`/`X` 勾选标记计为已完成；其他标记（包括无法识别的标记）均保持为未完成。

   **若发现未完成的任务：**
   - 显示展示未完成任务数量的警告
   - 提示用户确认是否继续
   - 若用户确认，则继续

   **若 `totalTasks` 为零：**继续进行，无需显示任务相关的警告。

4. **评估功能模块与架构规范同步状态**

   **4a. 扫描变更目录工件**
   扫描 `<changeRoot>` 下的所有可用工件（`proposal.md`、`specs/*/spec.md`、`ipc.md`、`data-model.md` 等），确认变更所包含的源工件。

   **4b. 评估功能模块（Features）与架构同步状态**
   - 扫描 `<planningHome.root>/openspec/specs/features/` 下已有的功能模块目录。
   - 解析 `proposal.md` 5.1「实现单元拆解」表格，识别本次变更涉及的功能实现单元及其所属模块。
   - 对每个涉及的功能模块，检查 `<planningHome.root>/openspec/specs/features/{module}/` 下的文件（`requirement.md`、`feature-arch.md`、`ipc.md`/`api.md`、`data-model.md`、`ui-wireframe.md`）是否已包含本次变更的内容。
   - 检查架构文件（`specs/architecture/`）是否需要对应更新。
   - 确定哪些模块文件和架构文件需要新建或更新。

   在提示选项之前，综合展示功能模块与架构规范的同步评估摘要。

   **提示选项：**
   - 若需要更改："立即同步（推荐）"、"不进行同步直接归档"
   - 若已同步："立即归档"、"仍然同步"、"取消"

   根据回答路由：
   - "取消" — 停止，不归档
   - "不进行同步直接归档" 或 "立即归档" — 继续执行归档
   - "立即同步" 或 "仍然同步" — 进行同步，然后验证（见下文）
   - 任何其他回答 — 重新询问，而不是直接归档

   在选定的同步操作中，内联运行针对变更 '<name>' 的 `/opsx-sync` 工作流（Agent 驱动的智能同步），并等待其执行完毕。不要将其委托给后台任务——第 6 步会从仍在读取 `changeRoot` 的同步操作下方将其移走，从而导致变更已被归档而模块规范从未更新。如果你的 Agent 只能通过委托运行，请同步委托并等待结果。

   然后针对本次变更涉及的功能模块，验证目标文件已正确更新：
   - 涉及模块的 `requirement.md`、`feature-arch.md` 等文件已存在且包含本次变更内容；
   - 全局功能索引 `specs/features/feature-index.md` 已维护；
   - 变更日志已生成。

   若同步失败或模块文件验证未通过，报告差异之处并停止——不要归档。此时没有任何文件被移动，且 `changeRoot` 保持完好，用户可以修复后再次启动归档。

5. **知识沉淀提示**

   检查 `<changeRoot>/learnings-draft.md` 是否存在。

   **若存在且非空：**
   - 读取草稿内容
   - 对每条记录，用一句话向用户展示摘要
   - 询问用户："要把这些正式沉淀为 knowledge 文档吗？"
     - 是 → 对每条条目调用 `knowledge-deposit` 技能（根据建议标签如 pitfall/best-practice/pattern/library/technique 归类沉淀至 `<planningHome.root>/openspec/specs/knowledge/`）
     - 跳过 → 草稿随变更目录一起进入归档目录，保留记录不丢失

   **若不存在或为空：** 静默跳过，不提示。

6. **执行归档**

   如果 `planningHome.changesDir` 下不存在 `archive` 目录，则创建它：
   ```bash
   mkdir -p "<planningHome.changesDir>/archive"
   ```

   生成目标名称：如果变更名称已经以 `YYYY-MM-DD-` 前缀开头，则原样使用变更名称；否则将当前日期作为前缀加上，形如 `YYYY-MM-DD-<change-name>`。切勿叠加第二个日期（与 `openspec archive` 的规则相同）。

   **检查目标是否已存在：**
   - 若已存在：因错误失败，建议重命名现有归档或使用不同日期
   - 若不存在：将 `changeRoot` 移动至归档目录

   ```bash
   mv "<changeRoot>" "<planningHome.changesDir>/archive/<target-name>"
   ```

7. **显示摘要**

   展示归档完成摘要，包括：
   - 变更名称
   - 所使用的模式
   - 归档位置
   - 规范同步状态（已同步 / 已跳过同步 / 无增量规范）
   - 知识沉淀状态（已沉淀至 knowledge / 无待沉淀草稿 / 用户选择跳过）
   - 关于任何警告的说明（未完成的工件/任务）

**成功时的输出**

```markdown
## 归档完成

**变更：**<change-name>
**模式：**<schema-name>
**已归档至：**由 `planningHome.changesDir`/<target-name>/ 推导出的归档路径
**规范与模块：**✓ 已同步至功能模块与架构规范
**知识沉淀：**✓ 已沉淀至 knowledge 文档库

所有工件已完成。所有任务已完成。
```

**成功时的输出（无增量规范）**

```markdown
## 归档完成

**变更：**<change-name>
**模式：**<schema-name>
**已归档至：**由 `planningHome.changesDir`/<target-name>/ 推导出的归档路径
**规范与模块：**无待同步功能模块
**知识沉淀：**无待沉淀草稿

所有工件已完成。所有任务已完成。
```

**成功但带警告时的输出**

```markdown
## 归档完成（带警告）

**变更：**<change-name>
**模式：**<schema-name>
**已归档至：**由 `planningHome.changesDir`/<target-name>/ 推导出的归档路径
**规范与模块：**跳过同步（用户选择跳过）
**知识沉淀：**用户选择跳过

**警告：**
- 归档时有 2 个未完成的工件
- 归档时有 3 个未完成的任务
- 增量规范同步已跳过（用户选择跳过）

若非有意为之，请检查归档内容。
```

**错误时的输出（归档已存在）**

```markdown
## 归档失败

**变更：**<change-name>
**目标：**由 `planningHome.changesDir`/<target-name>/ 推导出的归档路径

目标归档目录已存在。

**选项：**
1. 重命名现有归档
2. 若为重复内容，删除现有归档
3. 等待不同日期再行归档
```

**防范准则**
- 声明所选变更；存在歧义时提示用户选择
- 使用工件图谱（openspec status --json）进行完成度检查
- 不要因警告而阻塞归档——仅做告知与确认
- 移动到归档时保留 .openspec.yaml（随目录一同移动）
- 显示清晰的处理过程摘要
- 若请求同步，内联运行 `/opsx-sync` 工作流（Agent 驱动），同步功能模块与架构规范
- 绝不要在规范同步仍在进行时执行归档——在移动 `changeRoot` 之前内联运行同步并验证模块文件
- 若涉及功能模块或架构变更，始终运行同步评估并在提示前展示综合摘要
- 移动到归档前先进行知识沉淀提示（检查 `learnings-draft.md`）
- 应用相关的运行时上下文并报告冲突；操作指导保持为建议性质
- 考量每一条指导并解释任何不适用或冲突的建议
- 现有 CLI 检查、解析路径、提示与命令约定保持不变
- 工件规则仅约束正在编写的规范，绝非操作指导
- 切勿将运行时上下文、操作指导或工件规则文本原样复制到输出文件中


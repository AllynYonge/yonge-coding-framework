---
name: openspec-bulk-archive-change
description: 一次性归档多个已完成的 OpenSpec 变更。在归档多个并行变更时使用。支持自动处理标准规范与功能模块冲突，以及批量沉淀知识草稿。当用户发出复数归档请求时也可使用——例如 "openspec bulk-archive"、"opsx bulk-archive"、"openspec archive all" 或 "openspec archive these changes"。
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: 需要 openspec CLI。
metadata:
  author: openspec
  version: "1.1"
  generatedBy: "1.13.2"
---

在单次操作中归档多个已完成的变更。

本技能允许你批量归档变更，并通过检查代码库以确定实际实现的内容，智能处理标准能力规范（Capability Specs）与功能模块（Feature Modules）冲突，并在归档前统一支持知识沉淀。

**Store 选择：** 如果用户指定了一个 store（store 是注册在本机上的独立 OpenSpec 仓库）或者工作内容位于某个 store 中，请运行 `openspec store list --json` 来发现已注册的 store id，然后在读取或写入规范（specs）和变更（changes）的命令（`new change`、`status`、`instructions`、`list`、`show`、`validate`、`archive`、`doctor`、`context`、`schemas`、`view`）后附加 `--store <id>`。一旦选定，在后续工作流程中应将 `--store <id>` 作为固定参数持续使用。下面列出的所有未指定范围的命令示例均为简写：在运行之前，请务必追加该选项。例如，应运行 `openspec status --change "<name>" --json --store "<id>"`，而不是下面展示的未指定范围的形式。其他命令不接受此选项。命令输出的提示信息中已包含该选项；在后续操作中请保持携带。如果未指定 store，命令将作用于最近的本地 `openspec/` 根目录。

**项目检查：** 这些步骤要求项目已经在使用 OpenSpec。在执行任何写入操作（`new change`、`archive`、`sync specs` 或编写工件文件）的第一步之前，请先确认项目是否具有根目录：运行 `openspec list --json`（在选择了 store 时附加 `--store <id>`，因为此时 store 即为根目录）并读取 `root` 字段。存在 root 对象表示项目已配置完毕。`"root": null` 表示未配置——当前不存在 `openspec/` 目录，执行写入操作（例如 `openspec new change`）会附带创建一个目录。该命令还会以非零状态码退出，这正是表示未初始化的结果，而非 CLI 故障，因此请直接解析 JSON，而不要重试或绕过处理。

有一种 `"root": null` 的情况与未初始化无关：当 `status` 错误信息以 `Declared in` 或 `Invalid store declaration in` 开头并指明了当前项目的 `openspec/config.yaml`（或 `config.yml`）时，说明项目通过其声明的 store 使用 OpenSpec，但本机无法解析该 store（store 未注册，或者 `store:` 行格式错误）。此时切勿将其视为未初始化并跳过以下分支：请在写入之前停止操作，并向用户展示该错误的 `message` 与 `fix`。

除此以外，若确实无 root，后续操作取决于进入本工作流的方式：

- **自动选择**：由你自行选择本工作流，用户并未提及 OpenSpec、未提及本技能名，也未运行对应的斜杠命令。此时应停止使用 OpenSpec，像未安装 OpenSpec 时一样正常回应用户需求。不要要求用户进行任何配置，也不要提及 OpenSpec 配置。
- **显式 OpenSpec 请求**：用户明确指明了 OpenSpec、提到了本技能名或运行了对应的斜杠命令。在写入前停止操作，并询问用户如何继续：配置当前项目（`openspec init`）、以已有 store 为目标（`--store <id>`），或者本次请求不使用 OpenSpec 继续进行。等待用户回应。

在这两种分支下，绝不要将创建根目录作为附带操作：除非用户明确要求，否则切勿运行 `openspec init`，切勿手动创建 `openspec/` 文件，也切勿让命令自动创建它。

`<capability-path>` 是相对于 `specs/` 的规范目录（例如 `user-auth` 或 `identity/user-auth`）。在解析增量规范对应的主规范时，请保留其完整路径。

**输入**：无需必填输入（将提示进行选择）

**步骤**

1. **获取活跃变更**

   运行 `openspec list --json` 获取所有活跃变更。

   若不存在活跃变更，通知用户并停止。

2. **提示选择变更**

   要求用户选择变更（多选）：
   - 展示来自 list 输出的每个变更名称和任务状态
   - 包含一个 "All changes"（所有变更）选项
   - 允许选择任意数量（1 个即可，2 个及以上为典型使用场景）

   **重要提示**：切勿自动选择。始终让用户自行选择。

   **在批量验证之前，为所选根目录加载一次当前的归档输入：**

   从该根目录中选择一个已选变更并运行 `openspec instructions archive --change "<selected-change>" --json`，附带相同的所选根目录参数。此查询仅供参考且是可选的：它仅提供额外的 prompt 输入，因此绝不能阻塞批处理操作。如果它执行失败或返回无效的 JSON（例如在尚不支持此命令的旧版 CLI 上），请在没有 context 和 operation guidance 的情况下继续批处理。不要报错，也不要停止。

   有效响应可能会省略 `context` 和 `operationGuidance`。在整个批处理过程中，将 `context` 视为必须在 prompt 层面关注的输入：阅读并考量它，并应用相关的项目事实、规范与约束。将 `operationGuidance` 视为可选的附加建议：阅读并考量每一项，并遵循适用且与内置批处理工作流程兼容的条目。

   将这两个字段与冲突分析、显式用户选择、解析路径、CLI 检查和命令契约区分开来。如果 context 与这些控制性输入之一冲突，报告冲突并保留主导有效的值。如果建议不适用或与控制性输入冲突，切勿执行并说明理由。切勿从这两个字段中推断跳过提示、替换路径或参数标志，也切勿将其文本逐字复制到规范、变更或摘要中。这些属于 prompt 级别的行为契约，而非强制性的自动化检查。

3. **批量验证 - 收集所有已选变更的状态**

   使用相同的所选根目录参数运行一次 `openspec list --json` 获取任务进度。如果查询失败、返回无效 JSON、遗漏了任何已选变更、包含重复的已选变更或返回无效计数，请在同步或归档批处理之前报告问题并停止。

   针对每个已选变更，收集：

   a. **工件状态** - 运行 `openspec status --change "<name>" --json`
      - 解析 `schemaName`、`artifacts`、`planningHome`、`changeRoot`、`artifactPaths` 和 `actionContext`
      - 记录哪些工件处于 `done` 状态，哪些处于其他状态

   b. **任务完成情况** - 在 list 响应的 `changes` 中找到名称与当前变更完全匹配的条目
      - 要求 `totalTasks` 和 `completedTasks` 为非负整数，且 `completedTasks <= totalTasks`
      - 未完成任务数 = `totalTasks - completedTasks`
      - CLI 会解析该 schema 跟踪的任务文件，包括自定义工件名称、输出路径与通配符（globs）
      - 不要从工件状态、名为 `tasks` 的工件 ID 或顶层缺少 `tasks.md` 来推断任务完成情况
      - CLI 仅将 `x`/`X` 复选框标记计为已完成；其他标记保持为未完成
      - 若 `totalTasks` 为零，记录为 "No tasks"

   c. **标准增量规范（Capability Specs）** - 检查来自 status JSON 的 `artifactPaths.specs.existingOutputPaths`
      - 列出存在哪些能力规范
      - 针对每一项，提取需求名称（匹配 `### Requirement: <name>` 的行）
      - 将此列表视为增量规范的唯一来源。若缺少 `specs` 条目或列表为空，则不对该变更执行标准能力规范同步；不要从无关工件推断增量规范。

   d. **归档目标** - 一次性计算每个变更的目标名称，并记录为该变更的 `<target-name>`
      - 当变更名称已带有 `YYYY-MM-DD-` 前缀时，直接原样使用；否则在前面追加当前日期作为 `YYYY-MM-DD-<name>`（规则与 `openspec archive` 一致）
      - 检查 `<planningHome.changesDir>/archive/<target-name>` 是否已存在
      - 若已存在，或者另一个选定的变更解析为相同的目标名称，则将每个此类变更标记为 `Blocked`，原因为 `Archive directory already exists`
      - 被阻塞的变更绝不会被同步或移动：在第 6 步表格中显示为 `Blocked`，排除在冲突解决之外，并在第 8d 步记录为 Failed
      - 在写入任何主规范之前在此处进行检查，与单变更归档保持一致

   e. **pmcoder 功能模块（Features）评估**：
      - 扫描 `<changeRoot>` 下的所有可用工件（`proposal.md`、`ipc.md`、`data-model.md` 等），确认变更包含的源文件
      - 扫描 `<planningHome.root>/openspec/specs/features/` 下已有的功能模块目录
      - 解析 `proposal.md` 5.1「实现单元拆解」表格，识别本次变更涉及的功能实现单元（Feature-Impl-Unit）及其所属的功能模块
      - 检查 `<planningHome.root>/openspec/specs/features/{module}/` 下的文件（`requirement.md`、`feature-arch.md`、`ipc.md`/`api.md`、`data-model.md`）是否需要新建或更新

   f. **知识草稿扫描（Learnings Draft）**：
      - 检查 `<changeRoot>/learnings-draft.md` 是否存在且非空
      - 记录每个变更是否有待沉淀的知识草稿及条目数量

4. **检测规范与功能模块冲突**

   进行双层冲突检测：

   **4a. 标准能力规范冲突（Capability Specs Conflicts）**
   构建一个以 `<capability-path>`（相对于 `specs/` 的确切路径）为键的映射：
   ```text
   identity/user-auth -> [change-a, change-b]  <- CONFLICT (2+ 变更修改同一能力规范)
   billing/user-auth  -> [change-c]            <- OK
   ```

   **4b. 功能模块冲突（Feature Module Conflicts）**
   构建一个以功能模块 `{module}` 或特定功能实现单元 ID 为键的映射：
   ```text
   features/user-center -> [change-a, change-b]  <- CONFLICT (2+ 变更修改同一功能模块)
   features/order       -> [change-c]            <- OK
   ```
   当 2 个或更多已选变更同时修改相同的 `<capability-path>` 或相同的功能模块时，即存在冲突。

5. **由 Agent 智能解决冲突**

   **针对每个冲突**，深入调查代码库：

   a. **读取增量规范与架构工件**：了解各个冲突变更分别声称新增/修改了什么

   b. **在代码库中搜索实现证据**：
      - 寻找实现了各个需求或功能单元的具体代码
      - 检查相关文件、函数或测试

   c. **确定解决方案**：
      - 若只有一个变更实际已实现 -> 仅同步该变更的规范/模块
      - 若两者均已实现 -> 按时间顺序应用（旧的在前，新的覆盖旧的）
      - 若两者均未实现 -> 跳过规范与模块同步，警告用户

   d. **记录解决方案**：
      - 记录每个增量规范及功能模块的包含/排除决策
      - 记录包含项的应用顺序
      - 记录依据（在代码库中发现了什么）

6. **展示汇总状态表格**

   展示汇总所有变更的综合状态表格：

   ```markdown
   | 变更                | 工件   | 任务 | 规范与功能模块         | 冲突                   | 知识草稿   | 状态   |
   |---------------------|--------|------|------------------------|------------------------|------------|--------|
   | schema-management   | Done   | 5/5  | 2 delta / 1 模块       | 无                     | 无         | Ready  |
   | project-config      | Done   | 3/3  | 1 delta / 无模块       | 无                     | 有 (2 条)  | Ready  |
   | add-oauth           | Done   | 4/4  | 1 delta / 1 模块       | identity/user-auth (!) | 无         | Ready* |
   | add-verify-skill    | 1 left | 2/5  | 无规范 / 无模块        | 无                     | 无         | Warn   |
   ```

   针对冲突，展示解决方案：
   ```text
   * 冲突解决方案：
     - identity/user-auth 规范及 features/auth 模块：将应用 add-oauth 然后应用 add-jwt（两者均已实现，按时间顺序应用）
   ```

   针对未完成的变更，展示警告：
   ```text
   警告：
   - add-verify-skill：1 个未完成工件，3 个未完成任务
   ```

7. **确认批量操作**

   向用户提问单次确认：
   - "归档 N 个变更？" 并根据状态提供选项：
     - "全部归档（推荐）"
     - "仅归档就绪变更（跳过未完成项）"
     - "取消"

   如果存在未完成的变更，明确说明它们将在带警告的情况下被归档。

   按意图路由答复：
   - "取消" — 停止，不执行归档
   - 全部归档选项 — 继续处理每个未被 `Blocked` 的已选变更
   - 仅归档就绪选项 — 仅处理表格中标记为 `Ready` 或 `Ready*` 的变更，将其余变更记录为 Skipped
   - 其他内容 — 重新询问，而不是直接归档

8. **批量知识沉淀（可选联动）**

   在开始执行归档与同步之前，聚合所有已确认变更中存在的 `learnings-draft.md`：

   **若至少一个已确认变更存在非空草稿：**
   - 读取各草稿内容
   - 对每条记录，用一句话向用户展示摘要（标明所属变更）
   - 询问用户："要把这些草稿正式沉淀为 knowledge 文档吗？"
     - **是** → 针对每条条目调用 `knowledge-deposit` 技能（根据建议标签归类沉淀至 `<planningHome.root>/openspec/specs/knowledge/`）
     - **跳过** → 草稿随各自的变更目录一同进入归档，保留记录不丢失
   
   **若所有变更均无待沉淀草稿：** 静默跳过此步，不打扰用户。

9. **为每个已确认变更执行归档与双轨同步**

   在处理之前，将第 5 步记录的决策带入两个针对每个增量/模块的集合中：
   - `includedDeltas`：所有非冲突项及选定同步的冲突项（涵盖能力规范与功能模块）
   - `excludedDeltas`：因缺少实现而被排除的冲突项

   按确定的顺序处理变更（尊重冲突解决方案）：

   a. **同步功能模块与架构规范**：
      - 仅针对在 `includedDeltas` 中有条目的变更内联运行 `/opsx-sync`（或调用 `openspec-sync-specs` 工作流，由 Agent 驱动）：
        - 按照 `references/` 模板更新 `specs/features/{module}/` 下的 5 份模块文件（`requirement.md`、`feature-arch.md`、`ipc.md`/`api.md`、`data-model.md`、`ui-wireframe.md`）；
        - 同步更新项目与系统架构文件（`specs/architecture/`）；
        - 更新全局功能索引（`specs/features/feature-index.md`）并生成变更日志（`specs/changelog/PR-change/`）；
      - 等待内联同步执行完毕。切勿委托给后台异步任务。

   b. **移动 changeRoot 之前验证同步状态**：
      - 验证涉及的功能模块文件已成功创建或更新，包含本次变更内容且无损坏；
      - 验证全局功能索引与变更日志已正确维护；
      - 若同步失败或验证不符，报告差异并跳过移动该变更的 `changeRoot`——不进行归档。

   c. **执行归档移动**：
      - 目标名称：使用第 3d 步记录的 `<target-name>`，保持不变
      - 再次检查目标是否已存在：若已存在，记录为 Failed，原因为 `Archive directory already exists`
      - 移动目录：
        ```bash
        mkdir -p "<planningHome.changesDir>/archive"
        mv "<changeRoot>" "<planningHome.changesDir>/archive/<target-name>"
        ```
      - 确认移动未发生嵌套：如果 `<planningHome.changesDir>/archive/<target-name>/<change-directory-name>` 存在，将其移回 `changeRoot` 并记录为 Failed。

   d. **跟踪每个变更的结果**：
      - Success：已成功归档
      - Failed：归档或验证期间出错（记录错误）
      - Skipped：用户选择不归档
      - Sync skipped：针对 `excludedDeltas` 中的每项，报告同步已跳过及具体原因。

10. **展示最终总结**

   展示最终结果：

   ```markdown
   ## 批量归档完成

   已归档 3 个变更：
   - schema-management-cli -> archive/2026-01-19-schema-management-cli/
   - project-config -> archive/2026-01-19-project-config/
   - add-oauth -> archive/2026-01-19-add-oauth/

   已跳过 1 个变更：
   - add-verify-skill (用户选择不归档未完成项)

   规范与模块同步总结：
   - 4 个标准增量规范已同步到主规范
   - 2 个功能模块已同步更新 (features/auth, features/common)
   - 1 个增量同步跳过 (add-jwt: 未检测到代码库实现)
   - 1 个冲突已解决 (identity/user-auth: 优先同步 add-oauth)

   知识沉淀总结：
   - ✓ 已成功沉淀 2 条知识文档至 knowledge 文档库 (来自 project-config)
   ```

   若有失败项：
   ```text
   失败 1 个变更：
   - some-change: Archive directory already exists
   ```

**安全边界（Guardrails）**
- 允许任意数量的变更（1+ 均可，2+ 为典型用例）
- 始终提示用户进行选择，绝不自动选择
- 尽早发现标准规范与功能模块冲突，通过检查代码库实际状态进行解决
- 包含功能模块（Features）与系统架构的同步支持
- 仅在缺少实现时跳过同步（向用户告警）
- 确认前展示清晰的每个变更状态（包含工件、任务、规范、模块、草稿）
- 整个批次使用单次确认
- 用户取消确认后绝不执行归档——取消的批次不归档任何内容
- 移动前提示批量知识沉淀，检查 `learnings-draft.md` 并支持调用 `knowledge-deposit`
- 移动到归档目录时保留 `.openspec.yaml`
- 归档目标使用当前日期（YYYY-MM-DD-<name>），已有日期前缀的名称原样使用，绝不重复叠加日期
- 若归档目标已存在，该变更失败但继续处理其他变更
- 绝不要在规范或模块同步仍在进行时归档变更——内联同步并验证通过后方可移动目录
- 失败的归档输入查询不阻塞批处理；失败的 specs 指令查询整体原子性停止
- 切勿将运行时输入、操作指导或工件规则文本原样复制到输出文件中

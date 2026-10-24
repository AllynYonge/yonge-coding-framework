---
name: pmcoder-archive-change
description: Archive a completed OpenSpec change and sync to specs. Use when the user wants to finalize and archive a change after implementation is complete. Also use when the user says "openspec archive" or "opsx archive". By default, archives the change and syncs to specs (including code-spec validation). Use --no-sync to skip sync, --skip-validation to skip code validation, or --validation-only to only validate without archiving.
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: "3.0"
  generatedBy: "1.13.2"
---
归档已完成的变更，并同步到主要 specs（默认行为）。

这是一次**归档 + 同步一体化操作**——你将先归档变更目录，然后自动同步到 specs（包含代码-规范一致性校验）。

**核心原则**

- **操作幂等**：运行两次产生完全相同的结果。如果中途失败，已完成的步骤无需回滚，从失败步骤继续即可。
- **强模板驱动（强制）**：所有文件**必须**先用 Read 工具读取本技能 `assets/templates/` 或 `references/unit-spec/` 中对应的模板再生成，按模板的章节结构、表格格式和占位符规范生成内容，禁止凭记忆或自行发挥编造结构。各文件对应的模板见「文件模板映射」。
- **主规范只经脚本写入**：每个实现单元的完整规范只在 `units/{unit-id}/spec.md` 维护，一律由统一格式的变更单元规范经 `$MERGE` 写入，不手工拼接；上游不是统一格式时先经步骤 7.2 转换。
- **模块反映全貌**：`feature-arch.md`、`ipc.md`/`api.md`、`data-model.md` 是**模块级**完整描述，每次同步将变更内容整合进去，保证反映模块当前的最新全貌，而非单次变更的快照。
- **概要 + 引用**：仅 `requirement.md` 采用「概要 + 引用」模式，其余文件保留详细技术信息。
- **变更追溯**：所有模块文件底部使用「变更历史」章节追踪多次变更来源。
- **路径引用一致性**：目标路径一律基于 `<planningHome.root>` 构建完整路径，避免相对路径漂移。生成的 specs 文件中引用归档变更的链接，使用从当前文件位置到归档目录的正确相对路径，确保链接在 GitHub/GitLab 等 Markdown 渲染环境中可正常访问。各位置的具体前缀见步骤 10「引用路径规则」与步骤 12a。

## 前置检查

**存储库（Store）选择：**存储库是指在当前机器上注册的独立 OpenSpec 代码仓库。

- 如果用户指定了存储库或当前工作位于其中，运行 `openspec store list --json` 发现已注册的存储库 ID。
- 选定后，在读取或写入规范及变更的命令（`new change`、`status`、`instructions`、`list`、`show`、`validate`、`archive`、`doctor`、`context`、`schemas`、`view`）后传入 `--store <id>`，并在工作流的后续部分持续保留。其他命令不接受该标志。
- 下文中所有未加限定范围的命令示例均为简写，运行前请附加该标志。例如，应运行 `openspec status --change "<name>" --json --store "<id>"`，而不是下文所示的未限定形式。命令打印的提示信息已带有该标志，请在后续操作中继续保留。
- 如果不指定存储库，命令将在最近的本地 `openspec/` 根目录下执行。

**项目检查：**这些步骤要求项目已在使用 OpenSpec。在首个执行写入操作的步骤（`new change`、`archive`、`sync specs`，或编写工件文件）之前，请确认项目存在根目录：运行 `openspec list --json`（若已选择存储库，则带上 `--store <id>`，因为此时存储库即为根目录）并读取 `root`。存在根对象表示项目已配置完毕。`"root": null` 表示未配置——当前不存在 `openspec/` 目录，且像 `openspec new change` 这样的写入操作会附带创建该目录。该命令还会以非零状态退出，这属于正常反馈而非 CLI 故障，因此请读取 JSON 数据，而不是重试或尝试绕过。

有一种 `"root": null` 与配置无关：当 `status` 错误消息以 `Declared in` 或 `Invalid store declaration in` 开头并指明本项目的 `openspec/config.yaml`（或 `config.yml`）时，说明该项目确实通过其声明的存储库使用了 OpenSpec，但当前机器无法解析该存储库（存储库未注册，或 `store:` 配置行格式错误）。切勿将其视为未初始化而跳过以下分支：在写入前停止操作，并向用户展示该错误的 `message` 与 `fix`。

否则，在没有根目录的情况下，后续操作取决于进入本工作流的方式：

- **自动选择**：由你自行选择本工作流，用户并未提及 OpenSpec、未提及本技能，也未运行其斜杠命令。停止使用 OpenSpec，按未安装 OpenSpec 的常规方式正常回答请求。不要要求用户进行任何配置，也不要提及 OpenSpec 配置。
- **显式 OpenSpec 请求**：用户指明了 OpenSpec、提及了本技能，或运行了其斜杠命令。在写入前停止操作，并询问用户后续如何处理：配置本项目（`openspec init`）、以用户已有的存储库为目标（`--store <id>`），或在本次请求中不使用 OpenSpec 继续进行。等待用户答复。

在这两个分支中，切勿顺带创建根目录：在用户明确要求之前不要运行 `openspec init`，不要手动创建 `openspec/` 文件，也不要让任何命令自动创建它。

## 术语约定

- **`<planningHome.root>`**：由 `openspec status --change "<name>" --json` 解析出的规划体系根路径。所有主要规范均位于 `<planningHome.root>/openspec/specs/` 下。
- **功能实现单元（Feature-Impl-Unit）**：从业务能力映射而来的最小架构实现边界，ID 格式与拆分粒度见步骤 7.1。
- **功能模块（Feature Module）**：按 Domain 分组的目录，位于 `<planningHome.root>/openspec/specs/features/{module}/`，包含该域下所有功能实现单元的需求、架构、接口、数据模型与交互原型文件。
- **统一格式**：主规范及其增量的格式，由本技能定义：页面单元见 `references/unit-spec/view-spec-format.md`，服务单元见 `references/unit-spec/service-spec-format.md`，增量见 `references/unit-spec/delta-spec-format.md`。
- **实现单元主规范**（简称主规范）：`{module}/units/{unit-id}/spec.md`，该单元当前有效的完整规范；页面单元另有原型 `{module}/units/{unit-id}/{unit-id}.html`。
- **变更单元规范**：`<changeRoot>/specs/{unit-id}/spec.md`（页面单元另有同目录的 `prototype.html`），统一格式的本次变更中的实现单元规范，已有主规范时为增量。上游写成什么形式都由步骤 7.2 转换为变更单元规范，步骤 8～10 只读变更单元规范。
- **`$MERGE`**：`node <本技能目录>/scripts/merge-unit-spec.mjs`，增量合并与规则引用改写脚本；**`$CHECK_VIEW`**：`node <本技能目录>/scripts/check-view-format.mjs`，页面单元结构校验脚本；**`$CHECK_SVC`**：`node <本技能目录>/scripts/check-service-format.mjs`，服务单元结构校验脚本；**`$BUILD`**：`node <本技能目录>/scripts/build-view-prototype.mjs`，页面单元原型构建脚本。首次运行前若 `scripts/node_modules` 不存在，执行 `npm ci --prefix <本技能目录>/scripts`。

## 输入与参数

**输入**：可选在 `/opsx-archive` 后指定变更名称（例如 `/opsx-archive add-auth`）。若省略，检查是否能从对话上下文中推断。若不明确或存在歧义，必须提示用户选择可用变更。
**提供的参数**：$@

**参数支持**：
- 无参数（默认）：归档 + 同步到 specs（包含代码-规范一致性校验）
- `--no-sync`：仅归档，不同步到 specs
- `--skip-validation`：归档 + 同步，但跳过代码-规范一致性校验
- `--validation-only`：仅运行代码-规范一致性校验，不归档也不同步（用于已归档变更的 specs 修正）

归档流程 **步骤** 如下：

## 1. 选择变更

  若提供了名称，直接使用。否则：
  - 如果用户提到了变更，从对话上下文中推断
  - 若仅存在一个活跃变更，则自动选择
  - 若存在歧义，运行 `openspec list --json` 获取可用变更并让用户选择一个

  提示用户时，仅展示活跃的变更（尚未归档的变更）。
  若可用，附带展示每个变更所使用的工作流（schema）。

  始终声明："使用变更：<name>" 以及如何覆盖（例如 `/opsx-archive <other>`）。

  **若传入 `--validation-only` 参数**：
  - 支持从活跃变更或已归档变更选择
  - 先在 `<planningHome.changesDir>/archive/` 下查找（支持带日期前缀或不带）
  - 若未找到，再在 `<planningHome.changesDir>/` 下查找活跃变更

## 2. 加载归档输入

  在解析出所选变更与规划根目录后，运行：
  ```bash
  openspec instructions archive --change "<name>" --json
  ```
  在此命令上保留相同的已选根目录标志。此查询仅供参考且是可选的：它仅提供额外的提示输入，因此绝不能阻塞归档流程。如果它以非零状态退出或返回无效的 JSON（例如在尚不支持此命令的旧版 CLI 上），请在没有 context 和 operationGuidance 的情况下继续归档工作流。不要报错，也不要停止。

  成功的响应可能会省略这两个可选字段。将 `context` 视为必须关注的提示层级输入：阅读并考量它，并应用相关的项目事实、约定与约束条件。将 `operationGuidance` 视为可选的附加建议：阅读并考量每一项，并遵循适用且与内置归档工作流兼容的条目。

  将这两个字段与内置步骤、用户的明确选择、已解析的路径、CLI 检查以及命令约定区分开来，这些控制性输入保持不变。如果 context 与这些控制性输入之一冲突，报告冲突并保留控制值。如果指导不适用或与控制性输入冲突，不要遵循它并说明原因。

  - 工件规则仅约束正在编写的规范，不作为操作指导
  - 不要将运行时上下文、操作指导或工件规则文本原样复制到输出文件中

## 3. 检查工件完成状态

  **若传入 `--validation-only` 参数，跳过本步骤。**

  运行 `openspec status --change "<name>" --json` 检查工件完成情况。

  解析 JSON 以了解：
  - `schemaName`：当前使用的工作流
  - `planningHome`、`changeRoot`、`artifactPaths` 和 `actionContext`：路径与范围上下文
  - `artifacts`：工件列表及其状态（`done`、`skipped` 或其他）

  **若有任何工件既非 `done` 也非 `skipped`**（跳过的工件满足要求——变更声明了 skip_specs）：
  - 显示列出未完成工件的警告
  - 提示用户确认是否继续
  - 若用户确认，则继续

  本步骤与步骤 4 的警告只做告知与确认，不阻塞归档。

## 4. 检查任务完成状态

  **若传入 `--validation-only` 参数，跳过本步骤。**

  使用相同的已选根目录标志运行 `openspec list --json`，并在 `changes` 中找到其 `name` 与所选变更完全匹配的条目。
  要求必须恰好有一个匹配项，且 `totalTasks` 和 `completedTasks` 为非负整数，满足 `completedTasks <= totalTasks`。CLI 会解析该工作流跟踪的任务文件，包括自定义工件名称、输出路径和通配符匹配（globs）。
  未完成的任务数 = `totalTasks - completedTasks`。

  不要从工件状态或顶层缺少 `tasks.md` 来推断任务已完成。如果查询失败、返回无效 JSON、遗漏或重复了所选变更，或者返回了无效的计数，请在归档之前报告问题并停止。
  CLI 仅将 `x`/`X` 勾选标记计为已完成；其他标记（包括无法识别的标记）均保持为未完成。

  **若发现未完成的任务：**
  - 显示展示未完成任务数量的警告
  - 提示用户确认是否继续
  - 若用户确认，则继续

  **若 `totalTasks` 为零：**继续进行，无需显示任务相关的警告。

## 5. 知识沉淀提示

  **若传入 `--validation-only` 参数，跳过本步骤。**

  检查 `<changeRoot>/learnings-draft.md` 是否存在。

  **若存在且非空：**
  - 读取草稿内容
  - 对每条记录，用一句话向用户展示摘要
  - 询问用户："要把这些正式沉淀为 knowledge 文档吗？"
    - 是 → 对每条条目调用 `knowledge-deposit` 技能（根据建议标签如 pitfall/best-practice/pattern/library/technique 归类沉淀至 `<planningHome.root>/openspec/specs/knowledge/`）
    - 跳过 → 草稿随变更目录一起进入归档目录，保留记录不丢失

  **若不存在或为空：** 静默跳过，不提示。

## 6. 执行归档

  **若传入 `--validation-only` 参数，跳过本步骤。**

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

  `.openspec.yaml` 随目录一同移动，予以保留。

  归档后，更新 `changeRoot` 为归档后的路径：
  ```
  changeRoot = "<planningHome.changesDir>/archive/<target-name>"
  ```

## 7. 扫描变更目录、识别实现单元与规范化

  **若传入 `--no-sync` 参数，跳过步骤 7~11，直接执行步骤 12。**

### 7.1 扫描与识别实现单元

  扫描 `<changeRoot>/` 下的所有文件。若变更目录为空或不存在，通知用户并停止。

#### 实现单元定义与命名

  **实现单元**是从业务能力映射而来的最小架构实现边界，统一使用 `{domain}-{dev-type}-{feature}` 格式作为 ID：

  | 层级 | 说明 | 取值 |
  |------|------|------|
  | **Domain** | 功能边界 | 业务领域或功能模块（如 `auth`、`order`、`dashboard`）。通用/跨领域能力使用 `common` |
  | **DevType** | 功能类型 | `view`：以页面/视图为入口的端到端功能（含前端组件、后端 API、数据层），强依赖前端展示页面；`service`：不绑定页面的通用业务能力（领域服务、定时任务、消息队列等），为多个视图或外部系统提供底层支持 |
  | **Feature** | 功能标识 | 具体操作、逻辑单元或算法（kebab-case，如 `submit-form`、`jwt-validation`、`tax-calculator`） |

  **拆分粒度**：
  - **view 类型**：页面/视图级，一个独立页面/视图 = 一个实现单元，子功能在实现规范中展开
  - **service 类型**：服务模块级，一个内聚的服务模块 = 一个实现单元，具体接口/方法在实现规范中展开

#### 识别流程

  按以下原则识别实现单元，输出单元清单（单元 ID、类型、上游来源文件、是否已有主规范）：

  1. **识别依据**（优先级从高到低）：
     - `specs/` 下的子目录，通常每个子目录对应一个实现单元
     - `proposal.md` 中的实现单元表
     - 其余上游文档中可归纳为独立页面或服务的内容

  2. **单元 ID 处理**：
     - 扫描 `<planningHome.root>/openspec/specs/features/feature-index.md` 中的已有实现单元 ID（文件不存在时，所有单元均为新增）
     - 已有主规范的单元 → 复用主规范中的 ID
     - 新单元的 ID 不符合 `{domain}-{dev-type}-{feature}` → 按格式改写，在摘要中列出原名与新名
     - 复用优先：尽可能复用已有的实现单元 ID 和 Domain 命名，避免同一功能出现多个 ID

  **若识别不到任何实现单元**，说明变更不包含功能实现单元（可能是纯文档变更或 POC），跳过步骤 7.2~10，直接执行步骤 11（架构同步）。

### 7.2 规范化变更单元规范

  **必须**先读取 `references/unit-spec/normalize.md`，按其执行。对单元清单中的每个单元：

  - 已是统一格式的变更单元规范原样使用；其余按「已有主规范产出增量、没有主规范产出完整规范」转换，写入 `<changeRoot>/specs/{unit-id}/spec.md`，已存在则覆盖
  - 增量只写本次 `proposal.md` 范围内的改动；统一格式要求而上游缺失的内容从代码补齐，代码也无法确定的列给用户，禁止编造
  - 转换结果必须通过 `$CHECK_VIEW --spec-only`（页面单元）或 `$CHECK_SVC`（服务单元）校验
  - 页面单元的原型不符合统一结构或缺失时，询问用户画或不画
  - 全部完成后，`specs/` 下不属于变更单元规范的上游文件经用户确认后删除；`specs/` 以外的上游文档保留

  `--validation-only` 模式下结果写入临时目录，不改动变更目录。

## 8. 代码-规范一致性校验

  **若传入 `--skip-validation` 参数，跳过 8.3～8.5；实现单元清单非空时仍执行 8.1、8.2。**

  **目的**：确保变更、specs、代码仓库三者一致，以代码为准。校验发现差异不阻塞同步，仅作为提示和调整建议。

### 8.1 推断代码文件路径

  - 读取项目架构规范（`<planningHome.root>/openspec/specs/architecture/project/project-arch-spec.md`，若存在）
  - 根据实现单元类型和项目约定，推断对应的代码文件路径：
    - **view 类型**：根据架构规范中的「页面目录结构」或「组件目录结构」推断主组件文件路径
    - **service 类型**：根据架构规范中的「服务目录结构」或「模块目录结构」推断主服务文件路径
  - 扫描代码仓库（`<planningHome.root>` 的父目录或兄弟目录，根据项目结构确定），确认文件是否存在
  - 若项目架构规范不存在或无法推断，询问用户代码文件位置

### 8.2 对比关键要素

  对每个实现单元：下文「规范侧」读取的变更单元规范若是增量，用 `$MERGE <changeRoot>/specs/{unit-id}` 输出的合并结果对比，代码反映的是合并后的完整行为。`--validation-only` 模式下读步骤 7.2 写入临时目录的变更单元规范。

  **a) 数据模型对比**（若有 `data-model.md` 或变更单元规范中有数据实体）

  - **规范侧**：读取 `<changeRoot>/data-model.md`，或变更单元规范中的页面「页面数据需求」章、服务各 `SVC-xxx` 的「状态变更」
  - **代码侧**：读取项目技术栈中定义数据结构的源头文件，例如：
    - TypeScript：interface/type 定义
    - Prisma：schema.prisma 文件
    - SQL：DDL 文件或 migration 文件
    - Python SQLAlchemy：model 类定义
  - **标注差异**：
    - 表/实体缺失或新增
    - 字段缺失、新增或类型变化
    - 约束差异（NOT NULL、UNIQUE、索引等）
    - 仅命名风格差异（如 `last_fetch_time` vs `lastFetchTime`）标注为轻微差异

  **b) 接口规约对比**（若有 `ipc.md` 或 `api.md`）

  - **规范侧**：读取 `<changeRoot>/ipc.md` 或 `<changeRoot>/api.md` 中的通道/端点定义、请求/响应结构
  - **代码侧**：读取项目技术栈中注册和处理接口的源头文件，例如：
    - Electron IPC：`ipcMain.handle` / `ipcRenderer.invoke` 调用
    - REST API：路由定义和 controller 方法签名
    - GraphQL：resolver 函数签名
  - **标注差异**：
    - 通道名/端点路径不一致
    - 参数结构差异（字段缺失、新增、类型变化）
    - 返回值结构差异
    - 错误码定义差异

  **c) 业务规则对比**（若变更单元规范中引用了业务规则）

  - **规范侧**：提取变更单元规范中引用的 `CAP-x/BR-xx` 及其对应规则：页面「界面元素」章的「关联规则」列与「操作与时序」章，服务处理流程表的「校验/约束」列；规则原文见 `proposal.md`
  - **代码侧**：搜索对应代码文件中承载业务规则的逻辑，例如：
    - 条件判断（if/else、switch/case）
    - 状态转换逻辑
    - 数据验证逻辑
    - 权限检查逻辑
  - **标注差异**：
    - 规则缺失：规范中有，代码中未实现
    - 规则实现不符：规范与代码逻辑不一致
    - 额外规则：代码中有，规范中未记录

  **d) 组件结构对比**（view 类型单元）

  - **规范侧**：读取变更单元规范「组件结构与分工」章的组件树
  - **代码侧**：扫描组件目录，解析文件结构（根据文件名和 import 关系推断组件层级）
  - **标注差异**：
    - 组件缺失：规范中有，代码中未创建
    - 组件命名不一致
    - 组件层级结构不一致

### 8.3 生成一致性报告

  按实现单元分组，展示每个单元在数据模型、接口规约、业务规则、组件结构四个维度的对比结果。

  示例格式见「输出示例」中的「代码-规范一致性校验示例」。

  报告无差异时，直接进入步骤 9。存在差异时，进入 8.4。

### 8.4 调整决策

  展示报告并提供以下选项：

  - **以代码为准，调整变更目录中的规范（推荐）**  
    适用场景：实现过程中合理调整，代码是最终真相

  - **以变更目录中的规范为准，生成代码修正清单**  
    适用场景：变更目录中的规范是正确的，代码实现有遗漏

  - **两者都保留，在 specs 中注明差异**  
    适用场景：差异属于已知的技术债或渐进式实现

  - **逐项决策**  
    适用场景：差异较多，需要分别处理

### 8.5 执行调整

  根据用户选择：

  **a) 以代码为准**：
  - 修改 `<changeRoot>` 下的规范文件（变更单元规范、`ipc.md`、`data-model.md` 等）
  - 在修改处添加注释：`<!-- 已根据代码实现调整 -->`
  - 记录调整日志（用于后续生成 changelog）

  **b) 以变更目录中的规范为准**：
  - 生成代码修正清单（Markdown 格式）
  - 保存到 `<changeRoot>/code-fix-checklist.md`
  - 提示用户："代码修正清单已生成，建议先修正代码再同步 specs"
  - 询问："是否继续同步（将包含代码修正说明）？"

  **c) 两者都保留**：
  - 记录差异项（用于在 specs 中标注）
  - 继续同步流程

  **d) 逐项决策**：
  - 对每个差异项逐一询问处理方式
  - 执行对应的调整

  **若传入 `--validation-only` 参数，在展示报告后停止，不继续执行后续步骤。**

## 9. 评估功能模块同步需求

  - 扫描 `<planningHome.root>/openspec/specs/features/` 下已有的功能模块目录
  - 按实现单元 ID 中的 Domain 部分分组（例如 `hot-trends-view-board` + `hot-trends-service-fetch` → 模块 `hot-trends`）
  - **模块目录命名**：使用语义化的 kebab-case 多词命名，描述该模块的业务职责
  - 优先匹配已有功能模块目录：若已存在语义匹配的目录，直接复用
  - 仅当无匹配时，才创建新目录
  - 若映射不明确，向用户提问确认
  - 确定哪些模块需要新建或更新

## 10. 功能模块创建/更新

  对每个功能模块，在 `<planningHome.root>/openspec/specs/features/{module}/` 下创建或更新下表中的文件。本表是模块文件的唯一登记处：新增一种模块文件只需在此加一行。

  | 模块文件 | 来源工件 | 必须读取的模板 | 内容与生成原则 | 来源缺失时 |
  |---|---|---|---|---|
  | `units/{unit-id}/spec.md` | 各单元的变更单元规范 | 无（脚本生成） | **先于其他模块文件生成**，见下方「实现单元主规范」 | — |
  | `requirement.md` | `proposal.md`（能力清单、各能力详述、实现单元）+ 各单元的变更单元规范 | `assets/templates/requirement.md` | **需求概要 + 功能清单**：顶部为模块需求概要；其下每个单元一个 `## {unit-id}` 章节，功能清单从 proposal 中映射到该单元的能力提取，关键业务规则取自变更单元规范引用的 `CAP-x/BR-xx`（页面「界面元素」章「关联规则」列与「操作与时序」章，服务处理流程表「校验/约束」列），变更类型固定使用「新增/增强/修改」 | `proposal.md` 和变更单元规范均不存在 → 跳过 |
  | `feature-arch.md` | 架构来源（proposal.md 5.2~5.5）+ 变更工件 | `assets/templates/feature-arch.md` | **模块级架构全貌**：完整提取该模块的架构信息，包括数据流、进程通信、状态管理等 | proposal.md 无第五章 → 跳过 |
  | `api.md` 或 `ipc.md` | `<changeRoot>/` 下的 `ipc.md` / `api.md` | `assets/templates/ipc-api.md` | **模块级接口全貌**：完整提取接口定义，包括 channel、请求/响应载荷、事件定义 | `ipc.md` / `api.md` 不存在 → 跳过 |
  | `data-model.md` | `<changeRoot>/data-model.md` | `assets/templates/data-model.md` | **模块级数据全貌**：完整提取该模块使用的实体定义、关系、字段、枚举 | `data-model.md` 不存在 → 跳过 |
  | `ui-wireframe.md` | 各 view 类型单元的 `prototype.html` 与 `units/{unit-id}/spec.md`「阅读指引」章、「状态画面」节 | `assets/templates/ui-wireframe.md` | **原型索引**，见下方「原型与原型索引」 | 该模块下无 view 类型实现单元 → 跳过；原型不符合统一结构或缺失、且步骤 7.2 中选择「不画」的单元，按「原型与原型索引」的写法生成 |

### 实现单元主规范

  运行 `$MERGE <changeRoot>/specs/{unit-id} --out <模块目录>/units/{unit-id}/spec.md --qualify <changeRoot>/proposal.md`（页面单元按「原型与原型索引」决定是否追加 `--proto-out`）：

  - 增量规范与已有主规范合并，完整规范直接写入；本次裸写的 `CAP-x/BR-xx` 改写为指向归档 `proposal.md` 的链接，因为编号只在各自的 `proposal.md` 内有效
  - `ok: false` 时按 `fix` 修正变更单元规范后重跑
  - 输出的 `staleDeltas` 非空，说明其他活跃变更的增量是对着本次改写前的主规范写的，原样归档会覆盖本次改动：完成本单元同步后，逐项向用户展示所属变更、位置与 `before` / `after`，用户确认后把 `after` 中的改动合并进该增量的 `spec.md` / `prototype.html`

### 原型与原型索引

  - **原型符合统一结构**：在生成 `units/{unit-id}/spec.md` 的同一条 `$MERGE` 命令后追加 `--proto-out <模块目录>/units/{unit-id}/{unit-id}.html`（增量原型按画面合并，完整原型直接写入），再运行 `$BUILD --spec <模块目录>/units/{unit-id}/spec.md --proto <模块目录>/units/{unit-id}/{unit-id}.html` 按合并后的规范重新构建，两者都必须 `ok: true`；然后按模板在 `ui-wireframe.md` 中列出页面和状态画面，链接到该原型
  - **步骤 7.2 中选择「不画」的单元**：不追加 `--proto-out`。主规范已有原型时，取 `$CHECK_VIEW <changeRoot>/specs/{unit-id} --spec-only` 输出的 `requiredScenes`（需要更新的画面及原因），按模板「原型待更新」写法列出；主规范没有原型时按模板「原型缺失」写法生成

### 合并规则

  - 文件已存在时，智能整合（保留已有内容，追加/更新本次变更涉及的部分，更新文件末尾的「变更历史」表格）
  - 文件不存在时，根据模板创建，并填充变更历史记录
  - 若步骤 8 中调整了规范，使用调整后的内容生成模块文件

### 引用路径规则

  - 从 `openspec/specs/features/{module}/` 到归档目录：`../../../changes/archive/{target-name}/`
  - 变更历史表格中的链接示例：`[2026-10-14-hot-trends](../../../changes/archive/2026-10-14-hot-trends/proposal.md)`
  - requirement.md 功能清单表格中的来源链接：`[../../../changes/archive/{target-name}/specs/{unit-id}/spec.md](../../../changes/archive/{target-name}/specs/{unit-id}/spec.md)`；单元章节的「主规范」链接：`[units/{unit-id}/spec.md](units/{unit-id}/spec.md)`

### 更新全局功能索引

  - 读取 `assets/templates/feature-index.md` 模板
  - 创建或更新 `<planningHome.root>/openspec/specs/features/feature-index.md`
  - 按功能模块分组，每个模块一个 `## {module}` 章节
  - 每个模块章节内包含：模块简介 + 功能实现单元索引表
  - 索引表每行记录：实现单元 ID、类型（view/service）、说明、来源变更、状态
  - 链接直接指向对应 `requirement.md` 中的章节锚点

## 11. 架构同步（若存在架构来源）

  读取架构来源。如果 `proposal.md` 无第五章，跳过本步骤。

  **11a. 项目架构同步**
  - 解析架构来源中 "架构影响分析 → 项目架构影响" 表格（proposal.md 5.6）
  - 读取 `<planningHome.root>/openspec/specs/architecture/project/project-arch-spec.md`（目录不存在时自动创建）
  - 按表格中的 "操作" 列描述，智能更新对应章节
  - 如果表格为空或无项目架构影响，跳过

  **11b. 系统架构同步**
  - 解析架构来源中 "架构影响分析 → 系统架构影响" 表格（proposal.md 5.6）
  - 读取 `<planningHome.root>/openspec/specs/architecture/system/system-arch-spec.md`（目录不存在时自动创建）
  - 按表格中的 "操作" 列描述，智能更新对应章节
  - 如果表格为空或无系统架构影响，跳过

## 12. 生成变更日志

  **若传入 `--validation-only` 参数，跳过本步骤。**

  **12a. 创建变更记录文件**
  - 路径：`<planningHome.root>/openspec/specs/changelog/PR-change/<target-name>.md`
  - **target-name**：使用归档后的目标名（如 `2026-10-14-hot-trends`）
  - 读取 `assets/templates/changelog-entry.md` 模板，按模板结构生成具体变动内容
  - **引用路径**：所有链接使用从 changelog 文件到归档目录的相对路径前缀
    - 从 `openspec/specs/changelog/PR-change/` 到归档目录：`../../../changes/archive/{target-name}/`
    - 示例：`[proposal.md](../../../changes/archive/2026-10-14-hot-trends/proposal.md)`
  - 若步骤 8 中调整了规范，在 changelog 中添加"规范调整"章节

  **12b. 更新变更总索引**
  - 读取 `assets/templates/changelog-index.md` 模板
  - 创建或更新 `<planningHome.root>/openspec/specs/changelog/PR-change-index.md`
  - 追加一条记录（如已存在相同变更名称的记录，更新而非重复追加）

## 13. 显示摘要

  展示归档与同步完成摘要，格式见「输出示例」，包括：
  - 变更名称
  - 所使用的工作流（schema）
  - 归档位置（完整路径）
  - 知识沉淀状态
  - 变更单元规范化结果：转换的单元、改写的单元 ID（原名 → 新名）、删除的上游文件、选择「不画」的单元
  - 代码-规范一致性校验结果（若执行了校验）
  - 架构文件更新清单
  - 功能模块创建/更新清单
  - 变更日志文件路径
  - 关于任何警告的说明（未完成的工件/任务）

---

## 文件模板映射（强制）

按核心原则「强模板驱动」执行。各步骤创建或更新的文件与模板对应如下：

| 目标文件 | 模板文件路径 | 对应步骤 |
|---|---|---|
| `<changeRoot>/specs/{unit-id}/spec.md`（转换时） | `references/unit-spec/normalize.md` 及其指向的统一格式文档 | 7.2 |
| `{module}/` 下的模块文件 | 见步骤 10 模块文件表的「必须读取的模板」列 | 10 |
| `features/feature-index.md` | `assets/templates/feature-index.md` | 10 |
| `changelog/PR-change/<name>.md` | `assets/templates/changelog-entry.md` | 12a |
| `changelog/PR-change-index.md` | `assets/templates/changelog-index.md` | 12b |

---

## 输出示例

**默认行为（归档 + 同步）**：

```markdown
## 归档与同步完成

**变更：** hot-trends-multi-platform
**工作流：** my-spec-driven
**已归档至：** openspec/changes/archive/2026-10-14-hot-trends-multi-platform/
**知识沉淀：** ✓ 已沉淀至 knowledge 文档库

**代码-规范一致性**: 
- 检查项: 12 项
- 一致: 8 项
- 已调整: 3 项（以代码为准）
- 已标注: 1 项（技术债）

**已更新架构文件**:
- `specs/architecture/project/project-arch-spec.md` — 更新了 §1 技术栈

**已创建/更新功能模块**:
- `specs/features/hot-trends/` — requirement.md（含 2 个实现单元）、feature-arch.md、ipc.md、data-model.md、ui-wireframe.md、units/（2 个实现单元，含 1 份原型）

**全局功能索引**: 
- `specs/features/feature-index.md` — 已更新

**变更日志**: 
- `specs/changelog/PR-change/2026-10-14-hot-trends-multi-platform.md`
- `specs/changelog/PR-change-index.md`

所有工件已完成。所有任务已完成。
```

**仅归档（--no-sync）**：

```markdown
## 归档完成

**变更：** hot-trends-multi-platform
**工作流：** my-spec-driven
**已归档至：** openspec/changes/archive/2026-10-14-hot-trends-multi-platform/
**知识沉淀：** ✓ 已沉淀至 knowledge 文档库

所有工件已完成。所有任务已完成。

**提示**：本次变更包含 2 个实现单元，需要同步到 specs。
运行以下命令同步：
```bash
/opsx-archive 2026-10-14-hot-trends-multi-platform
```
```

**仅校验（--validation-only）**：

```markdown
## 代码-规范一致性校验报告

### 实现单元: hot-trends-service-fetch

#### 数据模型
✓ 表 `trend_items` 一致
⚠️ 表 `monitored_platforms` 差异:
- change: 字段 `added_at` (INTEGER)
- 代码: 缺失此字段

#### 接口规约
✓ 通道 `hot-trends:fetch-all` 一致

---

**总结**:
- 严重差异: 1 项（缺少字段）
- 一致项: 5 项

**未执行归档或同步**（仅校验模式）
```

### 代码-规范一致性校验示例

```markdown
## 代码-规范一致性校验报告

### 实现单元: hot-trends-service-fetch

#### 数据模型
✓ 表 `trend_items` 一致
⚠️ 表 `trend_platforms` 差异:
- change: 字段 `last_fetch_time` (INTEGER)
- 代码: 字段 `lastFetchTime` (INTEGER)  // 仅命名风格差异

⚠️ 表 `monitored_platforms` 差异:
- change: 字段 `added_at` (INTEGER)
- 代码: 缺失此字段  // 代码未实现添加时间记录

#### 接口规约
✓ 通道 `hot-trends:fetch-all` 一致
⚠️ 通道 `hot-trends:retry-platform` 差异:
- change: 返回 `{ success: boolean, result: FetchResult }`
- 代码: 返回 `{ ok: boolean, data: FetchResult }`  // 字段命名不一致

#### 业务规则
✓ BR-01 已实现
✗ BR-03 未实现:
- change: 要求去重逻辑基于 platform + title + date
- 代码: 仅基于 platform + title  // 缺少日期维度

### 实现单元: hot-trends-view-board

#### 组件结构
✓ 主组件 `TrendBoardView` 存在
⚠️ 子组件差异:
- change: `NewTrendsBanner`
- 代码: 缺失  // BR-07 新热点提示未实现

#### 业务规则
✓ BR-01, BR-02, BR-05, BR-06 已实现
✗ BR-07 未实现: 新热点提示逻辑缺失
✗ BR-08 部分实现: 仅处理了单平台失败，未处理全部失败情况

---

**总结**:
- 严重差异: 2 项（缺少字段、业务规则未实现）
- 轻微差异: 3 项（命名风格不一致）
- 一致项: 8 项
```

---

## 关键规则重申

- 写任何 specs 文件之前先读对应模板，文件结构以模板为准
- 实现单元主规范只能经 `$MERGE` 由统一格式的变更单元规范写入，上游格式不统一时先走步骤 7.2
- 规范与代码冲突时以代码为准；警告和一致性差异只用来告知与确认，不阻塞归档和同步

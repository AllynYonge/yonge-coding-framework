---
name: pmcoder-archive-change
description: |
  归档已完成的 OpenSpec 变更，并把产出同步到主规范库；支持单变更归档与多变更按创建时间顺序串行归档。当实现已完成、用户要收尾或关闭变更，或说"归档变更"、"把这个变更归档"、"批量归档"等类似需求时使用；继续一次中断的归档或对变更做一致性校验时也用本技能。合并或清理 git 分支用 `pmcoder-cleanup-development-branch`。
---

归档已完成的变更，并按变更所用 schema 声明的**归档产出**同步到主规范库（默认行为）。

本技能服务于声明了 `archive` 段的 pmcoder 系列 schema，定义完整的归档流程。

**核心原则**

- **产出声明驱动**：产出路径、模板、公共工具与校验命令取自 `openspec instructions archive --change <selected-change> --json` 返回的 `archive` 对象。规划和同步入口使用本技能的 scripts 目录。
- **进度可续**：移动目录时在 `.openspec.yaml` 写入 `archive_state: in_progress`，全部产出生成并校验通过后改为 `done`。中途失败不回滚，重新运行本技能即从未完成的产出继续；已完成（`done`）的归档不会重做。

## 前置检查

**存储库（Store）选择：**如果用户指定了存储库或当前工作位于其中，运行 `openspec store list --json` 发现已注册的存储库 ID。选定后，在 `new change`、`status`、`instructions`、`list`、`show`、`validate`、`archive`、`doctor`、`context`、`schemas`、`view` 命令后传入 `--store <id>`，并在后续步骤持续保留，其他命令不接受该标志。未指定时命令在最近的本地 `openspec/` 根目录下执行。下文命令示例均为简写，运行前按此附加该标志。

**项目检查：**`openspec list --json` 或 `status` 报告 `"root": null`（命令以非零状态退出属正常反馈，读取 JSON，不要重试），或错误信息以 `Declared in`、`Invalid store declaration in` 开头（项目声明了存储库但本机无法解析）时，在写入前停止，向用户展示错误的 `message` 与 `fix`。不运行 `openspec init`，不创建 `openspec/` 文件。

## 术语约定

- **归档配置**：`openspec instructions archive --change "<name>" --json` 返回的 `archive` 对象。下文的 `archive.*` 均指它的字段：`schemaName`、`schemaDir`（schema 目录）、`specsRoot`（主规范根目录）、`changeRoot`、`targetName`（归档目录名）、`scripts`（已解析的脚本命令，说明中写作 `$NAME`）、`outputs`。
- **schema 目录**：`archive.schemaDir`。工件模板（`templates/`，含模块文件模板 `templates/archive/`）与合并、校验、构建脚本（`scripts/`）都在该目录下。
- **技能目录**：`$SKILL_DIR` 取本技能 SKILL.md 所在目录的绝对路径。
- **统一格式**：实现单元规范及其增量的格式，由 `pmcoder-write-implspec` 定义（增量语法见其 `references/delta.md`），由 schema 目录的校验脚本强制检查。

## 支持参数

  | 参数 | 行为 |
  |---|---|
  | 无参数（默认） | 归档 + 生成全部归档产出（包含代码-规范一致性校验） |
  | `--no-sync` | 移动目录并写入 `archive_state: in_progress` 后停止 |
  | `--skip-validation` | 跳过步骤 5.4 |
  | `--validation-only` | 只做一致性校验并展示报告（详见步骤 5） |

## 1. 选择变更

  若提供了单个或多个名称，直接使用。多变更归档时读取各变更 `.openspec.yaml` 中的 `created` 字段，按从早到晚顺序逐个串行归档，以免并发覆盖共享索引与主规范；每个变更单独完成全部步骤并达到 `archive_state: done` 后再进入下一个。

  未提供名称时：
  - 如果用户提到了变更，从对话上下文中推断
  - 若仅存在一个活跃变更，则自动选择
  - 若存在歧义，运行 `openspec list --json` 获取可用变更并让用户选择（支持单选或多选）

  提示用户时，仅展示活跃的变更（尚未归档的变更），附带展示每个变更所使用的工作流（schema）。

  始终声明："使用变更：<name>" 以及如何覆盖。

  **若传入 `--validation-only` 参数**：支持从活跃变更或已归档变更选择，先在 `<planningHome.changesDir>/archive/` 下查找（支持带日期前缀或不带），未找到再查活跃变更。

## 2. 加载归档配置

  若上游已交接本次操作中同一根目录、同一变更的完整归档输入，直接使用。否则运行一次（保留已选根目录标志）：
  ```bash
  openspec instructions archive --change "<name>" --json
  ```

  本命令是归档配置的唯一来源。无效 JSON 或无法恢复的错误必须在写入前停止。仅校验已完成归档时，按下方专用流程读取配置。

  先处理错误：`recovery: agent` 时在授权范围内按 `fix` 修复，说明并重试；修复失败、权限不足或 `recovery: user` 时报告并停止。实际归档若有 `lifecycleError`，展示 `issues`、`fix` 并在写入前停止。仅使用本次输入的 `lifecycle`，按 `handling` 和各动作的 `instructions` 执行。未配置动作或仅做 `--validation-only` 时不执行动作。

  首次归档和中断恢复都先按 5.1 检查依赖。脚本自动从 `instructions.json` 中的 `archive.schemaDir` 解析公共脚本目录，无需额外设置环境变量。归档目录移动后重新获取指令。

  按返回内容分流：

  - **`archive.mode` 为 `"outputs"` 且尚未移动**：继续步骤 3。
  - **`archive.mode` 为 `"builtin"` 或没有 `archive` 字段**：该变更的 schema 没有声明 `archive` 段，本技能无法生成模块化主规范。停止，并告诉用户两种做法：在变更的 `.openspec.yaml` 中把 `schema` 改为声明了 `archive` 的 schema（如 `pmcoder-spec-driven`）后重新运行。
  - **`archive.archived` 为 `true`**：这是一次中断的归档（变更已移动，`archive_state: in_progress`）。使用返回的 changeRoot，按步骤 6 重算产出清单，从步骤 8 继续。
  - **`--validation-only` 且变更已完成归档**：此时命令会报告「没有中断的归档」，跳过该命令，按以下步骤解析所需参数：
    1. **解析 schema 名称**（按优先级依次尝试）：
       - 运行 `openspec status --change "<name>" --json` 读取 `schemaName`；
       - 若命令未找到已归档变更，读取归档目录内 `.openspec.yaml` 的 `schema` 字段；
       - 若仍未获取到，读取项目 `openspec/config.yaml` 的 `schema` 字段。
    2. **解析脚本命令**：
       - 运行 `openspec schema which "<schema>" --json` 获取工作流所在目录。
       - 读取该目录下 `schema.yaml` 中的 `archive.scripts`，将其中的 `{schemaDir}` 占位符替换为该目录绝对路径，得到各个脚本命令（即 `$NAME`）。
    3. **设定目录路径**：
       - `<changeRoot>` 取归档目录。
       - `<specsRoot>` 取项目的 `openspec/specs/` 目录。
    4. **执行校验**：携带上述参数直接转入步骤 5，按 `--validation-only` 规则执行。

  返回的 `context` 与 `operationGuidance`：将 `context` 视为必须关注的提示层级输入，应用相关的项目事实、约定与约束；将 `operationGuidance` 视为可选的附加建议，遵循适用且与 schema 说明兼容的条目。与 schema 说明、用户的明确选择、已解析的路径或 CLI 检查冲突时，报告冲突并保留控制值。不要将这些文本原样复制到输出文件中。

## 3. 检查工件完成状态

  **若传入 `--validation-only` 参数，跳过本步骤。**

  运行 `openspec status --change "<name>" --json`，读取 `schemaName`、`planningHome`、`changeRoot` 与 `artifacts`。

  正式归档时，运行 `node "<archive.schemaDir>/scripts/pmcoder.mjs" acceptance --change "<name>"` 核实当前规划、任务、测试和验收。仅 `accepted: true` 可继续。缺失、过期或冲突时交回 `pmcoder`，保留未移动状态。`--validation-only` 可单独检查。

  **若有任何工件既非 `done` 也非 `skipped`**：显示未完成工件的警告，请用户确认是否继续。

## 4. 检查任务完成状态

  **若传入 `--validation-only` 参数，跳过本步骤。**

  使用相同的已选根目录标志运行 `openspec list --json`，在 `changes` 中找到 `name` 与所选变更完全匹配的条目。要求恰好一个匹配，且 `totalTasks`、`completedTasks` 为非负整数、`completedTasks <= totalTasks`。未完成任务数 = `totalTasks - completedTasks`。任务完成度只取自该条目，不从工件状态推断。查询失败、返回无效 JSON、遗漏或重复所选变更、计数无效时，报告问题并在归档前停止。

  - 有未完成任务：交回 `pmcoder` 继续实施
  - `totalTasks` 为零：直接继续

## 5. 归档移动目录的前置任务

  正式归档先检查 `<planningHome.changesDir>/archive/<archive.targetName>` 是否已存在，冲突则停止。执行一次 `lifecycle.before`（若有），暂停后重新检查目标。中断恢复从步骤 8 继续，不重复前置动作。

  以下步骤都在移动变更目录之前按顺序完成。`$NAME` 指 `archive.scripts.NAME`，`<changeRoot>`、`<specsRoot>` 指 `archive.changeRoot`、`archive.specsRoot`。

  - **`--skip-validation`**：跳过 5.3，其余照做。
  - **`--validation-only`**：不改动变更目录；执行 5.3 一致性校验并按「输出示例」中的报告格式展示后停止。

### 5.1 准备脚本

  若 `<archive.schemaDir>/scripts/package.json` 存在且同目录下没有 `node_modules`，先执行 `npm ci --prefix <archive.schemaDir>/scripts`。

### 5.2 核实实现单元与交付方式

  1. 读取 `pmcoder.json` 的 `units`，对照 `proposal.md` 5.1 与 `<specsRoot>/features/` 核实每个单元的模块归属与现有主规范状态。遗漏或冲突交回导航。
  2. 识别不到任何实现单元时（纯文档变更或 POC），单元规范与模块文件类产出全部跳过，只生成架构与变更日志类产出，5.2 到此结束。
  3. 按单元交付方式分类处理：
     - **`spec` / `prototype` 单元**：确认 `<changeRoot>/specs/{unit-id}/spec.md`（及原型）已通过格式校验，准备合并至 `<specsRoot>/features/{module}/units/{unit-id}/`。
     - **`tasks` 单元且已有单元主规范**：核实任务已完成、代码与主规范一致，在 `scope.approved` 记录主规范相对路径及 SHA-256，保留主规范原文。
     - **`tasks` 单元且无单元主规范**：不生成 `units/{unit-id}/spec.md`；在 `scope.units` 记录该单元的 `module` 与 `description`（已在 `feature-index.md` 登记的可自动复用），归档时仅同步更新模块的 `requirement.md`、`feature-index.md`、必要的 `feature-arch.md` / 接口 / 数据模型与变更日志。

### 5.3 代码与规范一致性校验

  1. 验收阶段已对当前同一 `version` 完成代码-规范-需求一致性核查且结果记录在验收凭据中时，直接沿用该核查结论，不重复扫描。
  2. 未有当前版本核查记录或处于 `--validation-only` 模式时，以实际待归档内容为准（增量取 `$MERGE <changeRoot>/specs/{unit-id}` 的合并结果，保留主规范的单元取当前主规范，无单元主规范的 `tasks` 单元取 `proposal.md` 5.1 与任务验收结果），逐单元核对数据模型、接口、业务规则与页面组件。
  3. 单元的代码文件位置下没有实现时，该单元按四个维度各列一行「代码未实现」，规范保持原样。
  4. `--validation-only` 展示报告后停止。影响验收的冲突或缺失实现须在移动前解决；依据已确认的需求交回对应技能修复并复验，改变业务预期须由用户决定。

## 6. 检查必需来源

  对每个 `missing: true` 且 `whenMissing: "error"` 的产出，列出缺失的 `requires` 工件并停止。此时尚未移动任何文件。

  运行 `node "$SKILL_DIR/scripts/archive-plan.mjs" <instructions.json> <scope.json>`（或 `node "<archive.schemaDir>/scripts/pmcoder.mjs" archive-plan --change "<name>" --scope <scope.json>`）。`summary` 为变更说明；`units` 列出需合并规范的单元及无单元主规范的 `tasks` 单元的模块与说明；页面沿用交付清单的原型选择；`omit` 按相对产出路径说明未变动的架构或模块文件。

  ```json
  {"summary":"更新搜索","units":{"search-view-list":{"module":"product-search","description":"搜索结果","prototype":true}},"omit":{"architecture/system/system-arch-spec.md":"无系统架构影响"}}
  ```

  若用户已在验收阶段通过「验收并归档」确认了本次归档范围，复查 `version` 未变后直接进入步骤 7；否则展示更新、保留和跳过的内容，取得用户归档确认后再移动。已移动的变更直接进入步骤 8，保留 `.pmcoder/state.json` 中的归档进度。

## 7. 移动变更目录

  若 `<planningHome.changesDir>/archive/<archive.targetName>` 已存在，报错并建议重命名现有归档或改用其他日期。否则：

  ```bash
  mkdir -p "<planningHome.changesDir>/archive"
  mv "<changeRoot>" "<planningHome.changesDir>/archive/<archive.targetName>"
  ```

  然后在移动后的 `.openspec.yaml` 中新增顶层键 `archive_state: in_progress`，其他键保持不变。此后 `changeRoot` 指归档后的目录。

  **若传入 `--no-sync` 参数**：在此停止，报告归档位置与 `archive_state: in_progress`。提示运行 `pmcoder-archive-change <name>` 继续。此时不执行完成动作。

## 8. 逐个生成归档产出

  移动后重新获取 instructions 并重跑步骤 6 的规划检查。按 `files` 和模板准备需要语义审核的文档：`scope.documents` 以目标相对路径为键，值为已审阅文档在归档目录内的 `file` 和目标原文的 SHA-256 摘要 `base`（新建时省略 `base`）。已有文档核实无需改写时，用 `scope.approved` 按路径提供摘要。新增模块索引章节时在 `scope.modules` 提供模块简介。

  运行 `node "$SKILL_DIR/scripts/archive-sync.mjs" <移动后的instructions.json> <scope.json> --sync`（或 `pmcoder.mjs archive-sync --change "<name>" --scope <scope.json>`），按 `.pmcoder/state.json` 的执行记录合并单元、重建原型、写入审核过的文档和索引。报告 `staleDeltas` 时展示受影响的变更和差异，由用户逐项确认，处理后将返回的 `conflict` 写入 `scope.resolved` 对应单元并重跑。冲突或校验失败保留 `in_progress`。

  按 `archive.outputs` 的声明顺序处理计划中列入 files 的产出。retained 中的主规范只核对版本和链接。

  - `missing: true` 且 `whenMissing: "skip"`：跳过，记入摘要。
  - 其余：在 `archive.specsRoot` 下按 `generates` 写入；`variables` 中列出的变量（如 `{module}`、`{domain}-view-{feature}`）按下方「通用规则」与该产出的 `instruction` 展开，一个产出可以展开为多个文件。有 `template` 时**必须先读取模板**，按模板的章节、表格和占位符生成，禁止凭记忆编造结构；需要脚本时按说明调用 `$NAME`。目标文件已存在时整合本次变更，保留无关内容。
  - `missing: true` 且 `whenMissing: "generate"`：照样生成，缺失时的写法按该产出的 `instruction`。

  **通用规则**

  - `{module}` 是功能模块目录：按单元 ID 的 domain 分组，用语义化的 kebab-case 多词命名；优先复用 `<specsRoot>/features/` 下已有的同义目录，映射不明确时询问用户。
  - `{unit-id}` 拆成 `{domain}-view-{feature}` 或 `{domain}-service-{feature}`，分别对应页面单元和服务单元的产出。
  - 模块文件是模块当前全貌：追加或更新本次变更涉及的部分，并在模板规定的位置（标题下方）维护「变更历史」表格，每次追加一条记录。
  - 引用归档变更时使用从当前文件到归档目录的相对路径：`features/{module}/`、`architecture/project/`、`architecture/system/`、`changelog/PR-change/` 下的文件都用 `../../../changes/archive/<targetName>/`。

  脚本返回 `ok: false` 时，按其 `fix` 修正后重跑。

## 9. 校验产出

  核实 --sync 的文件、链接和索引结果，以及模块语义、适用范围和冲突处理。问题修复后重跑 --sync。

## 10. 标记归档完成

  运行 `node "$SKILL_DIR/scripts/archive-sync.mjs" <移动后的instructions.json> <scope.json> --finish [store-id]`（或 `pmcoder.mjs archive-sync --change "<name>" --scope <scope.json> --finish`）。脚本复查范围、链接、索引并逐文件调用 OpenSpec 校验；全部通过后将 `.openspec.yaml` 写入 `schema: pmcoder-spec-driven` 与 `archive_state: done`，清理 `.pmcoder/` 过程目录并自动回收不再被引用的 `openspec/schemas/pmcoder-auto-*`。仅在 `done` 为 `true` 后执行一次 `lifecycle.completed`（若有）。生成或校验失败时保留 `in_progress`，报告未完成项并提示运行 `pmcoder-archive-change <name>` 继续。完成动作失败时单独报告，保留已完成的归档。

## 11. 显示摘要

  将归档状态、产出和未决事项交回导航。只有 `archive_state: done` 才能进入已获授权的分支收尾。

  默认报告变更、归档位置、实际同步内容、校验结论和待处理项。明确说明跳过的检查、未完成工件或任务及原因。逐文件清单、规范化过程和依据按需展开。

---

## 输出示例

**默认行为（归档 + 生成产出）**：

```markdown
## 归档与同步完成

**变更：** hot-trends-multi-platform
**工作流：** pmcoder-spec-driven
**已归档至：** openspec/changes/archive/2026-10-14-hot-trends-multi-platform/（archive_state: done）

**代码与规范一致性**：检查 12 项，全部符合已确认的需求。

**归档产出**：
- <产出 ID>：<相对 specsRoot 的路径> ✓
- 已跳过：<产出 ID>（<原因>）

所有工件已完成。所有任务已完成。
```

**仅校验（--validation-only）**：按实现单元分组，逐个展示数据模型、接口规约、业务规则、组件结构四个维度的对比结果，最后给出总结。

```markdown
## 代码-规范一致性校验报告

### 实现单元: hot-trends-service-fetch

#### 数据模型
✓ 表 `trend_items` 一致
⚠️ 表 `monitored_platforms` 差异:
- change: 字段 `added_at` (INTEGER)
- 代码: 缺失此字段  // 代码未实现添加时间记录

#### 接口规约
✓ 通道 `hot-trends:fetch-all` 一致
⚠️ 通道 `hot-trends:retry-platform` 差异:
- change: 返回 `{ success: boolean, result: FetchResult }`
- 代码: 返回 `{ ok: boolean, data: FetchResult }`  // 字段命名不一致

#### 业务规则
✗ BR-03 未实现:
- change: 要求去重逻辑基于 platform + title + date
- 代码: 仅基于 platform + title  // 缺少日期维度

---

**总结**:
- 严重差异: 2 项
- 轻微差异: 1 项
- 一致项: 8 项

**未执行归档或同步**（仅校验模式）
```

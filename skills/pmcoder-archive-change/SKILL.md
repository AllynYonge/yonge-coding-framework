---
name: pmcoder-archive-change
description: |
  归档已完成的 OpenSpec 变更，并把产出同步到主规范库。当实现已完成、用户要收尾或关闭一个变更，或说"openspec archive"、"opsx archive"、"归档变更"、"把这个变更归档"等类似需求时使用；继续一次中断的归档时也用本技能。想对变更（含已归档的变更）做一致性校验时，也用本技能。一次归档多个变更用 `openspec-bulk-archive-change`；合并或清理 git 分支用 `pmcoder-cleanup-development-branch`。
---

归档已完成的变更，并按变更所用 schema 声明的**归档产出**同步到主规范库（默认行为）。

本技能服务于声明了 `archive` 段的 pmcoder 系列 schema，定义完整的归档流程。

**核心原则**

- **产出声明驱动**：产出路径、模板、脚本与校验命令一律取自 `openspec instructions archive --change <selected-change> --json` 返回的 `archive` 对象，本技能不另行规定，也不凭记忆补写。
- **进度可续**：移动目录时在 `.openspec.yaml` 写入 `archive_state: in_progress`，全部产出生成并校验通过后改为 `done`。中途失败不回滚，重新运行本技能即从未完成的产出继续；已完成（`done`）的归档不会重做。

## 前置检查

**存储库（Store）选择：**如果用户指定了存储库或当前工作位于其中，运行 `openspec store list --json` 发现已注册的存储库 ID。选定后，在 `new change`、`status`、`instructions`、`list`、`show`、`validate`、`archive`、`doctor`、`context`、`schemas`、`view` 命令后传入 `--store <id>`，并在后续步骤持续保留，其他命令不接受该标志。未指定时命令在最近的本地 `openspec/` 根目录下执行。下文命令示例均为简写，运行前按此附加该标志。

**项目检查：**`openspec list --json` 或 `status` 报告 `"root": null`（命令以非零状态退出属正常反馈，读取 JSON，不要重试），或错误信息以 `Declared in`、`Invalid store declaration in` 开头（项目声明了存储库但本机无法解析）时，在写入前停止，向用户展示错误的 `message` 与 `fix`。不运行 `openspec init`，不创建 `openspec/` 文件。

## 术语约定

- **归档配置**：`openspec instructions archive --change "<name>" --json` 返回的 `archive` 对象。下文的 `archive.*` 均指它的字段：`schemaName`、`schemaDir`（schema 目录）、`specsRoot`（主规范根目录）、`changeRoot`、`targetName`（归档目录名）、`scripts`（已解析的脚本命令，说明中写作 `$NAME`）、`outputs`。
- **schema 目录**：`archive.schemaDir`。工件模板（`templates/`，含模块文件模板 `templates/archive/`）与合并、校验、构建脚本（`scripts/`）都在该目录下。
- **统一格式**：实现单元规范及其增量的格式，由 `pmcoder-write-implspec` 定义（增量语法见其 `references/delta.md`），由 schema 目录的校验脚本强制检查。

## 支持参数

  | 参数 | 行为 |
  |---|---|
  | 无参数（默认） | 归档 + 生成全部归档产出（包含代码-规范一致性校验） |
  | `--no-sync` | 移动目录并写入 `archive_state: in_progress` 后停止 |
  | `--skip-validation` | 跳过步骤 5.4 |
  | `--validation-only` | 只做一致性校验并展示报告（详见步骤 5） |

## 1. 选择变更

  若提供了名称，直接使用。否则：
  - 如果用户提到了变更，从对话上下文中推断
  - 若仅存在一个活跃变更，则自动选择
  - 若存在歧义，运行 `openspec list --json` 获取可用变更并让用户选择一个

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

  按返回内容分流：

  - **`archive.mode` 为 `"outputs"` 且尚未移动**：继续步骤 3。
  - **`archive.mode` 为 `"builtin"` 或没有 `archive` 字段**：该变更的 schema 没有声明 `archive` 段，本技能无法生成模块化主规范。停止，并告诉用户两种做法：在变更的 `.openspec.yaml` 中把 `schema` 改为声明了 `archive` 的 schema（如 `pmcoder-spec-driven`）后重新运行。
  - **`archive.archived` 为 `true`**：这是一次中断的归档（变更已移动，`archive_state: in_progress`）。跳过步骤 3～7，从步骤 8 继续，`changeRoot` 使用 `archive.changeRoot`。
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

  **若有任何工件既非 `done` 也非 `skipped`**（跳过的工件满足要求——变更声明了 skip_specs）：显示未完成工件的警告，请用户确认是否继续。

## 4. 检查任务完成状态

  **若传入 `--validation-only` 参数，跳过本步骤。**

  使用相同的已选根目录标志运行 `openspec list --json`，在 `changes` 中找到 `name` 与所选变更完全匹配的条目。要求恰好一个匹配，且 `totalTasks`、`completedTasks` 为非负整数、`completedTasks <= totalTasks`。未完成任务数 = `totalTasks - completedTasks`。任务完成度只取自该条目，不从工件状态推断。查询失败、返回无效 JSON、遗漏或重复所选变更、计数无效时，报告问题并在归档前停止。

  - 有未完成任务：显示数量警告，请用户确认是否继续
  - `totalTasks` 为零：直接继续

## 5. 归档移动目录的前置任务

  正式归档先检查 `<planningHome.changesDir>/archive/<archive.targetName>` 是否已存在，冲突则停止。执行一次 `lifecycle.before`（若有），暂停后重新检查目标。中断恢复从步骤 8 继续，不重复前置动作。

  以下步骤都在移动变更目录之前按顺序完成。`$NAME` 指 `archive.scripts.NAME`，`<changeRoot>`、`<specsRoot>` 指 `archive.changeRoot`、`archive.specsRoot`。

  - **跳过规则**：5.2～5.4 只能按各步骤明文写出的条件跳过。
  - **`--skip-validation`**：跳过 5.4，其余照做。
  - **`--validation-only`**：规范化结果写入临时目录，不改动变更目录；执行一致性校验并按「输出示例」中的报告格式展示，停止位置见 5.4 第 4 步。

### 5.1 准备脚本

  若 `<archive.schemaDir>/scripts/package.json` 存在且同目录下没有 `node_modules`，先执行 `npm ci --prefix <archive.schemaDir>/scripts`。

### 5.2 识别实现单元

  按以下顺序执行，最后一步才展示给用户。

  1. 收集候选单元，按优先级：
     - `<changeRoot>/specs/` 下的子目录，上游来源填该目录。
     - `proposal.md` 实现单元表中列出、但 `specs/` 下没有对应目录的单元，上游来源填 `proposal.md`。同一单元两处都有时，以 `specs/` 目录为准。
     - 前两者都没有覆盖时，其余上游文档中可归纳为独立页面或服务的内容。
  2. 识别不到任何实现单元时（纯文档变更或 POC），单元规范与模块文件类产出全部跳过，只生成架构与变更日志类产出，5.2 到此结束。
  3. 确定单元 ID：
     - 格式为 `{domain}-{dev-type}-{feature}`：domain 是业务领域，跨领域能力用 `common`；dev-type 只取 `view`（以页面为入口的端到端功能）或 `service`（不绑定页面的通用业务能力）；feature 用 kebab-case。
     - 先读 `<specsRoot>/features/feature-index.md`（存在时），已有主规范的单元复用原 ID；其余单元的 ID 不符合格式时按格式改写，在摘要中列出原名与新名。
  4. 填写「是否已有主规范」：按 `<specsRoot>/features/` 下的实际情况填写。
  5. 确定代码文件位置：读取 `<specsRoot>/architecture/project/project-arch-spec.md`（存在时）推断各单元的代码文件位置，推断不出时询问用户。该栏不得留空；后续步骤一律使用清单中的位置，不再重复推断。
  6. 以表格展示单元清单（单元 ID、类型、上游来源文件、是否已有主规范、代码文件位置），用户确认后进入 5.3。

### 5.3 规范化变更单元规范

  按以下顺序执行：

  1. 检查前置：未安装 `pmcoder-write-implspec` 时停止归档，告知用户先安装该技能。
  2. 单元清单非空就调用 `pmcoder-write-implspec` 执行「规范化」任务，不论 `<changeRoot>/specs/` 是否存在。传入单元清单与 `<changeRoot>`；`--validation-only` 模式另传一个临时目录作为输出位置。上游只有 `proposal.md` 的单元，该技能会转换为完整规范，缺失信息向用户询问或从代码补齐。
  3. 接收返回：该技能逐单元返回「原样使用」或「已转换」，以及原型的处理方式（通过 / 补画 / 不画）。
  4. 清理 `<changeRoot>/specs/`（`--validation-only` 模式跳过）：列出其中不属于单元清单产物的上游文件（能力目录下的 `spec.md`、改写 ID 前旧目录下的 `spec.md` 等），经用户确认后删除，删空的目录一并删除。选择「不画」的单元所保留的原型不在删除范围内。

### 5.4 代码与规范一致性校验

  差异不阻塞归档。按以下顺序执行：

  1. 按单元清单中的代码文件位置，逐单元对比四个维度：数据模型、接口规约、业务规则（`CAP-x/BR-xx`）、组件结构（页面单元）。增量规范对比时，用 `$MERGE <changeRoot>/specs/{unit-id}` 输出的合并结果代表完整行为。
  2. 单元的代码文件位置下没有实现时，该单元按四个维度各列一行「代码未实现」，规范保持原样。
  3. 按单元分组展示报告。不以 grep 无结果或「检查 0 项」代替报告（0 项无法区分「没检查」和「检查后一致」）。
  4. `--validation-only` 模式展示报告后停止，不进入选择，不执行后续步骤。其余模式在同一次交互中请用户确认报告并选择处理方式，确认后继续：
     - 以代码为准调整变更目录中的规范（推荐，修改处加 `<!-- 已根据代码实现调整 -->`）
     - 以规范为准生成 `<changeRoot>/code-fix-checklist.md`
     - 两者都保留并在主规范中注明差异
     - 逐项决策

## 6. 检查必需来源

  对每个 `missing: true` 且 `whenMissing: "error"` 的产出，列出缺失的 `requires` 工件并停止。此时尚未移动任何文件。

## 7. 移动变更目录

  若 `<planningHome.changesDir>/archive/<archive.targetName>` 已存在，报错并建议重命名现有归档或改用其他日期。否则：

  ```bash
  mkdir -p "<planningHome.changesDir>/archive"
  mv "<changeRoot>" "<planningHome.changesDir>/archive/<archive.targetName>"
  ```

  然后在移动后的 `.openspec.yaml` 中新增顶层键 `archive_state: in_progress`，其他键保持不变。此后 `changeRoot` 指归档后的目录。

  **若传入 `--no-sync` 参数**：在此停止，报告归档位置与 `archive_state: in_progress`。提示运行 `pmcoder-archive-change <name>` 继续。此时不执行完成动作。

## 8. 逐个生成归档产出

  按 `archive.outputs` 的声明顺序处理每个产出：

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

  每写完一个文件，运行 `openspec validate "<相对 archive.specsRoot 的路径>" --json`（保留已选根目录标志），它会执行该产出声明的校验命令。修正报告的问题后重新校验；未声明校验的产出显示为已跳过，属于正常情况。

## 10. 标记归档完成

  所有适用产出生成并校验通过后，将 `.openspec.yaml` 的 `archive_state` 改为 `done`，再执行一次 `lifecycle.completed`（若有）。生成或校验失败时保留 `in_progress`，报告未完成项并提示运行 `pmcoder-archive-change <name>` 继续。完成动作失败时单独报告，保留已完成的归档。

## 11. 显示摘要

  按「输出示例」展示：变更名称、工作流（schema）、归档位置、单元清单与代码文件位置、单元规范化结果（`pmcoder-write-implspec` 返回的逐单元处理结果、改写的单元 ID、删除的上游文件）、一致性校验结果、已生成与已跳过的产出（按产出 ID 分组列出文件）、校验结果，5.2～5.4 每一步的执行结果或跳过依据，以及未完成工件/任务的警告。

---

## 输出示例

**默认行为（归档 + 生成产出）**：

```markdown
## 归档与同步完成

**变更：** hot-trends-multi-platform
**工作流：** pmcoder-spec-driven
**已归档至：** openspec/changes/archive/2026-10-14-hot-trends-multi-platform/（archive_state: done）

**代码-规范一致性**：检查 12 项，一致 8 项，已调整 3 项（以代码为准），已标注 1 项（技术债）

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

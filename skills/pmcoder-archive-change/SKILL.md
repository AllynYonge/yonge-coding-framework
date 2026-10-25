---
name: pmcoder-archive-change
description: Archive a completed OpenSpec change and sync to specs. Use when the user wants to finalize and archive a change after implementation is complete. Also use when the user says "openspec archive" or "opsx archive". By default, archives the change and syncs to specs (including code-spec validation). Use --no-sync to skip sync, --skip-validation to skip code validation, or --validation-only to only validate without archiving.
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: Requires openspec CLI with schema archive outputs (openspec instructions archive returns an `archive` object).
metadata:
  author: openspec
  version: "4.0"
  generatedBy: "1.15.0"
---
归档已完成的变更，并按变更所用 schema 声明的**归档产出**同步到主规范库（默认行为）。

本技能服务于声明了 `archive` 段的 pmcoder 系列 schema，定义完整的归档流程：参数分流、选择变更、完成度检查、移动前步骤（识别实现单元、规范化、代码-规范一致性校验）、移动目录、生成产出与进度记录。schema 的 `archive` 段只提供本技能使用的数据：脚本（`scripts`）与产出声明（`outputs`：路径、模板、每个产出的写法），经 `openspec instructions archive` 返回给本技能。

**核心原则**

- **产出声明驱动**：产出路径、模板、脚本与校验命令一律取自 `openspec instructions archive --change <selected-change> --json` 返回的 `archive` 对象，本技能不另行规定，也不凭记忆补写。各产出的 `instruction` 是控制性输入，优先于 `operationGuidance`。
- **先移动、后生成**：产出中的链接和脚本都基于归档后的位置，所以先移动变更目录，再生成产出。
- **进度可续**：移动目录时在 `.openspec.yaml` 写入 `archive_state: in_progress`，全部产出生成并校验通过后改为 `done`。中途失败不回滚，重新运行本技能即从未完成的产出继续；已完成（`done`）的归档不会重做。
- **操作幂等**：同一变更重复生成产出，结果一致。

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

- **归档配置**：`openspec instructions archive --change "<name>" --json` 返回的 `archive` 对象。下文的 `archive.*` 均指它的字段：`schemaName`、`schemaDir`（schema 目录）、`specsRoot`（主规范根目录）、`changeRoot`、`targetName`（归档目录名）、`scripts`（已解析的脚本命令，说明中写作 `$NAME`）、`instruction`、`outputs`。
- **schema 目录**：`archive.schemaDir`。工件模板（`templates/`，含模块文件模板 `templates/archive/`）与合并、校验、构建脚本（`scripts/`）都在该目录下，`pmcoder-write-implspec`、`pmcoder-init-codebase` 等技能从同一处读取。
- **统一格式**：实现单元规范及其增量的格式，由 `pmcoder-write-implspec` 定义并负责写入（含把上游内容转换为统一格式的「规范化」任务），由 schema 目录的校验脚本强制检查；增量语法见 `pmcoder-write-implspec` 的 `references/delta.md`。

## 输入与参数

  **输入**：可选在 `/opsx-archive` 后指定变更名称（例如 `/opsx-archive add-auth`）。若省略，检查是否能从对话上下文中推断。若不明确或存在歧义，必须提示用户选择可用变更。
  **提供的参数**：$@

  | 参数 | 行为 |
  |---|---|
  | 无参数（默认） | 归档 + 生成全部归档产出（包含代码-规范一致性校验） |
  | `--no-sync` | 只执行到移动目录并写入 `archive_state: in_progress` 为止；之后重新运行本技能即可生成产出 |
  | `--skip-validation` | 归档 + 生成产出，跳过步骤 5.4 的代码-规范一致性校验 |
  | `--validation-only` | 只执行代码-规范一致性校验并展示报告，不移动、不生成产出 |

## 1. 选择变更

  若提供了名称，直接使用。否则：
  - 如果用户提到了变更，从对话上下文中推断
  - 若仅存在一个活跃变更，则自动选择
  - 若存在歧义，运行 `openspec list --json` 获取可用变更并让用户选择一个

  提示用户时，仅展示活跃的变更（尚未归档的变更），附带展示每个变更所使用的工作流（schema）。

  始终声明："使用变更：<name>" 以及如何覆盖（例如 `/opsx-archive <other>`）。

  **若传入 `--validation-only` 参数**：支持从活跃变更或已归档变更选择，先在 `<planningHome.changesDir>/archive/` 下查找（支持带日期前缀或不带），未找到再查活跃变更。

## 2. 加载归档配置

  运行（保留已选根目录标志）：
  ```bash
  openspec instructions archive --change "<name>" --json
  ```

  本命令是归档配置的唯一来源，**以非零状态退出或返回无效 JSON 时报告错误并停止**，不移动、不写入任何文件。

  按返回内容分流：

  - **`archive.mode` 为 `"outputs"`**：继续步骤 3。
  - **`archive.mode` 为 `"builtin"` 或没有 `archive` 字段**：该变更的 schema 没有声明 `archive` 段，本技能无法生成模块化主规范。停止，并告诉用户两种做法：在变更的 `.openspec.yaml` 中把 `schema` 改为声明了 `archive` 段的 schema（如 `pmcoder-spec-driven`）后重新运行；或改用 `/opsx:archive` 按内置格式同步。
  - **`archive.archived` 为 `true`**：这是一次中断的归档（变更已移动，`archive_state: in_progress`）。跳过步骤 3～7，从步骤 8 继续，`changeRoot` 使用 `archive.changeRoot`。
  - **`--validation-only` 且变更已完成归档**：此时命令会报告「没有中断的归档」。改为取 `openspec status --change "<name>" --json` 返回的 `schemaName`（命令找不到已归档变更时，取归档目录 `.openspec.yaml` 的 `schema`，仍没有则取 `openspec/config.yaml` 的 `schema`），用 `openspec schema which "<schema>" --json` 找到 schema 目录，读取其 `schema.yaml` 的 `archive.scripts`，把其中的 `{schemaDir}` 替换为该目录得到各 `$NAME`；`<changeRoot>` 取归档目录，`<specsRoot>` 取项目的 `openspec/specs/`。然后按步骤 5 的 `--validation-only` 规则执行。

  返回的 `context` 与 `operationGuidance`：将 `context` 视为必须关注的提示层级输入，应用相关的项目事实、约定与约束；将 `operationGuidance` 视为可选的附加建议，遵循适用且与 schema 说明兼容的条目。与 schema 说明、用户的明确选择、已解析的路径或 CLI 检查冲突时，报告冲突并保留控制值。不要将这些文本原样复制到输出文件中。

## 3. 检查工件完成状态

  **若传入 `--validation-only` 参数，跳过本步骤。**

  运行 `openspec status --change "<name>" --json`，读取 `schemaName`、`planningHome`、`changeRoot` 与 `artifacts`。

  **若有任何工件既非 `done` 也非 `skipped`**（跳过的工件满足要求——变更声明了 skip_specs）：显示未完成工件的警告，请用户确认是否继续。本步骤与步骤 4 只做告知与确认，不阻塞归档。

## 4. 检查任务完成状态

  **若传入 `--validation-only` 参数，跳过本步骤。**

  使用相同的已选根目录标志运行 `openspec list --json`，在 `changes` 中找到 `name` 与所选变更完全匹配的条目。要求恰好一个匹配，且 `totalTasks`、`completedTasks` 为非负整数、`completedTasks <= totalTasks`。未完成任务数 = `totalTasks - completedTasks`。CLI 会解析工作流跟踪的任务文件（含自定义工件名称、输出路径与通配符），只把 `x`/`X` 勾选计为完成。

  不要从工件状态或顶层缺少 `tasks.md` 推断任务已完成。查询失败、返回无效 JSON、遗漏或重复所选变更、计数无效时，报告问题并在归档前停止。

  - 有未完成任务：显示数量警告，请用户确认是否继续
  - `totalTasks` 为零：直接继续

## 5. 执行移动前步骤

  以下步骤都在移动变更目录之前按顺序完成。`$NAME` 指 `archive.scripts.NAME`，`<changeRoot>`、`<specsRoot>` 指 `archive.changeRoot`、`archive.specsRoot`。

  - **`--skip-validation`**：跳过 5.4，其余照做。
  - **`--validation-only`**：规范化结果写入临时目录，不改动变更目录；执行一致性校验并按「输出示例」中的报告格式展示后**停止**，不执行后续步骤。

### 5.1 准备脚本

  若 `<archive.schemaDir>/scripts/package.json` 存在且同目录下没有 `node_modules`，先执行 `npm ci --prefix <archive.schemaDir>/scripts`。

### 5.2 识别实现单元

  扫描 `<changeRoot>/`，输出单元清单（单元 ID、类型、上游来源文件、是否已有主规范、代码文件位置）。

  - 单元 ID 统一为 `{domain}-{dev-type}-{feature}`：domain 是业务领域，跨领域能力用 `common`；dev-type 只取 `view`（以页面为入口的端到端功能）或 `service`（不绑定页面的通用业务能力）；feature 用 kebab-case。
  - 识别依据按优先级：`specs/` 下的子目录，`proposal.md` 中的实现单元表，其余上游文档中可归纳为独立页面或服务的内容。
  - 先读 `<specsRoot>/features/feature-index.md`（存在时），已有主规范的单元复用原 ID；新单元 ID 不符合格式时按格式改写，在摘要中列出原名与新名。
  - 代码文件位置：读取 `<specsRoot>/architecture/project/project-arch-spec.md`（存在时）推断各单元的代码文件位置，推断不出时询问用户；后续步骤一律使用清单中的位置，不再重复推断。
  - 识别不到任何实现单元时（纯文档变更或 POC），单元规范与模块文件类产出全部跳过，只生成架构与变更日志类产出。

### 5.3 规范化变更单元规范

  调用 `pmcoder-write-implspec` 技能执行「规范化」任务，传入单元清单与 `<changeRoot>`；`--validation-only` 模式另传一个临时目录作为输出位置。该技能逐单元返回：原样使用或已转换、原型的处理方式（通过 / 补画 / 不画）。未安装 `pmcoder-write-implspec` 时停止归档，告知用户先安装该技能。

  返回后清理 `<changeRoot>/specs/`：列出其中不属于单元清单产物的上游文件（能力目录下的 `spec.md`、改写 ID 前旧目录下的 `spec.md` 等），经用户确认后删除，删空的目录一并删除；选择「不画」的单元所保留的原型不在删除范围内。`--validation-only` 模式跳过清理。

### 5.4 代码与规范一致性校验

  以代码为准，差异不阻塞归档。按单元清单中的代码文件位置，逐单元对比数据模型、接口规约、业务规则（`CAP-x/BR-xx`）、组件结构（页面单元）四个维度，按单元分组展示报告。有差异时让用户选择：以代码为准调整变更目录中的规范（推荐，修改处加 `<!-- 已根据代码实现调整 -->`）；以规范为准生成 `<changeRoot>/code-fix-checklist.md`；两者都保留并在主规范中注明差异；或逐项决策。增量规范对比时，用 `$MERGE <changeRoot>/specs/{unit-id}` 输出的合并结果代表完整行为。

## 6. 检查必需来源

  对每个 `missing: true` 且 `whenMissing: "error"` 的产出，列出缺失的 `requires` 工件并停止。此时尚未移动任何文件。

## 7. 移动变更目录

  若 `<planningHome.changesDir>/archive/<archive.targetName>` 已存在，报错并建议重命名现有归档或改用其他日期。否则：

  ```bash
  mkdir -p "<planningHome.changesDir>/archive"
  mv "<changeRoot>" "<planningHome.changesDir>/archive/<archive.targetName>"
  ```

  然后在移动后的 `.openspec.yaml` 中新增顶层键 `archive_state: in_progress`，其他键保持不变。此后 `changeRoot` 指归档后的目录。

  **若传入 `--no-sync` 参数**：在此停止，按「输出示例」提示用户之后重新运行本技能生成产出。

## 8. 逐个生成归档产出

  按 `archive.outputs` 的声明顺序处理每个产出：

  - `missing: true` 且 `whenMissing: "skip"`：跳过，记入摘要。
  - 其余：在 `archive.specsRoot` 下按 `generates` 写入；`variables` 中列出的变量（如 `{module}`、`{domain}-view-{feature}`）按下方「通用规则」与该产出的 `instruction` 展开，一个产出可以展开为多个文件。有 `template` 时**必须先读取模板**，按模板的章节、表格和占位符生成，禁止凭记忆编造结构；需要脚本时按说明调用 `$NAME`。目标文件已存在时整合本次变更，保留无关内容。
  - `missing: true` 且 `whenMissing: "generate"`：照样生成，缺失时的写法按该产出的 `instruction`。

  **通用规则**

  - `{module}` 是功能模块目录：按单元 ID 的 domain 分组，用语义化的 kebab-case 多词命名；优先复用 `<specsRoot>/features/` 下已有的同义目录，映射不明确时询问用户。
  - `{unit-id}` 拆成 `{domain}-view-{feature}` 或 `{domain}-service-{feature}`，分别对应页面单元和服务单元的产出。
  - 模块文件是模块当前全貌：追加或更新本次变更涉及的部分，并在模板规定的位置（标题下方）维护「变更历史」表格，每次追加一条记录。
  - 若步骤 5.4 中调整了规范，用调整后的内容生成产出。
  - 引用归档变更时使用从当前文件到归档目录的相对路径：`features/{module}/`、`architecture/project/`、`architecture/system/`、`changelog/PR-change/` 下的文件都用 `../../../changes/archive/<targetName>/`。

  脚本返回 `ok: false` 时，按其 `fix` 修正后重跑。

## 9. 校验产出

  每写完一个文件，运行 `openspec validate "<相对 archive.specsRoot 的路径>" --json`（保留已选根目录标志），它会执行该产出声明的校验命令。修正报告的问题后重新校验；未声明校验的产出显示为已跳过，属于正常情况。

## 10. 标记归档完成

  只有当所有产出都已生成（或按 `whenMissing: "skip"` 跳过）且校验全部通过时，才把 `.openspec.yaml` 中的 `archive_state` 改为 `done`。任何一步失败都停在 `in_progress`，告诉用户：变更已归档但产出未完成，重新运行 `/opsx-archive <name>` 即可继续。

## 11. 显示摘要

  按「输出示例」展示：变更名称、工作流（schema）、归档位置、单元规范化结果（`pmcoder-write-implspec` 返回的逐单元处理结果、改写的单元 ID、删除的上游文件）、一致性校验结果、已生成与已跳过的产出（按产出 ID 分组列出文件）、校验结果，以及未完成工件/任务的警告。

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
- view-unit-spec：features/hot-trends/units/hot-trends-view-board/spec.md ✓
- service-unit-spec：features/hot-trends/units/hot-trends-service-fetch/spec.md ✓
- requirement / feature-arch / ipc / data-model / ui-wireframe：features/hot-trends/ ✓
- feature-index：features/feature-index.md ✓
- project-arch：architecture/project/project-arch-spec.md ✓
- changelog-entry / changelog-index：changelog/ ✓
- 已跳过：api（变更中没有 api.md）、system-arch（无系统架构影响）

所有工件已完成。所有任务已完成。
```

**仅归档（--no-sync）**：

```markdown
## 归档完成（产出未生成）

**变更：** hot-trends-multi-platform
**工作流：** pmcoder-spec-driven
**已归档至：** openspec/changes/archive/2026-10-14-hot-trends-multi-platform/（archive_state: in_progress）

**提示**：归档产出尚未生成。运行以下命令继续：
/opsx-archive hot-trends-multi-platform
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

---

## 关键规则重申

- 归档配置只来自 `openspec instructions archive`；拿不到或不是产出模式时停止，不按记忆补做
- 先移动目录并写入 `archive_state: in_progress`，再生成产出；全部生成且校验通过才改为 `done`
- 有模板的产出先读模板再写；规范与代码冲突时以代码为准，警告和一致性差异只告知与确认，不阻塞归档

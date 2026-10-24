---
name: openspec-bulk-archive-change
description: 一次性归档多个已完成的 OpenSpec 变更。在归档多个并行变更时使用。支持自动处理标准规范与功能模块冲突，以及批量沉淀知识草稿。当用户发出复数归档请求时也可使用——例如 "openspec bulk-archive"、"opsx bulk-archive"、"openspec archive all" 或 "openspec archive these changes"。
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: "1.0"
  generatedBy: "1.13.2"
---

一次性归档多个已完成的 OpenSpec 变更。

**存储库（Store）选择：**如果用户指定了存储库（存储库是指在当前机器上注册的独立 OpenSpec 代码仓库）或当前工作位于其中，运行 `openspec store list --json` 来发现已注册的存储库 ID，然后在读取或写入规范及变更的命令（`new change`、`status`、`instructions`、`list`、`show`、`validate`、`archive`、`doctor`、`context`、`schemas`、`view`）后传入 `--store <id>`。一旦选定，在工作流的后续部分将 `--store <id>` 视为持久保留的参数。下文中所有未加限定范围的命令示例均为简写：在运行之前，请附加该标志。例如，应运行 `openspec status --change "<name>" --json --store "<id>"`，而不是下文所示的未限定形式。其他命令不接受该标志。命令打印的提示信息已带有该标志；请在后续操作中继续保留。如果不指定存储库，命令将在最近的本地 `openspec/` 根目录下执行。

**项目检查：**这些步骤要求项目已在使用 OpenSpec。在首个执行写入操作的步骤（`new change`、`archive`、`sync specs`，或编写工件文件）之前，请确认项目存在根目录：运行 `openspec list --json`（若已选择存储库，则带上 `--store <id>`，因为此时存储库即为根目录）并读取 `root`。存在根对象表示项目已配置完毕。`"root": null` 表示未配置——当前不存在 `openspec/` 目录，且像 `openspec new change` 这样的写入操作会附带创建该目录。该命令还会以非零状态退出，这属于正常反馈而非 CLI 故障，因此请读取 JSON 数据，而不是重试或尝试绕过。

有一种 `"root": null` 与配置无关：当 `status` 错误消息以 `Declared in` 或 `Invalid store declaration in` 开头并指明本项目的 `openspec/config.yaml`（或 `config.yml`）时，说明该项目确实通过其声明的存储库使用了 OpenSpec，但当前机器无法解析该存储库（存储库未注册，或 `store:` 配置行格式错误）。切勿将其视为未初始化而跳过以下分支：在写入前停止操作，并向用户展示该错误的 `message` 与 `fix`。

否则，在没有根目录的情况下，后续操作取决于进入本工作流的方式：

- **自动选择**：由你自行选择本工作流，用户并未提及 OpenSpec、未提及本技能，也未运行其斜杠命令。停止使用 OpenSpec，按未安装 OpenSpec 的常规方式正常回答请求。不要要求用户进行任何配置，也不要提及 OpenSpec 配置。
- **显式 OpenSpec 请求**：用户指明了 OpenSpec、提及了本技能，或运行了其斜杠命令。在写入前停止操作，并询问用户后续如何处理：配置本项目（`openspec init`）、以用户已有的存储库为目标（`--store <id>`），或在本次请求中不使用 OpenSpec 继续进行。等待用户答复。

在这两个分支中，切勿顺带创建根目录：在用户明确要求之前不要运行 `openspec init`，不要手动创建 `openspec/` 文件，也不要让任何命令自动创建它。

**输入**：可选在 `/opsx-bulk-archive` 后指定变更名称列表（例如 `/opsx-bulk-archive add-auth add-profile`）。若省略，列出所有活跃变更并让用户多选。
**提供的参数**：$@

**步骤**

1. **选择要归档的变更**

   若提供了名称列表，直接使用。否则：
   - 运行 `openspec list --json` 获取所有活跃变更
   - 展示变更清单（包含模式、任务完成状态）
   - 让用户多选要归档的变更（至少选择 1 个）

   若没有活跃变更，提示用户并停止。

   始终声明："批量归档 X 个变更：<name1>, <name2>, ..." 以及如何覆盖。

2. **加载批量归档输入**

   对每个选中的变更，运行：
   ```bash
   openspec instructions archive --change "<name>" --json
   ```
   在此命令上保留相同的已选根目录标志。此查询仅供参考且是可选的。如果它以非零状态退出或返回无效的 JSON，请继续归档工作流。

3. **逐个归档变更**

   对每个选中的变更，按以下流程归档（不提示同步）：

   **3a. 检查工件完成状态**
   
   运行 `openspec status --change "<name>" --json` 检查工件完成情况。

   **若有任何工件既非 `done` 也非 `skipped`**：
   - 记录警告（稍后统一展示）
   - 继续归档（不询问用户）

   **3b. 检查任务完成状态**
   
   使用相同的已选根目录标志运行 `openspec list --json`，并在 `changes` 中找到其 `name` 与所选变更完全匹配的条目。

   **若发现未完成的任务：**
   - 记录警告（稍后统一展示）
   - 继续归档（不询问用户）

   **3c. 知识沉淀（静默收集）**
   
   检查 `<changeRoot>/learnings-draft.md` 是否存在。

   **若存在且非空：**
   - 读取草稿内容
   - 记录到待沉淀清单（稍后统一处理）
   - 继续归档

   **3d. 执行归档**
   
   如果 `planningHome.changesDir` 下不存在 `archive` 目录，则创建它：
   ```bash
   mkdir -p "<planningHome.changesDir>/archive"
   ```

   生成目标名称：如果变更名称已经以 `YYYY-MM-DD-` 前缀开头，则原样使用变更名称；否则将当前日期作为前缀加上，形如 `YYYY-MM-DD-<change-name>`。

   **检查目标是否已存在：**
   - 若已存在：记录错误（稍后统一展示）
   - 若不存在：将 `changeRoot` 移动至归档目录

   ```bash
   mv "<changeRoot>" "<planningHome.changesDir>/archive/<target-name>"
   ```

   记录归档结果（成功/失败）和归档路径。

4. **批量知识沉淀提示**

   若步骤 3 中收集到待沉淀的知识草稿：
   - 按变更分组展示待沉淀的知识条目（每条一句话摘要）
   - 询问用户："要把这些正式沉淀为 knowledge 文档吗？"
     - 是 → 对所有条目调用 `knowledge-deposit` 技能（根据建议标签归类沉淀至 `<planningHome.root>/openspec/specs/knowledge/`）
     - 跳过 → 草稿随各自变更目录一起进入归档目录，保留记录不丢失

   若未收集到知识草稿，静默跳过。

5. **同步提示**

   扫描所有已归档的变更，读取归档后的 `proposal.md`，统计包含实现单元的变更数量。

   **若有包含实现单元的变更：**
   - 列出这些变更的归档目标名
   - 提示用户需要同步到 specs

   **若所有变更都不包含实现单元：**
   - 说明无需同步

6. **显示批量归档总结**

   展示批量归档摘要，包括：
   - 成功归档的变更列表（变更名、模式、归档位置）
   - 失败的变更列表（变更名、失败原因）
   - 警告汇总（未完成的工件/任务数量，按变更分组）
   - 知识沉淀状态（已沉淀数量 / 跳过数量）
   - 下一步操作提示（若有需要同步的变更）

**成功时的输出（有需要同步的变更）**

```markdown
## 批量归档完成

**成功归档**: 3 个变更

| 变更 | 模式 | 归档位置 |
|------|------|----------|
| hot-trends-multi-platform | my-spec-driven | openspec/changes/archive/2026-10-14-hot-trends-multi-platform/ |
| user-profile-edit | my-spec-driven | openspec/changes/archive/2026-10-14-user-profile-edit/ |
| notification-center | my-spec-driven | openspec/changes/archive/2026-10-14-notification-center/ |

**知识沉淀**: ✓ 已沉淀 5 条至 knowledge 文档库

### 下一步：批量同步到功能模块

其中 2 个变更包含实现单元，需要同步到 specs/features/ 和架构规范：
- 2026-10-14-hot-trends-multi-platform（2 个实现单元）
- 2026-10-14-user-profile-edit（3 个实现单元）

运行以下命令批量同步：
```bash
/opsx-sync 2026-10-14-hot-trends-multi-platform
/opsx-sync 2026-10-14-user-profile-edit
```

或稍后逐个运行。
```

**成功时的输出（无需同步）**

```markdown
## 批量归档完成

**成功归档**: 2 个变更

| 变更 | 模式 | 归档位置 |
|------|------|----------|
| poc-ai-search | my-spec-driven | openspec/changes/archive/2026-10-14-poc-ai-search/ |
| docs-update-readme | my-spec-driven | openspec/changes/archive/2026-10-14-docs-update-readme/ |

**知识沉淀**: 无待沉淀草稿

所有变更均不包含功能实现单元，无需同步到 specs。
```

**部分成功时的输出**

```markdown
## 批量归档完成（部分成功）

**成功归档**: 2 个变更

| 变更 | 模式 | 归档位置 |
|------|------|----------|
| hot-trends-multi-platform | my-spec-driven | openspec/changes/archive/2026-10-14-hot-trends-multi-platform/ |
| user-profile-edit | my-spec-driven | openspec/changes/archive/2026-10-14-user-profile-edit/ |

**归档失败**: 1 个变更

| 变更 | 失败原因 |
|------|----------|
| notification-center | 目标归档目录已存在 |

**警告**:
- hot-trends-multi-platform: 归档时有 2 个未完成的任务
- user-profile-edit: 归档时有 1 个未完成的工件

**知识沉淀**: 用户选择跳过

### 下一步：批量同步到功能模块

成功归档的 2 个变更均包含实现单元，需要同步到 specs。

运行以下命令批量同步：
```bash
/opsx-sync 2026-10-14-hot-trends-multi-platform
/opsx-sync 2026-10-14-user-profile-edit
```
```

**防范准则**
- 列出所有活跃变更时附带展示模式和任务完成状态
- 支持多选变更（至少选择 1 个）
- 逐个归档时不提示同步——批量归档完成后统一提示
- 知识沉淀采用"静默收集 + 批量提示"模式，避免多次打断
- 归档失败不阻塞其他变更的归档——记录错误并继续
- 警告不阻塞归档——记录后统一展示
- 移动到归档时保留 .openspec.yaml（随目录一同移动）
- 显示清晰的批量处理摘要（表格形式）
- 批量同步提示给出所有需要同步的变更的命令
- 应用相关的运行时上下文并报告冲突
- 批量归档是单一职责操作，不内联运行同步——同步由用户通过独立的 `/opsx-sync` 命令主动触发

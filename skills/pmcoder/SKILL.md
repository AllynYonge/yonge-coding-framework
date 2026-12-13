---
name: pmcoder
description: |
  pmcoder 开发流程的导航入口。读取 OpenSpec 变更状态与项目规范现状，判断当前处在哪一步、下一步由哪个技能负责，然后调用该技能；本身不产出任何文档。
  当用户说"pmcoder""下一步做什么""继续""继续开发""接着做""现在到哪一步了""进度怎么样""开始一个新需求""我想做个 X 功能，从哪开始""这个项目该怎么推进"时使用。用户只描述了一个想法、没有点名具体技能，或者不确定该用哪个 pmcoder / openspec 技能时，也应使用本技能。
  不适用：用户已经点名具体动作（写 PRD、做 POC、写接口规约、归档等）时，直接使用对应技能。
---

# pmcoder 流程导航

本技能只做两件事：判断下一步，调用负责下一步的技能。所有文档都由下游技能产出，本技能 MUST NOT 自己编写或修改任何规范文档、设计稿和代码。这样每份产物只有一个负责写入的技能，导航逻辑出错也不会污染产物。

工作流配置（`openspec/schemas/*/schema.yaml`）里的步骤由哪个技能负责，MUST 以 `openspec instructions` 返回的说明为准，本技能不另外维护对照表。技能名一旦改动，只需要改工作流配置一处。

## 调用方式

| 用户输入 | 行为 |
|---|---|
| `pmcoder`、"继续"、"下一步" | 判断下一步，展示判断结果后直接调用负责技能 |
| `pmcoder status`、"现在到哪了" | 只展示判断结果，不调用技能 |
| `pmcoder <需求描述>`、"我想做 X" | 把描述作为新需求，从项目基线和需求阶段开始判断 |
| `--change <变更名>` | 与以上任一方式组合，指定要推进的变更 |

## 步骤 1：读取状态

```bash
openspec list --json                                   # root 是否存在、进行中的变更、任务完成数
ls openspec/specs/features/ openspec/specs/architecture/*/ openspec/specs/poc/ 2>/dev/null
ls design-styles/manifest.json 2>/dev/null
```

下方「阶段对照表」中的「业务代码」指仓库里有产品本身的源码，判断依据是存在依赖清单（`package.json`、`pyproject.toml`、`go.mod` 等）以及它所在项目的源码目录。`skills/`、`.agents/`、`.claude/`、`openspec/`、`docs/`、`poc/` 这类工具、规范和实验目录不算业务代码。

选择 store 时，后续读写变更的命令都保留 `--store <id>`。即使退出码非零也读取 JSON。`recovery: agent` 时按 `fix` 在授权范围内修复，说明并重试；修复失败、权限不足、`recovery: user` 或 store 声明无法解析时，报告 `message` 和 `fix` 并停止。确认未配置根目录后，才提示用户选择初始化或已有 store。不得自动初始化。

若用户要求恢复归档，先用指定名称读取 `openspec instructions archive --change "<name>" --json`。若 `archive.archived` 为 true，交给 `archive.instruction` 指定的技能继续，跳过新建判断。导航只转交指令，由负责技能执行生命周期动作。

确定要推进的变更：用户指定了 `--change` 或在对话中提到了变更就用它；只有一个进行中的变更时自动选中；有多个时列出变更名和工作流配置名，让用户选。

选中变更后运行：

```bash
openspec status --change "<name>" --json
```

从中读取 `schemaName`、`changeRoot`、各产物的完成状态与 `isPlanningComplete`。

## 步骤 2：判断下一步

按下面的顺序找到第一个"前提还没满足"的位置，那就是下一步。顺序的依据是依赖关系：后面的步骤要读前面步骤的产物，前提缺失时往后走只会返工。

1. **用户明确意图**：用户这次提出了新需求，或明确要回到某一步（例如"需求要改"），以用户意图为准，跳到对应阶段继续判断。
2. **项目基线**：按下方「阶段对照表 - 项目基线」逐行检查完成信号。
3. **有进行中的变更**：
   - `isPlanningComplete` 为 `false`：在 `artifacts` 中找第一个未完成、且 `requires` 全部完成的产物，运行 `openspec instructions <产物 id> --change "<name>" --json`，按返回说明里写明的技能作为负责技能。进入该产物之前，先按下方「阶段对照表 - 规划中的关口」检查有没有需要先补的前提。
   - `isPlanningComplete` 为 `true`：按下方「阶段对照表 - 实现与收尾」判断。
4. **没有进行中的变更**：按下方「阶段对照表 - 需求」判断需求是否已经清楚；需求清楚后新建变更（见下方「选择工作流配置」）。

`instructions` 返回错误、或说明里写的技能不在当前可用技能列表中时，停止调用，把错误原文和工作流配置文件路径告诉用户。这说明工作流配置和技能已经对不上，继续猜测技能只会走错。

### 选择工作流配置

新建变更前确定使用哪套工作流配置：

- 改动只涉及 `openspec/specs/features/feature-index.md` 中已有的实现单元，不新增页面或服务，也不影响项目或系统架构 → `pmcoder-birf-spec-drvien`
- 其余情况 → `pmcoder-spec-driven`

用一句话告诉用户选了哪套和原因，用户可以改。然后调用 `openspec-new-change`，在请求里写明工作流配置名（该技能只有在用户点名时才使用非默认工作流配置）。

## 步骤 3：展示判断结果并调用

调用下游技能之前，MUST 按以下格式展示（`status` 模式到此结束）：

```markdown
**当前变更**：<变更名>（<工作流配置名>）｜没有进行中的变更
**已完成**：<已完成的步骤，用 → 连接>
**下一步**：<步骤名> → `<负责技能>`
**判断依据**：<哪个完成信号缺失，或 openspec status 中哪个产物未完成>
**可选旁路**：<阶段对照表中位置为「旁路」且当前适用的步骤；没有则省略本行>
```

展示后调用负责技能，并把已经确定的上下文传过去：变更名、`changeRoot`、用户这次的需求描述、选定的工作流配置。下游技能自己的确认点照常生效，本技能不替用户确认。

下游技能完成后，用户再次说"继续"时重新执行步骤 1，以文件的真实状态为准，不沿用上一轮的判断。

## 阶段对照表（工作流配置之外）

每一行是一个前提：「完成信号」不成立时，这一行就是下一步候选。同一张表内按行序检查，取第一条不成立的。

「位置」列：**主路径** 表示前提不满足时后续步骤会返工，作为下一步；**旁路** 表示能提升质量但不阻塞，只在「可选旁路」中列出，由用户决定是否执行。

### 项目基线

| 前提 | 完成信号 | 负责技能 | 位置 |
|---|---|---|---|
| 已有代码的项目有规范基线 | 仓库中没有业务代码，或 `openspec/specs/features/` 已存在 | `pmcoder-init-codebase` | 主路径 |

### 需求

| 前提 | 完成信号 | 负责技能 | 位置 |
|---|---|---|---|
| 需求已经清楚 | 用户的描述（或已确认的需求说明）讲清了目标用户、要解决的问题、做与不做的范围、主流程 | `pmcoder-grilling` | 主路径 |
| 依赖的技术能力已验证 | 方案没有依赖未经项目验证的第三方能力、模型效果、平台能力或性能指标；或 `openspec/specs/poc/{主题}/poc-report.md` 已覆盖这些前提 | `pmcoder-poc` | 主路径 |

需求清楚后进入新建变更（见上方「选择工作流配置」）。

### 规划中的关口

进入工作流配置中的某个产物之前检查。「适用产物」列写的是产物 id。

| 适用产物 | 前提 | 完成信号 | 负责技能 | 位置 |
|---|---|---|---|---|
| `proposal` 之后的任一产物 | `proposal.md` 6.1「待验证技术前提」已验证 | 6.1 为空，或每条前提都有对应的 `openspec/specs/poc/{主题}/poc-report.md` | `pmcoder-poc` | 主路径 |
| `spec` | 新项目有项目架构规范 | 仓库中已有业务代码，或 `openspec/specs/architecture/project/project-arch-spec.md` 已存在 | `pmcoder-build-appframework` | 主路径 |
| `spec` | 多服务 / 多进程项目有系统架构规范 | `proposal.md` 5.6「系统架构影响」为空，或 `openspec/specs/architecture/system/system-arch-spec.md` 已存在 | `pmcoder-design-sys-arch` | 主路径 |
| `spec` | view 单元有视觉依据 | `proposal.md` 5.1 没有 `view` 类型单元，或 `design-styles/manifest.json` 已存在 | `design-style-generator` | 主路径 |
| `spec` | 关键页面有设计稿 | `proposal.md` 没有 5.5 页面架构，或已有 5.5.3「设计稿对照」 | `pmcoder-write-prd`（「生成关键页面设计」，内部调用 `pmcoder-design-proto`） | 旁路 |

### 实现与收尾

`isPlanningComplete` 为 `true` 后检查。

| 前提 | 完成信号 | 负责技能 | 位置 |
|---|---|---|---|
| 任务全部完成 | 配置任务跟踪时以 `openspec instructions apply --change "<name>" --json` 的 `state: all_done` 为准，`blocked` 时按 `instruction` 排障 | 由 `ready` 状态的 `instruction` 指定实施技能 | 主路径 |
| 测试已执行 | 变更目录没有 `testcase.md`，或已有 `test-report.md` | `pmcoder-test-runner` | 主路径 |
| 实现与规范一致 | 用户在本次会话中确认已验证 | `openspec-verify-change` | 主路径 |
| 变更已归档 | 变更已移入归档目录，产出模式还须确认 `.openspec.yaml` 的 `archive_state: done` | 读取 `openspec instructions archive --change "<name>" --json`，向 `archive.instruction` 指定的技能转交完整结果；内置模式用 `openspec-archive-change` | 主路径 |

## 扩展

新增一个工作流配置之外的阶段，只需要在上方「阶段对照表」对应的表里加一行。工作流配置之内的步骤（工件、apply、archive）由工作流配置自己声明，负责技能以 `openspec instructions` 为准，本技能无需改动。

---

再次强调：

- 本技能只判断和调用，产物一律由下游技能写入
- 工作流配置内的负责技能以 `openspec instructions` 为准；对不上时停下来报告，不猜测
- 每次"继续"都重新读取状态再判断

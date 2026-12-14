---
name: pmcoder-subagent-apply-change
description: |
  执行 PMCoder OpenSpec 变更的 `tasks.md`：单任务或共享状态紧耦合的任务组在当前会话直接实施并独立审查，互不冲突的任务批次派发隔离子代理并行实施。
  当用户说"开始实现""按 tasks 推进""用子代理执行这个变更""implement this change"时使用。
  还没有 `tasks.md` 时先用 `pmcoder-write-plans`。
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: "1.0"
---

# 变更任务实施与代码审查（OpenSpec）

根据 `tasks.md` 的依赖关系、共享状态与文件边界选择执行方式，并在每个任务组完成后进行独立代码质量审查：

- **直接实施模式**：整个变更仅 1 项任务，或组内任务共享运行时状态、存在紧耦合上下文时，在当前会话按任务切片逐项实施、验证并勾选，完成后派发独立审查员审查本组改动。
- **子代理并行模式**：任务批次在 `task-plan.mjs` 中互不冲突且依赖清晰时，为每个任务派发独立子代理（不继承父会话历史），按组集中进行代码质量审查。

**核心原则：** 任务隔离执行 + 每组独立代码质量审查（哈希绑定于 `.pmcoder/state.json`） = 高质量，快速迭代

## The Process

```mermaid
flowchart TB
    start["运行 openspec CLI，读取上下文文件，提取任务并划分任务组"]
    moreGroups{"还有更多任务组吗？"}
    finalReview["核实单任务完整审查，或派发全量终审"]
    done["交回实施结果、审查结论和待核实事项"]

    subgraph perGroup["每个任务组"]
        direction TB
        recordBase["记录本组开始前的提交 (BASE_SHA)"]
        impl["派遣实现子代理 (./implementer-prompt.md)"]
        ask{"实现子代理提出问题？"}
        answer["回答问题，提供上下文"]
        work["实现子代理进行实现、测试、提交、自审"]
        markDone["标记任务完成"]
        moreTasks{"本组还有更多任务吗？"}
        qualityReview["派遣代码质量审查员审查本组改动 (./code-quality-reviewer-prompt.md)"]
        qualityPass{"代码质量审查通过？"}
        qualityFix["派遣实现子代理修复质量问题"]

        recordBase --> impl
        impl --> ask
        ask -->|yes| answer
        answer --> impl
        ask -->|no| work
        work --> markDone
        markDone --> moreTasks
        moreTasks -->|yes| impl
        moreTasks -->|no| qualityReview
        qualityReview --> qualityPass
        qualityPass -->|no| qualityFix
        qualityFix -->|re-review| qualityReview
    end

    start --> recordBase
    qualityPass -->|yes| moreGroups
    moreGroups -->|yes| recordBase
    moreGroups -->|no| finalReview
    finalReview --> done

    classDef info fill:#ADD8E6
    class done info
```

## Step 1: Get OpenSpec Tasks

按照 `./references/openspec-workflow.md` 执行：
1. 选择 store（仅当用户指定了 store，或者工作内容位于某个 store 中时）：运行 `openspec store list --json` 找到 store id。之后所有读写规范和变更的命令都要带上 `--store <id>`。
2. 检查项目：运行 `openspec list --json`，读取 `root` 字段（见下方"处理 Blocked/缺失状态"）
3. 选择变更（用户指定、推断或提示）
4. 运行 `openspec status` 和 `openspec instructions apply` 以获取任务和上下文
   - 动态变更按 references/openspec-workflow.md 第 2 节核实审核有效性。每次恢复或重新派发前复查，未通过时停止实施。
5. 处理状态：
   - `blocked` → 参见下方"处理 Blocked/缺失状态"
   - 首次读取即为 `all_done` → 核对已有审查记录，将完成状态和待审事项交回导航
   - `ready` → 由主代理保留首次 apply 返回的 `lifecycle`。若有 `lifecycleError`，展示 `issues`、`fix` 并停止。按 `handling` 和动作的 `instructions` 在编辑或派发实施任务前执行一次 `before`。未配置则跳过，子代理不重复执行。

**处理 Blocked/缺失状态：**

**例外（必须停止）：** 如果 `openspec list` 或 `openspec status` 返回 `"root": null`，并且错误信息以 `Declared in` 或 `Invalid store declaration in` 开头、指向当前项目的 `openspec/config.yaml`（或 `config.yml`），说明项目声明了 store，但本机无法解析这个 store（store 未注册，或者 `store:` 这一行格式错误）。此时停止执行，把错误里的 `message` 和 `fix` 展示给用户，等待用户修复。这种情况不进入敏捷模式。

已有变更返回 `blocked` 时，列出 `missingArtifacts`，按 `instruction` 提示恢复，暂停实施和派发，不执行生命周期动作。

用户未指定变更、无相关活跃变更且已授权直接实施时，以下情况可进入敏捷模式：
- `"root": null`（项目没有配置 OpenSpec）
- `openspec list` 报错 "No OpenSpec changes directory found"
- `openspec status` 报告 "No active changes"

按可核实的需求和现有实现执行任务。无法确定变更归属或业务预期时先澄清。

以敏捷模式继续时，宣布："以敏捷模式继续完成开发任务！"。此模式不执行 OpenSpec 生命周期动作。

**不要附带创建根目录：** 除非用户明确要求，否则不要运行 `openspec init`，不要手动创建 `openspec/` 文件，也不要让命令自动创建它。

## Step 2: Read Context and Create TodoWrite

0. 解析 `openspec status` 返回的 `planningHome`、`changeRoot`、`actionContext`，这些字段限定了规划范围和编辑边界。派发子代理时，要把相关的编辑边界告诉子代理。
1. PMCoder 工作流使用 `openspec schema which "<schemaName>" --json` 返回的 `path` 定位 `scripts`。依赖未安装时运行 `npm ci --prefix "<path>/scripts"`。运行 `node "<path>/scripts/pmcoder.mjs" tasks --change "<name>"`（等价于 `task-plan.mjs "<sourcePath>"`）检查 `ok`、总数、已完成数及 `.pmcoder/state.json` 中有效的组审查。脚本报错或与 apply 进度不符时停止实施，按定位信息修正计划。
2. 读取已有的计划约束、风险和任务组完成标志。对即将执行的任务，运行 `node "<path>/scripts/pmcoder.mjs" tasks --change "<name>" --task N.M`，取 `task.text` 与 `context` 原文片段。核对任务来源行，按需补读关联业务规则、架构、共享类型、样式与未显式引用的依赖。增量合并后的行号指合并结果。
3. 使用所有待办任务创建 TodoWrite
4. 展示当前进度：所用 Schema、"N/M tasks complete"、剩余任务概要、CLI 返回的动态说明

**`context` 与 `operationGuidance`（来自 `openspec instructions apply`）：**
- `context` 是必须考虑的项目事实、规范和约束。`operationGuidance` 是可选建议，逐条评估，在适用并且与本工作流兼容时采纳。
- 子代理不自己读取这些字段，由你把与任务相关的约束写进实施者的 prompt。
- 两者都不能作为任务完成的证明，也不能取代 CLI 返回的任务、进度和 `contextFiles`。
- 如果 `context` 与 CLI 的控制值或用户的明确选择冲突，向用户报告冲突，以控制值为准。对不适用或有冲突的建议，说明不采纳的理由。
- 不要把 `context` 或 `operationGuidance` 原样复制进代码或规划工件。

**实施者上下文（Implementer context）：** 派发实施者子代理时，提供：
- 来自 openspec 任务文件的完整任务文本
- 来自 contextFiles 的相关规范/设计内容
- 架构上下文以及任务适用的位置
- 与任务相关的 `context` 约束、采纳的 `operationGuidance` 建议，以及编辑边界

## Step 3: Per-Group Execution Loop

**任务组：** tasks 文件中同一个 `## N.` 标题下的全部任务为一个任务组。tasks 文件没有分组标题时，全部任务视为一个任务组。

**批次调度与审查凭据**：仅从脚本返回的 `ready` 中取任务，`blocked` 列出等待的组、任务和冲突。同批任务全部结束并更新进度后重新计算。先处理 `review` 中待审查的组；每组代码质量审查通过后，运行 `node "<path>/scripts/pmcoder.mjs" tasks --change "<name>" --accept-review <组号> --evidence "<审查结论与提交范围>"`，由脚本对本组任务与文件计算哈希并写入 `.pmcoder/state.json`。组内代码发生变更时旧审查自动失效，需重新审查。所有组通过审查后才进入 Step 4。

跨组并行须有独立的提交范围和测试环境，按组分别记录基线和终点。共用提交历史时一次只执行一个组。检查符号链接、共享资源和隐含依赖，有交集或无法判断时串行。

对于每个任务组：

1. **记录起点（Record base）** — 记下本组第一个任务开始前的提交，作为组审查的 `BASE_SHA`
2. 对组内每个任务（或一批并行任务）：
   1. **执行任务**：独立任务按 `Model Selection` 章节模型表派发实施子代理（`./implementer-prompt.md`），提供完整任务文本 + 切片上下文；单任务或共享状态紧耦合任务在当前会话直接按同样规范与验证要求实现并自验
   2. **处理实施者问题（Handle implementer questions）** — 清晰地回答，如果需要提供额外的上下文
   3. **标记完成（Mark complete）** — 任务完成且验证通过后，同时更新 TodoWrite 和任务文件中的复选框切换（`- [ ]` → `- [x]`）
3. **派发代码质量审查员**（`./code-quality-reviewer-prompt.md`）。按 `Model Selection` 选择审查模型。本组全部完成后，提供本组任务、验证证据和 `BASE_SHA..HEAD`。整个变更只有一项任务时，一并提供完整变更范围与验收要求，按终审标准独立审查。通过后执行 `--accept-review` 写入当前版本审查凭据。
4. **处理审查问题（Handle review issues）** — 没有 Critical 和 Important 问题即为通过，不以审查员的合并结论为准。Minor 问题记入待办清单，留给 Step 4 的最终审查，不触发修复。存在 Critical 或 Important 问题时，派发实施者子代理按问题清单修复。复审只提供上一轮的问题清单和修复提交的 diff，由审查员逐条确认。修复 2 轮后仍未通过，暂停并按 `./references/openspec-workflow.md` 第 7 节向用户报告剩余问题

## Step 4: Post-Completion

本次从 `ready` 开始时，先刷新 apply 进度。配置跟踪时必须达到 `all_done`；无跟踪时需确认实施结束。由主代理按步骤 1 保存的指令执行一次 `lifecycle.completed`（若有）。暂停或阻塞时跳过完成动作及收尾。

所有任务完成后：
1. 按 `pmcoder`「实现与收尾」核对单任务的独立审查是否覆盖当前完整实现和验证结果。满足时沿用同一结论。多任务、证据缺失或审查后发生变化时，派发完整终审，附上各组 Minor 问题清单。局部复审只证明对应问题已处理。
2. 汇总各实施者报告中的 `BLOCKED` 与 `DONE_WITH_CONCERNS` 经过，以及审查修复轮次中的问题与解法，交给 `project-context` 技能沉淀到知识库
3. 按 `./references/openspec-workflow.md` 第 6 节返回状态、审查结论和待处理项，交回 pmcoder 推进测试和验收。

## Model Selection

每次派发子代理时，根据子代理角色与任务特征对照下表显式指定 `model` 参数，避免依赖会话默认模型：

| 任务场景                       | 判定依据                                                                 | 推荐模型                      |
| :-------------------------- | :-------------------------------------------------------------------- | :------------------------- |
| **配置、脚手架与机械性修改**（实施子代理）    | 项目初始化、配置文件、常量与类型定义、文档澄清同步，或规范明确且无复杂分支的 1–2 个文件修改                     | `deepseek-v4.1-flash` |
| **常规业务实现与自动化测试**（实施子代理）    | 单模块服务逻辑、数据模型与存储层、接口端点实现、公共工具函数、单元测试与接口集成测试编写                         | `deepseek-v4.1-flash` |
| **前端界面开发与页面设计还原**（实施子代理）   | 页面与组件结构实现、交互状态绑定、对照 `prototype.html` 调整布局与样式的设计还原任务、前端端到端测试          | `deepseek-v4.1-flash`      |
| **受阻升级**（实施子代理） | 低阶模型回报 `BLOCKED`（需更强推理）后的升级重派 | `cpa/gpt-6.1-sol`         |
| **代码质量审查**（审查子代理）          | Step 3 每个任务组完成后的组级代码质量审查、修复后复审，以及 Step 4 的全量最终代码审查                   | `cpa/claude-opus-5-5`     |

## Handling Implementer Status

- **DONE:** 标记任务完成。如果是本组最后一个任务，进入组审查。
- **DONE_WITH_CONCERNS:** 在继续之前阅读顾虑。如果是关于正确性的顾虑，在审查之前解决。如果任务需要的工作超出规范描述，或者实施者缩减、推迟、简化了规定行为，暂停并向用户提出新增范围，由用户决定。如果实现中暴露了设计问题，建议先更新规划工件。如果只是观察结果，记录后继续。
- **NEEDS_CONTEXT:** 提供缺失的上下文并重新派发。
- **BLOCKED:** 评估阻碍因素：
  1. 上下文问题 → 提供更多上下文并重新派发
  2. 需要更多推理 → 使用能力更强的模型重新派发
  3. 任务过大 → 拆分成更小的片段
  4. 计划本身有误 → 升级到人工处理

- **切勿（Never）** 忽略升级请求或强制同一模型在不加修改的情况下重试。

## Prompt Templates

- `./implementer-prompt.md` - 派发实施者子代理
- `./code-quality-reviewer-prompt.md` - 派发代码质量审查员子代理

## Red Flags

**切勿（Never）：**
- 跳过任务组的代码质量审查
- 在审查存在未修复问题的情况下继续
- 在改动文件有重叠的情况下并行派发多个实现子代理（先检查文件路径）
- 让子代理读取上下文文件（应直接提供完整文本）
- 跳过场景设置上下文（子代理需要了解任务适用的位置）
- 忽略子代理的问题（在让他们继续之前先回答问题）
- 跳过审查循环（审查员发现问题 = 实施者修复 = 再次审查）
- 让实施者的自我审查替代实际审查
- 在组审查存在未解决问题时进入下一个任务组
- 悄悄缩减、推迟或简化规定行为，或者不经用户确认就接受超出规范的范围
- 把部分完成或推迟的任务标记为 `- [x]`（只有规定行为全部实现后才能标记）

**如果子代理提问（If subagent asks questions）：**
- 清晰完整地回答
- 如果需要，提供额外的上下文
- 不要催促他们进入实施阶段

**如果审查员发现问题（If reviewer finds issues）：**
- 派发实施者子代理，按审查员的 Critical 和 Important 问题修复
- 审查员只核对上一轮问题清单是否已解决
- 修复 2 轮后仍未通过，暂停并向用户报告

**如果子代理任务失败（If subagent fails task）：**
- 派发包含明确指令的修复子代理
- 不要尝试手动修复（会导致上下文污染）

## Integration

**必需项（Required）：**
- **OpenSpec CLI** — 任务发现、状态和状态管理
- **pmcoder-using-git-worktrees** — 可选：需要隔离分支工作区时在开始前设置

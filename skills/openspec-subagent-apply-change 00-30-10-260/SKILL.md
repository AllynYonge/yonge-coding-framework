---
name: openspec-subagent-apply-change
description: Use when executing OpenSpec changes with independent tasks using subagents in the current session
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: "1.0"
---

# Subagent-Driven Development (OpenSpec)

执行 OpenSpec 变更时，在当前会话中为每个任务派发新的子代理（subagent），并在每次任务后进行两阶段审查：先进行规范合规性审查，然后进行代码质量审查。

**为什么使用子代理（subagents）：** 你将任务委托给具有隔离上下文的专门代理。通过精确构建它们的指令和上下文，你可以确保它们保持专注并成功完成任务。它们永远不应该继承你会话的上下文或历史记录——你只需构建它们确切需要的内容。这也为你自己的协调工作保留了上下文。

**核心原则：** 每个任务使用新子代理 + 两阶段审查（规范审查后进行质量审查） = 高质量，快速迭代

## 参数

| 参数 | 可选值 | 默认值 | 说明 |
|------|--------|--------|------|
| `--reviewer-level` | `auto`, `low`, `medium`, `high` | `auto` | 控制所有任务的审查深度 |

**映射关系：**
- `auto` — 按下方"审查层级分类"规则动态分类每个任务
- `high` — 强制所有任务为 Tier 1（完整规范审查 + 代码质量审查）
- `medium` — 强制所有任务为 Tier 2（仅规范审查）
- `low` — 强制所有任务为 Tier 3（仅实现者自审）

当 `--reviewer-level` 不为 `auto` 时，跳过逐任务分类步骤，统一应用指定层级。启动时宣布："Reviewer level: <level>（所有任务 → Tier N）"。

## When to Use

```dot
digraph when_to_use {
    "Have OpenSpec change?" [shape=diamond];
    "Tasks mostly independent?" [shape=diamond];
    "Stay in this session?" [shape=diamond];
    "openspec-subagent-apply-change" [shape=box];
    "openspec-executing-plans" [shape=box];
    "Manual execution or brainstorm first" [shape=box];

    "Have OpenSpec change?" -> "Tasks mostly independent?" [label="yes"];
    "Have OpenSpec change?" -> "Manual execution or brainstorm first" [label="no"];
    "Tasks mostly independent?" -> "Stay in this session?" [label="yes"];
    "Tasks mostly independent?" -> "Manual execution or brainstorm first" [label="no - tightly coupled"];
    "Stay in this session?" -> "openspec-subagent-apply-change" [label="yes"];
    "Stay in this session?" -> "openspec-executing-plans" [label="no - parallel session"];
}
```

**对比 Executing Plans (parallel session)：**
- 同一会话（无上下文切换）
- 每个任务使用新子代理（无上下文污染）
- 每个任务后的两阶段审查：先进行规范合规性审查，然后进行代码质量审查
- 迭代速度更快（任务之间无需人工介入）

## The Process

```dot
digraph process {
    rankdir=TB;

    "运行 openspec CLI，读取上下文文件，提取任务" [shape=box];
    "为每个任务分配审查层级 (1/2/3)" [shape=box];

    subgraph cluster_per_task {
        label="每个任务（审查深度因层级而异）";
        "派遣实现子代理 (./implementer-prompt.md)" [shape=box];
        "实现子代理提出问题？" [shape=diamond];
        "回答问题，提供上下文" [shape=box];
        "实现子代理进行实现、测试、提交、自审" [shape=box];
        "检查审查层级" [shape=diamond];
        "派遣规范审查子代理 (./spec-reviewer-prompt.md)" [shape=box];
        "规范审查通过？" [shape=diamond];
        "修复规范差距" [shape=box];
        "派遣代码质量审查员 (./code-quality-reviewer-prompt.md)" [shape=box];
        "代码质量审查通过？" [shape=diamond];
        "修复质量问题" [shape=box];
        "标记任务完成" [shape=box];
    }

    "还有更多任务吗？" [shape=diamond];
    "派遣最终代码审查子代理对整个实现进行审查" [shape=box];
    "使用 superpower-cleanup-development-branch" [shape=box style=filled fillcolor=lightgreen];
    "显示 OpenSpec 完成状态，建议归档" [shape=box style=filled fillcolor=lightblue];

    "运行 openspec CLI，读取上下文文件，提取任务" -> "为每个任务分配审查层级 (1/2/3)";
    "为每个任务分配审查层级 (1/2/3)" -> "派遣实现子代理 (./implementer-prompt.md)";
    "派遣实现子代理 (./implementer-prompt.md)" -> "实现子代理提出问题？";
    "实现子代理提出问题？" -> "回答问题，提供上下文" [label="yes"];
    "回答问题，提供上下文" -> "派遣实现子代理 (./implementer-prompt.md)";
    "实现子代理提出问题？" -> "实现子代理进行实现、测试、提交、自审" [label="no"];
    "实现子代理进行实现、测试、提交、自审" -> "检查审查层级";
    "检查审查层级" -> "派遣规范审查子代理 (./spec-reviewer-prompt.md)" [label="Tier 1 或 2"];
    "检查审查层级" -> "标记任务完成" [label="Tier 3"];
    "派遣规范审查子代理 (./spec-reviewer-prompt.md)" -> "规范审查通过？";
    "规范审查通过？" -> "修复规范差距" [label="no"];
    "修复规范差距" -> "派遣规范审查子代理 (./spec-reviewer-prompt.md)" [label="re-review"];
    "规范审查通过？" -> "派遣代码质量审查员 (./code-quality-reviewer-prompt.md)" [label="yes, Tier 1"];
    "规范审查通过？" -> "标记任务完成" [label="yes, Tier 2"];
    "派遣代码质量审查员 (./code-quality-reviewer-prompt.md)" -> "代码质量审查通过？";
    "代码质量审查通过？" -> "修复质量问题" [label="no"];
    "修复质量问题" -> "派遣代码质量审查员 (./code-quality-reviewer-prompt.md)" [label="re-review"];
    "代码质量审查通过？" -> "标记任务完成" [label="yes"];
    "标记任务完成" -> "还有更多任务吗？";
    "还有更多任务吗？" -> "派遣实现子代理 (./implementer-prompt.md)" [label="yes"];
    "还有更多任务吗？" -> "派遣最终代码审查子代理对整个实现进行审查" [label="no"];
    "派遣最终代码审查子代理对整个实现进行审查" -> "使用 superpower-cleanup-development-branch";
    "使用 superpower-cleanup-development-branch" -> "显示 OpenSpec 完成状态，建议归档";
}
```

## Step 1: Get OpenSpec Tasks

按照 `./references/openspec-workflow.md` 执行：
1. 选择 store（仅当用户指定了 store，或者工作内容位于某个 store 中时）：运行 `openspec store list --json` 找到 store id。之后所有读写规范和变更的命令都要带上 `--store <id>`。
2. 检查项目：运行 `openspec list --json`，读取 `root` 字段（见下方"处理 Blocked/缺失状态"）
3. 选择变更（用户指定、推断或提示）
4. 运行 `openspec status` 和 `openspec instructions apply` 以获取任务和上下文
5. 处理状态：
   - `blocked` → 参见下方"处理 Blocked/缺失状态"
   - `all_done` → 祝贺，建议归档
   - 其他 → 继续

**处理 Blocked/缺失状态：**

**例外（必须停止）：** 如果 `openspec list` 或 `openspec status` 返回 `"root": null`，并且错误信息以 `Declared in` 或 `Invalid store declaration in` 开头、指向当前项目的 `openspec/config.yaml`（或 `config.yml`），说明项目声明了 store，但本机无法解析这个 store（store 未注册，或者 `store:` 这一行格式错误）。此时停止执行，把错误里的 `message` 和 `fix` 展示给用户，等待用户修复。这种情况不进入敏捷模式。

除此以外，以下任何情况都表示 openspec 上下文不完整，但都不应阻断开发：
- `blocked` 状态（部分工件缺失）
- `"root": null`（项目没有配置 OpenSpec）
- `openspec list` 报错 "No OpenSpec changes directory found"
- `openspec status` 报告 "No active changes"

**以上所有情况，均直接以敏捷模式继续** — 使用当前可用的上下文（proposal、部分 specs、Tasks、或用户的口头描述）执行任务。这是验证性/原型项目的正确默认行为，此时快速跑通项目比规范完整性更重要。

以敏捷模式继续时，宣布："以敏捷模式继续完成开发任务！"。如果 `missingArtifacts` 不为空，同时列出缺失的工件。默认审查层级为 Tier 2 或更低（在规范不完整时，完整的规范审查意义有限）。

**不要附带创建根目录：** 除非用户明确要求，否则不要运行 `openspec init`，不要手动创建 `openspec/` 文件，也不要让命令自动创建它。

## Step 2: Read Context and Create TodoWrite

0. 解析 `openspec status` 返回的 `planningHome`、`changeRoot`、`actionContext`，这些字段限定了规划范围和编辑边界。派发子代理时，要把相关的编辑边界告诉子代理。
1. 读取 `contextFiles` 中列出的所有文件（提案、规范、设计、任务等）
2. 提取所有任务及其完整文本和上下文
3. 使用所有待办任务创建 TodoWrite
4. 展示当前进度：所用 Schema、"N/M tasks complete"、剩余任务概要、CLI 返回的动态说明

**`context` 与 `operationGuidance`（来自 `openspec instructions apply`）：**
- `context` 是必须考虑的项目事实、规范和约束。`operationGuidance` 是可选建议，逐条评估，在适用并且与本工作流兼容时采纳。
- 子代理不自己读取这些字段，由你把与任务相关的约束写进实施者和规范审查员的 prompt。
- 两者都不能作为任务完成的证明，也不能取代 CLI 返回的任务、进度和 `contextFiles`。
- 如果 `context` 与 CLI 的控制值或用户的明确选择冲突，向用户报告冲突，以控制值为准。对不适用或有冲突的建议，说明不采纳的理由。
- 不要把 `context` 或 `operationGuidance` 原样复制进代码或规划工件。

**实施者上下文（Implementer context）：** 派发实施者子代理时，提供：
- 来自 openspec 任务文件的完整任务文本
- 来自 contextFiles 的相关规范/设计内容
- 架构上下文以及任务适用的位置
- 与任务相关的 `context` 约束、采纳的 `operationGuidance` 建议，以及编辑边界

**规范审查员上下文（Spec reviewer context）：** 使用 openspec 规范文件作为“请求内容”（What Was Requested）来进行规范合规性审查。同时提供与任务相关的 `context` 约束，用于检查实现是否违反这些约束。

## 审查层级分类

**如果 `--reviewer-level` 设置为 `low`、`medium` 或 `high`：** 跳过本节——对所有任务统一应用强制层级。

**如果 `--reviewer-level` 为 `auto`（默认）：** 在进入执行循环之前，逐个任务独立分配审查层级——即使相邻任务属于同一主题或依赖链，其复杂度和下游影响也可能不同。最终的完成后审查（Step 4）会兜底遗漏，因此逐任务的审查深度可以安全地变化。

**Tier 1 — 完整审查**（规范审查 → 代码质量审查）
- 涉及多文件的非平凡逻辑变更
- 定义接口、数据模型或被后续任务依赖的模式的任务
- 安全敏感或数据完整性关键的代码

**Tier 2 — 轻量审查**（仅规范审查，跳过逐任务的代码质量审查）
- 职责单一、规范清晰但复杂度适中的任务
- 下游影响有限的任务（叶子功能、隔离模块）
- 在已充分理解的领域进行的中期迭代

**Tier 3 — 仅实现者自审**（跳过两项外部审查）
- 样板代码、配置、脚手架或机械性接线
- 下游影响接近零的任务
- 项目引导阶段，首要目标是尽快跑通项目

**分类输入：**

| 维度 | → 更高层级 | → 更低层级 |
|------|-----------|-----------|
| 复杂度 | 多文件、分支逻辑、新模式 | 单文件、机械性、遵循现有模式 |
| 下游影响 | 定义他人依赖的接口/模型 | 叶子任务，无依赖者 |
| 项目阶段 | 迭代关键功能 | 引导 / 验证原型 |

拿不准时，默认 Tier 2（轻量审查）。开始每个任务时宣布层级，以便用户可以覆盖。

## Step 3: Per-Task Execution Loop

**并行派发：** 当多个待执行任务改动的文件完全不重叠时，可以并行派发它们的实现子代理以节省时间。检查每个任务描述中列出的文件路径——如果没有重叠，并行是安全的。所有并行实现者完成后，按顺序执行各自的审查。如果不确定是否有重叠，回退到串行。

对于每个任务（或一批并行任务），应用上面分配的审查层级：

**所有层级：**
1. **派发实施者（Dispatch implementer）** (`./implementer-prompt.md`) 提供完整任务文本 + openspec 上下文
2. **处理实施者问题（Handle implementer questions）** — 清晰地回答，如果需要提供额外的上下文

**Tier 1（完整审查）— 额外：**
3. **派发规范审查员（Dispatch spec reviewer）** (`./spec-reviewer-prompt.md`) 在实施者报告 DONE 后
4. **派发代码质量审查员（Dispatch code quality reviewer）** (`./code-quality-reviewer-prompt.md`) 在规范审查通过后

**Tier 2（轻量审查）— 额外：**
3. **派发规范审查员（Dispatch spec reviewer）** (`./spec-reviewer-prompt.md`) 在实施者报告 DONE 后
4. 跳过逐任务的代码质量审查（延迟到 Step 4 最终审查）

**Tier 3（仅自审）：**
3. 依赖实施者的自审。跳过两项外部审查。

**所有层级 — 最后：**
- **标记完成（Mark complete）** — 同时更新 TodoWrite 和任务文件中的复选框切换 (`- [ ]` → `- [x]`)

## Step 4: Post-Completion

所有任务完成后：
1. 为整个实施过程派发最终的代码审查员
2. 使用 **superpower-cleanup-development-branch** 技能处理合并/PR/清理
3. 显示 OpenSpec 完成状态（根据 `./references/openspec-workflow.md` 第 6 节）
4. 建议用户执行针对此变更的归档操作

## Model Selection

使用能够处理每个角色的最低性能模型，以节省成本并提高速度。

- **机械性实施任务（Mechanical implementation tasks）**（隔离的函数、清晰的规范、1-2个文件）：使用快速、便宜的模型。
- **集成和判断任务（Integration and judgment tasks）**（多文件协调、模式匹配、调试）：使用标准模型。
- **架构、设计和审查任务（Architecture, design, and review tasks）**：使用性能最强的可用模型。

## Handling Implementer Status

- **DONE:** 继续进行规范合规性审查。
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
- `./spec-reviewer-prompt.md` - 派发规范合规性审查员子代理
- `./code-quality-reviewer-prompt.md` - 派发代码质量审查员子代理

## Red Flags

**切勿（Never）：**
- 跳过 Tier 1 任务的审查（规范合规性 和 代码质量均为必需）
- 跳过 Tier 2 任务的规范审查
- 在已执行的审查存在未修复问题的情况下继续
- 在改动文件有重叠的情况下并行派发多个实现子代理（先检查文件路径）
- 让子代理读取上下文文件（应直接提供完整文本）
- 跳过场景设置上下文（子代理需要了解任务适用的位置）
- 忽略子代理的问题（在让他们继续之前先回答问题）
- 接受规范合规性上”差不多就行”（在执行规范审查时）
- 跳过审查循环（审查员发现问题 = 实施者修复 = 再次审查）
- 让实施者的自我审查替代 Tier 1/2 任务的实际审查
- **在规范合规性通过之前就开始代码质量审查**（顺序错误）
- 在任一已执行的审查存在未解决问题时进入下一个任务
- 将高影响或安全敏感的任务分类为 Tier 3
- 悄悄缩减、推迟或简化规定行为，或者不经用户确认就接受超出规范的范围
- 把部分完成或推迟的任务标记为 `- [x]`（只有规定行为全部实现后才能标记）

**如果子代理提问（If subagent asks questions）：**
- 清晰完整地回答
- 如果需要，提供额外的上下文
- 不要催促他们进入实施阶段

**如果审查员发现问题（If reviewer finds issues）：**
- 实施者（同一子代理）修复它们
- 审查员再次审查
- 重复，直到获得批准

**如果子代理任务失败（If subagent fails task）：**
- 派发包含明确指令的修复子代理
- 不要尝试手动修复（会导致上下文污染）

## Integration

**必需项（Required）：**
- **OpenSpec CLI** — 任务发现、状态和状态管理
- **superpowers-using-git-worktrees** - REQUIRED: 开始前设置隔离的工作区
- **superpower-cleanup-development-branch** - 在所有任务后完成开发

**所有任务完成之后（Post-completion）：**
- 建议运行 `openspec archive`

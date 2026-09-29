---
name: openspec-onboard
description: OpenSpec 引导式新手教程——通过解说和真实代码库实践，完整走通一个工作流周期。当用户输入 "openspec onboard" 或 "opsx onboard" 时也可使用。
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: 需要 openspec CLI。
metadata:
  author: openspec
  version: "1.0"
  generatedBy: "1.13.2"
---

引导用户完成首个完整的 OpenSpec 工作流周期。这是一次教学体验——你将在用户的代码库中完成真实的工作，同时解释每个步骤。

**Store 选择：** 如果用户指定了一个 store（store 是注册在本机上的独立 OpenSpec 仓库）或者工作内容位于某个 store 中，请运行 `openspec store list --json` 来发现已注册的 store id，然后在读取或写入规范（specs）和变更（changes）的命令（`new change`、`status`、`instructions`、`list`、`show`、`validate`、`archive`、`doctor`、`context`、`schemas`、`view`）后附加 `--store <id>`。一旦选定，在后续工作流程中应将 `--store <id>` 作为固定参数持续使用。下面列出的所有未指定范围的命令示例均为简写：在运行之前，请务必追加该选项。例如，应运行 `openspec status --change "<name>" --json --store "<id>"`，而不是下面展示的未指定范围的形式。其他命令不接受此选项。命令输出的提示信息中已包含该选项；在后续操作中请保持携带。如果未指定 store，命令将作用于最近的本地 `openspec/` 根目录。

**项目检查：** 这些步骤要求项目已经在使用 OpenSpec。在执行任何写入操作（`new change`、`archive`、`sync specs` 或编写工件文件）的第一步之前，请先确认项目是否具有根目录：运行 `openspec list --json`（在选择了 store 时附加 `--store <id>`，因为此时 store 即为根目录）并读取 `root` 字段。存在 root 对象表示项目已配置完毕。`"root": null` 表示未配置——当前不存在 `openspec/` 目录，执行写入操作（例如 `openspec new change`）会附带创建一个目录。该命令还会以非零状态码退出，这正是表示未初始化的结果，而非 CLI 故障，因此请直接解析 JSON，而不要重试或绕过处理。

有一种 `"root": null` 的情况与未初始化无关：当 `status` 错误信息以 `Declared in` 或 `Invalid store declaration in` 开头并指明了当前项目的 `openspec/config.yaml`（或 `config.yml`）时，说明项目通过其声明的 store 使用 OpenSpec，但本机无法解析该 store（store 未注册，或者 `store:` 行格式错误）。此时切勿将其视为未初始化并跳过以下分支：请在写入之前停止操作，并向用户展示该错误的 `message` 与 `fix`。

除此以外，若确实无 root，后续操作取决于进入本工作流的方式：

- **自动选择**：由你自行选择本工作流，用户并未提及 OpenSpec、未提及本技能名，也未运行对应的斜杠命令。此时应停止使用 OpenSpec，像未安装 OpenSpec 时一样正常回应用户需求。不要要求用户进行任何配置，也不要提及 OpenSpec 配置。
- **显式 OpenSpec 请求**：用户明确指明了 OpenSpec、提到了本技能名或运行了对应的斜杠命令。在写入前停止操作，并询问用户如何继续：配置当前项目（`openspec init`）、以已有 store 为目标（`--store <id>`），或者本次请求不使用 OpenSpec 继续进行。等待用户回应。

在这两种分支下，绝不要将创建根目录作为附带操作：除非用户明确要求，否则切勿运行 `openspec init`，切勿手动创建 `openspec/` 文件，也切勿让命令自动创建它。

---

## 运行前检查（Preflight）

在开始之前，检查是否已安装 OpenSpec CLI：

```bash
# Unix/macOS
openspec --version 2>&1 || echo "CLI_NOT_INSTALLED"
# Windows (PowerShell)
# if (Get-Command openspec -ErrorAction SilentlyContinue) { openspec --version } else { echo "CLI_NOT_INSTALLED" }
```

**若 CLI 未安装：**
> OpenSpec CLI 尚未安装。请先安装，然后再回来运行 `$openspec-onboard (Codex) or /openspec-onboard (other agents)`。

若未安装，在此停止。

---

## 阶段 1：欢迎使用

展示内容：

```
## 欢迎使用 OpenSpec！

我会用你代码库里的一个真实任务，带你走完一个完整的变更周期——从想法到实现。过程中你会边做边学会这套工作流。

**我们要做的事：**
1. 在你的代码库中挑一个小而真实的任务
2. 简单探索一下问题
3. 创建一个变更（承载这次工作的容器）
4. 构建工件：proposal → specs → design → tasks
5. 实现各项任务
6. 归档已完成的变更

**预计用时：** 约 15-20 分钟

我们先找一件要做的事。
```

---

## 阶段 2：任务选择

### 代码库分析

扫描代码库以寻找细微的改进机会。寻找以下内容：

1. **TODO/FIXME 注释** - 在代码文件中搜索 `TODO`、`FIXME`、`HACK`、`XXX`
2. **缺失的错误处理** - 吞掉错误的 `catch` 块、没有 try-catch 的高风险操作
3. **缺少测试的函数** - 将 `src/` 与测试目录进行交叉比对
4. **类型问题** - TypeScript 文件中的 `any` 类型（`: any`、`as any`）
5. **调试残留** - 非调试代码中的 `console.log`、`console.debug`、`debugger` 语句
6. **缺失的校验** - 没有校验逻辑的用户输入处理函数

同时检查最近的 git 记录：
```bash
# Unix/macOS
git log --oneline -10 2>/dev/null || echo "No git history"
# Windows (PowerShell)
# git log --oneline -10 2>$null; if ($LASTEXITCODE -ne 0) { echo "No git history" }
```

### 展示建议

根据你的分析，提出 3-4 个具体建议：

```
## 任务建议

扫描你的代码库后，下面几个任务适合作为入门：

**1. [最有价值的任务]**
   位置：`src/path/to/file.ts:42`
   范围：约 1-2 个文件，约 20-30 行
   推荐理由：[简要原因]

**2. [第二个任务]**
   位置：`src/another/file.ts`
   范围：约 1 个文件，约 15 行
   推荐理由：[简要原因]

**3. [第三个任务]**
   位置：[位置]
   范围：[估计]
   推荐理由：[简要原因]

**4. 其他任务？**
   告诉我你想做什么。

你对哪个任务感兴趣？（选一个编号，或描述你自己的任务）
```

**若未发现任何内容：** 回退到询问用户想要构建什么：
> 我没有在你的代码库中找到明显的小改进点。有没有什么你一直想加上或修复的小功能？

### 任务范围安全边界

如果用户选择或描述了过于庞大的任务（重大特性、需要多天的工作）：

```
这个任务很有价值，但对第一次走 OpenSpec 流程来说可能偏大。

学习工作流时，任务越小越好——这样你能看到完整的周期，而不会卡在实现细节里。

**选项：**
1. **拆小一点** - [用户的任务] 中最小的有用部分是什么？也许只做 [具体切片]？
2. **换一个任务** - 选其他建议中的一个，或者另一个小任务？
3. **照做** - 如果你确实想做这个，也可以，只是会花更长时间。

你想怎么做？
```

如果用户坚持，允许其覆盖此建议——这是一个软性安全边界。

---

## 阶段 3：探索演示

选定任务后，简要演示探索模式：

```
在创建变更之前，我先快速演示一下**探索模式**——它用来在确定方向之前把问题想清楚。
```

花费 1-2 分钟调查相关代码：
- 读取涉及的文件
- 若有帮助，绘制一个简单的 ASCII 图表
- 记录需要考量的注意事项

```
## 快速探索

[你的简要分析——发现了什么，有哪些需要考虑的点]

┌─────────────────────────────────────────┐
│   [可选：有帮助时画一张 ASCII 图]        │
└─────────────────────────────────────────┘

探索模式（`$openspec-explore (Codex) or /openspec-explore (other agents)`）就是用来做这类思考的——在实现之前先调查清楚。任何需要把问题想清楚的时候都可以使用它。

现在我们来创建一个变更，用来承载这次工作。
```

**暂停（PAUSE）** - 等待用户确认后再继续。

---

## 阶段 4：创建变更

**解释说明（EXPLAIN）：**
```
## 创建变更

OpenSpec 中的“变更”是一个容器，装着围绕一项工作的全部思考和规划。它位于 `openspec status --change "<name>" --json` 返回的 `changeRoot`，里面存放你的工件——proposal、specs、design、tasks。

我来为这个任务创建一个变更。
```

**执行操作（DO）：** 使用推导出的 kebab-case 名称创建变更：
```bash
openspec new change "<derived-name>"
```

**展示成果（SHOW）：**
```
已创建：<changeRoot from status JSON>

目录结构：
```
<changeRoot>/
├── proposal.md    ← 为什么做这件事（空，稍后填写）
├── design.md      ← 打算怎么实现（空）
├── specs/         ← 详细需求（空）
└── tasks.md       ← 实现清单（空）
```

现在来填写第一个工件——提案。
```

---

## 阶段 5：提案

**解释说明（EXPLAIN）：**
```
## 提案

提案记录我们**为什么**要做这个变更，以及它在整体上**涉及什么**。它相当于这项工作的“一句话介绍”。

我会根据我们的任务起草一份。
```

**执行操作（DO）：** 起草提案内容（暂不保存）：

`<capability-path>` 是相对于 `specs/` 的规范目录（例如 `user-auth` 或 `identity/user-auth`）。对于修改的能力，使用完全相同的现有路径。对于新能力，遵循项目既有的规范组织结构。

```
这是提案草稿：

---

# Proposal

## Why

[用 1-2 句话说明问题或机会]

## What Changes

[用要点列出会有哪些不同]

## Capabilities

### New Capabilities
- `<capability-path>`: [简要描述]

### Modified Capabilities
<!-- 如果修改了现有行为 -->
- `<existing-capability-path>`: [简要描述]

## Impact

- `src/path/to/file.ts`: [改动内容]
- [其他涉及的文件]

---

这样写符合你的意图吗？保存前我可以再调整。
```

**暂停（PAUSE）** - 等待用户批准/反馈。

用户批准后，保存提案：
```bash
openspec instructions proposal --change "<name>" --json
```
然后将内容写入来自 `openspec instructions proposal --change "<name>" --json` 的 `resolvedOutputPath`。

```
提案已保存。这是你的“为什么”文档——随着理解加深，随时可以回来修改。

下一步：规范。
```

---

## 阶段 6：规范

**解释说明（EXPLAIN）：**
```
## 规范

规范用精确、可测试的方式定义我们要构建**什么**。它采用“需求/场景”格式，让预期行为一目了然。

像这样的小任务，可能只需要一个规范文件。
```

**执行操作（DO）：** 解析应在何处创建规范文件：
```bash
openspec instructions specs --change "<name>" --json
# 使用来自 JSON 的 resolvedOutputPath。若其为 glob，根据 schema 指导和变更上下文选择具体文件路径。
```

起草规范内容：

```
这是规范：

---

# Spec Delta

## ADDED Requirements

### Requirement: <Name>

<描述系统应当做什么>

#### Scenario: <Scenario name>

- **WHEN** <触发条件>
- **THEN** <预期结果>
- **AND** <如有需要，补充结果>

---

WHEN/THEN/AND 这种格式让需求可以被测试。你可以直接把它们当作测试用例来读。
```

保存到根据 `resolvedOutputPath` 选择的具体文件路径。

---

## 阶段 7：设计

**解释说明（EXPLAIN）：**
```
## 设计

设计记录我们**怎么**构建它——技术决策、取舍和实现思路。

小变更的设计可以很简短。这没问题——不是每个变更都需要深入的设计讨论。
```

**执行操作（DO）：** 起草 design.md：

```
这是设计：

---

# Design

## Context

[简要说明当前状态]

## Goals / Non-Goals

**Goals:**
- [我们要达成的目标]

**Non-Goals:**
- [明确不在范围内的内容]

## Decisions

### Decision 1: [Key decision]

[说明实现思路和理由]

---

对于小任务，这样就能记录关键决策，不会过度设计。
```

保存到来自 `openspec instructions design --change "<name>" --json` 的 `resolvedOutputPath`。

---

## 阶段 8：任务

**解释说明（EXPLAIN）：**
```
## 任务

最后，我们把工作拆成实现任务——这些复选框会驱动 apply 阶段。

任务应当小而清晰，并按合理顺序排列。每组任务都包含自身工作所需的测试和文档——最后一组只用于集成检查。
```

**执行操作（DO）：** 根据规范和设计生成任务：

```
这是实现任务：

---

# Tasks

## 1. [Category or file]

- [ ] 1.1 [具体任务] — verify: [测试、命令、可观察的行为或交付的工件]
- [ ] 1.2 [具体任务] — verify: [测试、命令、可观察的行为或交付的工件]

## 2. Integration Verification

- [ ] 2.1 Verify [更大范围的集成或系统行为] with [端到端测试或可观察的结果]

---

每个复选框都会成为 apply 阶段的一个工作单元。这样的任务拆分合适吗？
```

**暂停（PAUSE）** - 等待用户批准/反馈。

批准后，保存到来自 `openspec instructions tasks --change "<name>" --json` 的 `resolvedOutputPath`。

然后询问：
> "任务已保存。准备好开始实现了吗？"

**暂停（PAUSE）** - 在开始实现之前等待用户确认。

---

## 阶段 9：应用（代码实现）

**解释说明（EXPLAIN）：**
```
## 代码实现

现在我们逐个实现任务，完成一个勾选一个。每个任务开始时我会说明，并不时指出规范或设计是如何影响实现思路的。
```

**执行操作（DO）：** 针对每个任务：

1. 声明："正在处理任务 N：[描述]"
2. 在代码库中实现该变更
3. 自然地引用规范/设计："规范要求 X，所以我这样做 Y"
4. 在 tasks.md 中标记完成：`- [ ]` → `- [x]`
5. 简要状态："✓ 任务 N 已完成"

保持解说适度克制——不要过度解释每一行代码。

所有任务完成后：

```
## 实现完成

所有任务均已完成：
- [x] 任务 1
- [x] 任务 2
- [x] ...

变更已实现！还差最后一步——归档。
```

---

## 阶段 10：归档

**解释说明（EXPLAIN）：**
```
## 归档

变更完成后，我们把它归档。归档路径由 `planningHome.changesDir` 和日期决定。

归档的变更会成为项目的决策历史——以后随时可以找到它们，了解某个功能当初为什么这样做。
```

**执行操作（DO）：** 归档该变更（`--yes` 会自动确认提示，工具调用中无法手动确认）：
```bash
openspec archive "<name>" --yes
```

**展示成果（SHOW）：**
```
已归档到：`<planningHome.changesDir>/archive/<target-name>/`（目标名称会在前面加上今天的日期；如果名称已经以 `YYYY-MM-DD-` 开头，则保持原样，不再重复加日期）

这个变更已成为项目历史的一部分。代码留在代码库中，决策记录也保存了下来。
```

---

## 阶段 11：回顾与后续步骤

```
## 恭喜！

你刚刚走完了一个完整的 OpenSpec 周期：

1. **Explore** - 把问题想清楚
2. **New** - 创建变更容器
3. **Proposal** - 记录为什么做
4. **Specs** - 详细定义做什么
5. **Design** - 决定怎么做
6. **Tasks** - 拆分成步骤
7. **Apply** - 实现工作
8. **Archive** - 保存记录

无论是小修复还是大功能，都可以沿用同样的节奏。

---

## 命令速查

**已安装的命令：**

 | 命令             | 作用                                       |
 |------------------|--------------------------------------------|
 | `$openspec-propose (Codex) or /openspec-propose (other agents)` | 创建变更并生成所有工件 |
 | `$openspec-explore (Codex) or /openspec-explore (other agents)` | 在工作前或工作中把问题想清楚 |
 | `$openspec-apply-change (Codex) or /openspec-apply-change (other agents)`   | 实现变更中的任务 |
 | `$openspec-archive-change (Codex) or /openspec-archive-change (other agents)` | 归档已完成的变更 |
 | `$openspec-new-change (Codex) or /openspec-new-change (other agents)`     | 新建变更，逐个创建工件 |
 | `$openspec-continue-change (Codex) or /openspec-continue-change (other agents)` | 继续推进已有变更 |
 | `$openspec-ff-change (Codex) or /openspec-ff-change (other agents)`      | 快速推进：一次创建所有工件 |
 | `$openspec-verify-change (Codex) or /openspec-verify-change (other agents)`  | 验证实现是否与工件一致 |

---

## 下一步做什么？

找一件你真正想做的事，试试 `$openspec-propose (Codex) or /openspec-propose (other agents)`。你已经掌握节奏了！
```

---

## 优雅退出处理

### 用户希望中途停止

如果用户表示需要停止、希望暂停或表现出意兴阑珊：

```
没问题！你的变更已保存在 `openspec status --change "<name>" --json` 返回的 `changeRoot` 中。

以后想接着做时，运行 `openspec status --change "<name>" --json` 就能看到变更当前进行到哪一步。
- `$openspec-continue-change (Codex) or /openspec-continue-change (other agents) <name>` - 继续创建工件
- `$openspec-apply-change (Codex) or /openspec-apply-change (other agents) <name>` - 直接进入实现（如果已有任务）

已做的工作不会丢失，随时准备好了再回来。
```

得体退出，不施加压力。

### 用户只想查看命令速查

如果用户表示只想查看命令或跳过教程：

```
## OpenSpec 命令速查

**已安装的命令：**

 | 命令                     | 作用                                       |
 |--------------------------|--------------------------------------------|
 | `$openspec-propose (Codex) or /openspec-propose (other agents) <name>`  | 创建变更并生成所有工件 |
 | `$openspec-explore (Codex) or /openspec-explore (other agents)`         | 把问题想清楚（不修改代码） |
 | `$openspec-apply-change (Codex) or /openspec-apply-change (other agents) <name>`    | 实现任务 |
 | `$openspec-archive-change (Codex) or /openspec-archive-change (other agents) <name>`  | 完成后归档 |
 | `$openspec-new-change (Codex) or /openspec-new-change (other agents) <name>`      | 新建变更，逐步推进 |
 | `$openspec-continue-change (Codex) or /openspec-continue-change (other agents) <name>` | 继续推进已有变更 |
 | `$openspec-ff-change (Codex) or /openspec-ff-change (other agents) <name>`       | 快速推进：一次创建所有工件 |
 | `$openspec-verify-change (Codex) or /openspec-verify-change (other agents) <name>`   | 验证实现 |

试试用 `$openspec-propose (Codex) or /openspec-propose (other agents)` 开始你的第一个变更。
```

得体退出。

---

## 安全边界（Guardrails）

- 在关键转折点（探索之后、提案草稿之后、任务之后、归档之后）**遵循 EXPLAIN → DO → SHOW → PAUSE 模式**
- 代码实现期间**保持解说克制**——引导教学而非长篇说教
- **不要跳过任何阶段**，即使变更非常微小——目标是掌握工作流
- 在标记的点**暂停等待确认**，但不要过度打断
- **得体处理退出情况**——绝不强求用户继续
- **使用真实代码库中的任务**——切勿模拟或使用虚构示例
- **温和调整范围**——引导走向较小的任务，但尊重用户的选择

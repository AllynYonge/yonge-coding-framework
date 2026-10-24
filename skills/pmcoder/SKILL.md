---
name: pmcoder
description: |
  pmcoder 开发流程的导航入口。读取 OpenSpec 变更状态与项目规范现状，判断当前处在哪一步、下一步由哪个技能负责，然后调用该技能；本身不产出任何文档。
  当用户说"pmcoder""下一步做什么""继续""继续开发""接着做""现在到哪一步了""进度怎么样""开始一个新需求""我想做个 X 功能，从哪开始""这个项目该怎么推进"时使用。用户只描述了一个想法、没有点名具体技能，或者不确定该用哪个 pmcoder / openspec 技能时，也应使用本技能。
  支持 `pmcoder status` 只报告进度不调用技能；支持 `pmcoder <需求描述>` 从需求入口开始判断；支持 `--change <变更名>` 指定变更。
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

`references/stage-map.md` 中的「业务代码」指仓库里有产品本身的源码，判断依据是存在依赖清单（`package.json`、`pyproject.toml`、`go.mod` 等）以及它所在项目的源码目录。`skills/`、`.agents/`、`.claude/`、`openspec/`、`docs/`、`poc/` 这类工具、规范和实验目录不算业务代码。

`openspec list --json` 返回 `"root": null` 时，项目还没有接入 OpenSpec：告诉用户需要先运行 `openspec init`，等用户决定，MUST NOT 自行初始化。

确定要推进的变更：用户指定了 `--change` 或在对话中提到了变更就用它；只有一个进行中的变更时自动选中；有多个时列出变更名和工作流配置名，让用户选。

选中变更后运行：

```bash
openspec status --change "<name>" --json
```

从中读取 `schemaName`、`changeRoot`、各产物的完成状态与 `isPlanningComplete`。

## 步骤 2：判断下一步

按下面的顺序找到第一个"前提还没满足"的位置，那就是下一步。顺序的依据是依赖关系：后面的步骤要读前面步骤的产物，前提缺失时往后走只会返工。

1. **用户明确意图**：用户这次提出了新需求，或明确要回到某一步（例如"需求要改"），以用户意图为准，跳到对应阶段继续判断。
2. **项目基线**：按 `references/stage-map.md`「项目基线」表逐行检查完成信号。
3. **有进行中的变更**：
   - `isPlanningComplete` 为 `false`：在 `artifacts` 中找第一个未完成、且 `requires` 全部完成的产物，运行 `openspec instructions <产物 id> --change "<name>" --json`，按返回说明里写明的技能作为负责技能。进入该产物之前，先按 `references/stage-map.md`「规划中的关口」表检查有没有需要先补的前提。
   - `isPlanningComplete` 为 `true`：按 `references/stage-map.md`「实现与收尾」表判断。
4. **没有进行中的变更**：按 `references/stage-map.md`「需求」表判断需求是否已经清楚；需求清楚后新建变更（见下方「选择工作流配置」）。

`instructions` 返回错误、或说明里写的技能不在当前可用技能列表中时，停止调用，把错误原文和工作流配置文件路径告诉用户。这说明工作流配置和技能已经对不上，继续猜测技能只会走错。

### 选择工作流配置

新建变更前确定使用哪套工作流配置：

- 改动只涉及 `openspec/specs/features/feature-index.md` 中已有的实现单元，不新增页面或服务，也不影响项目或系统架构 → `my-spec-minor`
- 其余情况 → `my-spec-driven`

用一句话告诉用户选了哪套和原因，用户可以改。然后调用 `openspec-new-change`，在请求里写明工作流配置名（该技能只有在用户点名时才使用非默认工作流配置）。

## 步骤 3：展示判断结果并调用

调用下游技能之前，MUST 按以下格式展示（`status` 模式到此结束）：

```markdown
**当前变更**：<变更名>（<工作流配置名>）｜没有进行中的变更
**已完成**：<已完成的步骤，用 → 连接>
**下一步**：<步骤名> → `<负责技能>`
**判断依据**：<哪个完成信号缺失，或 openspec status 中哪个产物未完成>
**可选旁路**：<stage-map 中位置为「旁路」且当前适用的步骤；没有则省略本行>
```

展示后调用负责技能，并把已经确定的上下文传过去：变更名、`changeRoot`、用户这次的需求描述、选定的工作流配置。下游技能自己的确认点照常生效，本技能不替用户确认。

下游技能完成后，用户再次说"继续"时重新执行步骤 1，以文件的真实状态为准，不沿用上一轮的判断。

## 扩展

新增一个工作流配置之外的阶段，只需要在 `references/stage-map.md` 对应的表里加一行；工作流配置之内的步骤由工作流配置自己声明，本文件无需改动。

---

再次强调：

- 本技能只判断和调用，产物一律由下游技能写入
- 工作流配置内的负责技能以 `openspec instructions` 为准；对不上时停下来报告，不猜测
- 每次"继续"都重新读取状态再判断

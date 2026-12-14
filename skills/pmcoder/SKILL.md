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
| `pmcoder`、"继续"、"下一步" | 在已授权范围内推进，用户要求单步时只执行一步 |
| `pmcoder status`、"现在到哪了" | 只展示判断结果，不调用技能 |
| `pmcoder <需求描述>`、"我想做 X" | 核对现有行为与相关变更，判断是否需要更新规范 |
| `--change <变更名>` | 与以上任一方式组合，指定要推进的变更 |

## 步骤 1：读取状态

```bash
openspec list --json                                   # root 是否存在、进行中的变更、任务完成数
```

下方「阶段对照表」中的「业务代码」指仓库里有产品本身的源码，判断依据是存在依赖清单（`package.json`、`pyproject.toml`、`go.mod` 等）以及它所在项目的源码目录。`skills/`、`.agents/`、`.claude/`、`openspec/`、`docs/`、`poc/` 这类工具、规范和实验目录不算业务代码。

选择 store 后保留 `--store <id>`。即使退出码非零也读取 JSON。查询状态只读，报告问题和修复建议。推进时遇到 `recovery: agent` 按 `fix` 在授权范围内修复并重试。修复失败、权限不足、`recovery: user` 或 store 声明无法解析时报告 `message` 和 `fix` 并停止。确认无根目录时，只有需要使用 OpenSpec 才提示选择初始化或已有 store。不得自动初始化。

若用户要求恢复归档，先用指定名称读取 `openspec instructions archive --change "<name>" --json`。若 `archive.archived` 为 true，交给 `archive.instruction` 指定的技能继续，跳过新建判断。导航只转交指令，由负责技能执行生命周期动作。

优先使用用户指定的变更。「继续」或查询进度时，只有一个活跃变更就选中它。收到具体改动时，按目标、相关单元和任务核对归属。已有变更覆盖时沿用它，归属有歧义时只列相关候选请用户选择。无关变更保持原样。

选中变更后运行：

```bash
openspec status --change "<name>" --json
```

从中读取 `schemaName`、`changeRoot`、各产物的完成状态与 `isPlanningComplete`。

## 步骤 2：判断下一步

按下面的顺序找到第一个"前提还没满足"的位置，那就是下一步。顺序的依据是依赖关系：后面的步骤要读前面步骤的产物，前提缺失时往后走只会返工。

1. **局部修复**：仅当用户未指定变更、未要求走 OpenSpec，且无相关活跃变更时适用。对照规范、代码和测试核实预期。目标明确、影响局限且修复后业务规则、对外契约和长期规范仍准确时，将修复目标、依据和验证方法交回主编码代理。由它在授权范围内修复、回归验证并安排独立审查，报告结果后结束。若发现影响扩大，暂停扩展并重新判断归属和范围。查询状态只说明判断。
2. **已有相关变更**：用户要求修订时回到对应产物，核实影响后再推进。按下方「动态规划」运行 `pmcoder.mjs plan --change "<name>"` 检查依赖与审核版本；即使 CLI 显示文件已齐也要核对审核版本。查询状态时仅读取，不初始化、不推进、不记录验收。规划完成后进入「实现与收尾」。
3. **新需求**：核实下方「项目基线」与「技术前提」完成信号后，直接新建变更并进入 `pmcoder-write-prd` 澄清需求、选定方案与确认交付清单（见「创建变更与初始化」）。

`instructions` 返回错误、或说明里写的技能不在当前可用技能列表中时，停止调用，把错误原文和工作流配置文件路径告诉用户。这说明工作流配置和技能已经对不上，继续猜测技能只会走错。

### 创建变更与初始化

对照用户目标、主规范和相关代码，按 `pmcoder-write-prd`「选定模板」选择 `proposal` 或 `minor-change`，向用户说明依据。模板只决定需求文档的写法。

定位 `pmcoder-spec-driven` 的 `scripts` 目录（通过 `openspec schema which pmcoder-spec-driven --json`），一步完成创建与初始化：

```bash
node "<scripts>/pmcoder.mjs" init --change "<name>" --template "<proposal|minor-change>"
```

若选定了存储库则附加 `--store "<id>"`。状态查询与已有变更均不执行 `init`。

### 动态规划

从 `openspec schema which "<schemaName>" --json` 的 `path` 定位 `scripts`。使用 Node.js 24，首次推进前按需执行 `npm ci --prefix "<scripts>"`。查询运行 `node "<scripts>/pmcoder.mjs" plan --change "<name>"`。推进运行 `node "<scripts>/pmcoder.mjs" advance --change "<name>"`，由脚本读取 OpenSpec 状态、运行自动检查并核对 `.pmcoder/state.json` 审核版本。仅当 `ok` 为 `true` 且 `phase` 为 `apply` 时进入「实现与收尾」。

1. 需求技能按 `proposal` 节点的 `template` 产出 `proposal.md` 并提出交付建议。首次确认或范围变化后，把已确认的 `units` 与 `artifacts` 记入变更目录的 `pmcoder.json`（保留 `template` 与 `sources`）。清单缺失或与文件冲突时交回需求技能核实，禁止自动删除。
2. 只处理 `ready`。仅检查工具变化的 `check` 由 `advance` 自动复检，通过后沿用有效审核。其余节点按 `artifacts` 读取 `openspec instructions <id> --change "<name>" --json`，按 `id` 冒号前的类型检查规划关口。每个节点只交接一次，传入节点、当前指令和相关依据。`create` 生成，`revise` 核实变化，`review` 独立审核。允许并行时派发互不覆盖的单元。
3. 产出后执行 `advance`，处理 `reports` 中的错误和未决项。独立复核交付范围及间接影响，保留用户确认点。用 `node "<scripts>/pmcoder.mjs" accept --change "<name>" --id "<id>" --approval "<审核JSON或->"` 提交实际证据，如 `{"version":"本轮版本","evidence":{"spec":"独立审核记录"}}`。检查通过不能替代缺失的审核。

需求或规范修订后，`impact.mjs` 自动对照 `.pmcoder/state.json` 保存的已确认需求快照，返回受影响单元与 `reopenTasks`。在重新审核任务前，交给 `pmcoder-write-plans` 核对受影响的已完成任务。重开的任务会自动令所属组审查失效，重新执行受影响的验证和终审。任务重新勾选后仍须核对验收版本。

## 步骤 3：汇报与推进

用业务语言简述进度、关键变化和下一步。需要用户决定时说明分歧和建议。技术细节按需展开，错误和未验证项必须说明。`status` 到此结束。

交接时带上当前目标、确认范围、变更位置、编辑边界和相关来源。复用本轮已核实且未变化的输入，只补读缺项及关联依赖。恢复、切换变更或输入变化后重新核实。每次成功后刷新状态，在授权范围内推进。仅请求单步或指定产物时到此为止。遇到未决取舍、范围变化、用户确认点、授权边界、错误或无进展时暂停。不要替用户确认，也不要重复询问已确认且未变化的事项。

## 阶段对照表（工作流配置之外）

每一行是一个前提：「完成信号」不成立时，这一行就是下一步候选。同一张表内按行序检查，取第一条不成立的。

「位置」列中，主路径按依赖推进。旁路由用户选择，仅在与当前目标有关时提示。

### 项目基线

| 前提 | 完成信号 | 负责技能 | 位置 |
|---|---|---|---|
| 已有代码的项目有规范基线 | 仓库中没有业务代码，或 `openspec/specs/features/` 已存在 | `pmcoder-init-codebase` | 主路径 |

### 需求与技术前提

| 前提 | 完成信号 | 负责技能 | 位置 |
|---|---|---|---|
| 开放式想法探索 | 仅在用户主动要求先发散讨论产品方向且暂不建变更时提示 | `pmcoder-grilling` | 旁路 |
| 依赖的技术能力已验证 | 方案没有依赖未经项目验证的第三方能力、模型效果、平台能力或性能指标；或 `openspec/specs/poc/{主题}/poc-report.md` 已覆盖这些前提 | `pmcoder-poc` | 主路径 |

无未验证技术前提时直接创建变更并进入 `pmcoder-write-prd`（见上方「创建变更与初始化」）。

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

规划完成后，调用 `pmcoder-subagent-apply-change` 推进实施：脚本通过 `pmcoder.mjs tasks --change "<name>"` 计算可执行批次与有效组审查（哈希绑定于 `.pmcoder/state.json`）；单任务或强耦合任务组直接在当前会话实施，独立批次派发隔离子代理并行实施。整个变更只有一项任务，且独立审查已覆盖完整实现和验证结果、代码未再变更时，一次审查同时满足组审查和终审；其余情况保留完整终审。

| 前提 | 完成信号 | 负责技能 | 位置 |
|---|---|---|---|
| 任务全部完成 | `openspec instructions apply --change "<name>" --json` 返回 `state: all_done` 且全部任务组审查在 `.pmcoder/state.json` 有效 | `pmcoder-subagent-apply-change` | 主路径 |
| 全量测试与证据已通过 | 有 `testcase.md` 时执行 `pmcoder.mjs test --change "<name>" -- <测试命令>` 采集全量测试证据且 `pmcoder.mjs verify --change "<name>"` 返回 `ok: true`；失败或漏覆盖 `TC-*` 时交由 `pmcoder-test-runner` 定向修复。仅任务验收时逐项执行「验证」并记录实际结果。未决冲突阻止验收 | `pmcoder.mjs test` / `pmcoder-test-runner` | 主路径 |
| 一致性核查与用户验收 | 完成一次代码-规范-需求一致性核查，连同验证依据与预期归档同步清单合并展示并取得用户确认（见下方「版本验收与归档」） | `pmcoder`（核查）+ 用户确认 | 主路径 |
| 变更已归档 | 变更已移入归档目录，且 `.openspec.yaml` 的 `archive_state: done` | `pmcoder-archive-change` | 主路径 |
| 分支收尾 | 归档完成且用户要求处理分支时，按用户授权执行合并、创建 PR 或清理 | `pmcoder-cleanup-development-branch` | 旁路 |

### 版本验收与归档

任务、审查与测试全部通过后，运行 `node "<scripts>/pmcoder.mjs" acceptance --change "<name>"` 查询当前验收状态（只读）。仅在 `accepted: true` 且范围完整时沿用已有结论。缺失或过期时核实变化，检查实际改动均已列入任务文件，解决未决错误或测试冲突。

取得待验收 `version` 后，按业务规则、验收要点、数据模型、接口规约与页面组件执行**唯一一次**代码-规范-需求一致性核查（`tasks` 单元对照 5.1 与任务验证结果；`spec` / `prototype` 单元对照实现规范与主规范），并同时生成预期归档同步摘要。复查 `version` 未变后，将**验证结论、一致性结果与预期归档清单**一次展示给用户：

- 用户回复**「验收并归档」**：先通过 `pmcoder.mjs acceptance --change "<name>" --approval -` 写入验收记录，随即直接调用 `pmcoder-archive-change` 完成移动、合并主规范与清理，归档前沿用本次同版本一致性核查结论，不重复核查。
- 用户回复**「仅验收」**：写入验收记录后结束；后续用户发出归档指令时，核对 `version` 未变即直接归档。

写入验收记录的 JSON 格式：

```json
{"version":"展示时的版本","verification":"实际验证依据与一致性核查结果","confirmation":"用户明确验收的原话或可追溯记录"}
```

逐项核对 `missing`。只有需求明确要求删除且用户确认过的路径，才可按返回顺序列入验收 JSON 的 `deleted`。其余缺失项交回实施。版本不符时重新检查受影响的内容。

## 扩展

新增一个工作流配置之外的阶段，只需要在上方「阶段对照表」对应的表里加一行。工作流配置之内的步骤（工件、apply、archive）由工作流配置自己声明，负责技能以 `openspec instructions` 为准，本技能无需改动。

---

再次强调：

- 本技能只判断和调用，产物一律由下游技能写入
- 工作流配置内的负责技能以 `openspec instructions` 为准；对不上时停下来报告，不猜测
- 每次"继续"都重新读取状态再判断

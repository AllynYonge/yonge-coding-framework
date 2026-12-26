# PMCoder 重构方案问答

这份问答按使用场景整理已确认的设计。Q20 至 Q22 沿用决策记录的编号。设计目标、验证条件和实验依据见[设计决策](../openspec/specs/knowledge/2026-12-26-pmcoder-design-rationale.md)与[验证报告](../openspec/specs/poc/pmcoder-contracts/poc-report.md)。

## 这次重构解决什么问题？

让 Agent 按用户的交付目标选方法，用项目原文判断约束，用实际变更决定验收范围。日常小修可以直接实现和验证。用户只要求设计 API 时，交付接口定义、兼容承诺、样例和验证依据。要求完整规范驱动开发时，按项目选用的规范体系串起需求、设计、实现、用例和证据。

从 mini-trellis 借鉴的思路是让入口短、资料有明确归属、工作可以按任务接续。PMCoder 使用全局 CLI 和项目级指引。每个项目管理自己的规范、经验、任务和验收规则。设计以新项目直接使用为基准。

## 哪些文件决定 Agent 会做什么？

| 想核对的问题 | 负责的文件 | 实际行为 |
|---|---|---|
| 何时查资料、跟踪任务、做验收？ | [主技能](../skills/pmcoder/SKILL.md) | 主技能与项目受管指引共享正文 |
| 用户的请求能触发哪些动作？ | [动作清单](../domains/catalog.json) | 声明动作、领域、触发描述、输入和方法文件 |
| 宿主读到什么？ | [宿主安装逻辑](../lib/hosts.mjs) | 按清单生成独立入口，维护选装范围，检查受管文件 |
| 选中动作后拿到什么？ | [CLI 的 skill 命令](../bin/pmcoder.mjs) | 返回动作元数据和对应 Markdown 正文 |
| 谁判断是否能交付？ | [影响与证据校验](../lib/gate.mjs)、[任务发布](../lib/tasks.mjs) | CLI 核算必检项、证据和版本，Agent 判断业务含义、未覆盖风险及复核结论 |

## 为什么工程技能只有一行执行指令？

以“退款提交后网络断开，再点一次会不会重复退款”为例。

1. 宿主先用 [pmcoder-engineering 的描述](../.agents/skills/pmcoder-engineering/SKILL.md)匹配请求。选中后，Agent 读到执行指令。仓库里运行 `node bin/pmcoder.mjs skill engineering`，已安装的项目里运行 `pmcoder skill engineering`。前者明确使用当前工作树的实现。
2. CLI 从清单找到 [architecture/engineering.md](../domains/architecture/engineering.md)，把正文作为 `method` 返回。`inputs` 列出的“工程实例、验证证据”提示 Agent 应寻找哪些依据。该命令只读取方法，取证、决策和执行由 Agent 完成。
3. 对这次退款，Agent 需要查调用方重试逻辑、退款记录、支付渠道回执和现有测试。构造“服务端已退款，客户端未收到响应”的场景，使用同一业务标识重试，核对渠道扣款次数、退款记录数和资金总量。交付应包含判定、适用条件、证据位置和复现命令。

把方法集中维护，四个宿主可以读取同一份正文，按需加载也便于独立调用。代价是选中技能后多一次 CLI 调用，宿主需要能运行相应命令。自然语言命中率和实际 token 成本需要通过宿主实测评估。

**工程方法目前的覆盖范围**：正文有三段通用指导，涉及定位实例、从正反例提炼约束和验证适用性。[原工程模式索引](../skills/pmcoder-engineering/SKILL.md)还包含安全重试、公共库扩展、CLI 自动化、Agent 工作流四个专项模式。它们保存在源码仓库，当前 [npm 发布清单](../package.json)和 engineering 命令均未接入这些文件。上面的退款步骤是验收示例，专项模式的自动选择和加载仍有缺口。

## 六个领域能做哪些事？

| 领域 | 可单独调用的动作 |
|---|---|
| 产品 | 需求追问、PRD、完整 SDD |
| 架构 | POC、系统架构、工程骨架、已有代码梳理、工程模式 |
| 设计 | 设计系统、交互原型 |
| 契约 | API 与 IPC、数据模型、实现规范 |
| 测试 | 用例设计、自动化测试、浏览器 QA |
| 审查 | 代码审查、独立复核、代码精简 |

使用 `pmcoder skill` 查询实时清单。项目用 `pmcoder init` 建立指引，按需用 `pmcoder install --skills api,testing` 选装原生技能。Codex、Claude Code、Pi 和 OpenCode 共用方法。框架源码仓库为 Codex 与 Claude 注册主入口和全部动作，另保留维护仓库用的 project-context。

## Q20　已有资料怎样接入？空项目会长成什么样？

动态索引指查询时从实际文件提取标题、正文、路径和引用。比如 `docs/refund.md` 引用了 OpenAPI，Agent 查询退款时可以定位文档及其引用，再打开 OpenAPI 核对字段和兼容条件。修改或删除原文后，后续查询反映实际文件状态。

当前项目资料的自动发现范围是 README 类 Markdown 和 docs、handbook、adr 目录下的 Markdown。其他位置的 OpenSpec、接口定义、数据库 Schema 等按已知路径或文档引用读取。自动发现的具体范围见[来源定义](../lib/context.mjs)。

空项目运行 `pmcoder init --host codex` 会建立 AGENTS.md。以下是一个持续跟踪退款功能的项目示例。各目录随实际内容产生，项目已有的契约继续在原处维护。

```text
AGENTS.md
api/refund.openapi.yaml
docs/refund.md
.pmcoder/
  config.yaml                         项目需要自定义检查时建立
  tasks/refund/task.md                目标、状态和验收记录
  tasks/refund/design.md              待实施的设计
  tasks/refund/specs/refund.md        候选规则
  specs/refund.md                     验收发布后生效的规则
  knowledge/refund-retry.md           有实测依据和适用条件的经验
```

## Q21　如何接续任务？设计何时生效？

用户指定继续退款任务后，先用 `pmcoder task show refund` 核对目标和进度，再用 `pmcoder context --task refund` 读取资料、用 `pmcoder check --task refund` 核对可复用证据。接续以用户指定的任务和项目文件为依据。

用 `task stage` 登记规范草稿。验收通过后，`task finish` 核实基线、发布规范并回读确认。另一任务先发布同一份规则时，当前任务保留合并草稿，核对最新原文后用 `--refresh <current>` 更新基线并重验。项目经验需要记录来源、适用版本和失效条件。

## Q22　怎样防止漏检和复用过期证据？

即时工作和跟踪任务按同一风险要求验收。用 `impact` 对照实际变更、契约、消费者和检查映射。持续任务从创建时的提交起算。首次在干净工作区做即时检查，默认覆盖最近一次提交，跨多次提交时指定 `--base <起始提交>`。

`check --run` 执行已授权检查。限定 inputs 的检查可复用无关改动前的结果，关联文件、任务设计或校验依据变动会使对应证据过期。高影响或用户指定的变更需要独立复核。复核者核对实际差异、原始日志与有效契约，回执绑定本次 reviewVersion。重跑后需重新复核。缺少证据、检查失败、存在未决项或基线冲突时，先处理缺口再交付。操作详见[工作流说明](pmcoder-workflow.md)。

## 如何判断精简后专业能力是否达标？

用同一模型、推理等级、初始项目和验收用例，对照原生 Agent、既有框架和重构版本。记录实际加载的方法及资料、首轮通过率、遗漏和回归、人工干预次数、耗时和 token。重点检查单项 API 设计、完整 SDD、高影响支付改动和并发契约发布。用真实任务确认专业判断和交付物质量，结合宿主调用记录评价成本。

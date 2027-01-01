# Truss 重构方案问答

这份问答按使用场景整理当前实现。设计目标、验证条件和实验依据见[设计决策](../truss/knowledge/2026-12-26-truss-design-rationale.md)与[验证报告](../truss/poc/truss-contracts/poc-report.md)。

## 这次重构解决什么问题？

让 Agent 按用户的交付目标选方法，用项目原文判断约束，用实际变更决定验收范围。日常小修可以直接实现和验证。用户只要求设计 API 时，交付接口定义、兼容承诺、样例和验证依据。要求完整规范驱动开发时，按项目选用的规范体系串起需求、设计、实现、用例和证据。

从 mini-trellis 借鉴的思路是让入口短、资料有明确归属、工作可以按变更接续。Truss 使用全局 CLI 和项目级指引。每个项目管理自己的规范、经验、变更和验收规则。设计以新项目直接使用为基准。

## 哪些文件决定 Agent 会做什么？

| 想核对的问题 | 负责的文件 | 实际行为 |
|---|---|---|
| 何时查资料、跟踪变更、做验收？ | [主技能](../skills/truss/SKILL.md) | 主技能与项目受管指引共享正文 |
| 用户的请求能触发哪些动作？ | [专业技能](../skills/) | 从 SKILL.md 的名称、描述和领域生成动作清单 |
| 宿主读到什么？ | [宿主安装逻辑](../lib/hosts.mjs) | 按清单生成独立入口，维护选装范围，检查受管文件和运行环境 |
| 选中动作后拿到什么？ | [技能资源](../lib/skills.mjs) | 直接读取原生方法，按条件打开随包资料 |
| 谁判断是否能交付？ | [影响与证据校验](../lib/gate.mjs)、[变更发布](../lib/changes.mjs) | CLI 核算必检项、证据和版本，Agent 判断业务含义、未覆盖风险及复核结论 |

## 工程技能怎样选择专项知识？

以“退款提交后网络断开，再点一次会不会重复退款”为例。

1. 宿主用[工程技能](../skills/truss-engineering/SKILL.md)的描述匹配请求。Agent 直接读正文中的判断步骤和模式索引。
2. 退款写入可能已经生效，确认响应可能丢失。按适用条件读取[安全重试](../skills/truss-engineering/patterns/execution/safe-retry.md)，定位能确认结果的业务标识和查证入口。
3. 对这次退款，Agent 需要查调用方重试逻辑、退款记录、支付渠道回执和现有测试。构造“服务端已退款，客户端未收到响应”的场景，使用同一业务标识重试，核对渠道扣款次数、退款记录数和资金总量。交付应包含判定、适用条件、证据位置和复现命令。

公共库扩展、CLI 自动化和 Agent 工作流模式也随技能安装，按具体问题选读。验证发现可复用经验时按技能正文的迭代规则复盘一次。

## 专业能力怎样组织？

主技能负责路由和自我维护。专业动作按六个领域归组，每个动作一个目录，一份 SKILL.md 给出判断方法，按需链接 references、templates、patterns 和 assets。通用资料由主技能 `skills/truss/` 维护。技能 Markdown 用本技能内的相对路径引用资料。安装时先查自有文件，缺少时从主技能按同一相对路径复制，并递归解析 Markdown 引用。两处均缺失或路径越界时拒绝安装。

| 领域 | 动作 | 覆盖的判断 |
|---|---|---|
| 产品 | `grilling` | 逐轮追问模糊需求，拷问设计或重构计划 |
| 产品 | `prd` | 产品简报、PRD、增量需求提案，核查价值和验收标准 |
| 架构 | `architecture` | 系统架构、工程骨架、从既有代码梳理架构并补齐现状规范 |
| 架构 | `poc` | 技术可行性、集成、性能和成本假设的实验设计与实跑 |
| 架构 | `engineering` | 查找、组合和改进可复用的工程模式 |
| 架构 | `plan` | 从需求、规范和代码生成开发计划，核对任务依赖、并行条件与验收覆盖 |
| 架构 | `apply` | 从可执行任务接续实施，核实任务原文与实测结果，更新并复查进度 |
| 设计 | `design` | 设计系统提炼，交互原型与 Pencil 画布制作，视觉还原核查 |
| 契约 | `api-data` | API、OpenAPI、Electron IPC 与事件契约，数据模型、Schema、索引与迁移 |
| 契约 | `implspec` | 页面、服务、模块的实现规范，规则引用、状态转换与布局核实 |
| 测试 | `testing` | 测试点、决策表与回归用例设计，自动化测试编写与执行 |
| 测试 | `qa` | 浏览器 QA、交互体验验收、基线对比与缺陷复测 |
| 审查 | `review` | 代码审查、指定差异内的精简改动、独立复核 |

`truss init` 写入宿主指引、项目配置、初始模板并安装或刷新所选技能。交互式终端未传 `--skills` 时每次提供多选，首次默认全选，重跑预选当前范围已装的技能；命令行可通过 `--skills contracts,testing` 选装原生技能，`id:<动作>` 精确选择与领域同名的动作，`--skills none` 跳过技能复制。在原安装范围重跑 `truss init` 刷新入口和资料，用 `truss doctor` 检查；全局操作均加 `--global`。Codex、Claude Code、Pi 和 OpenCode 共用方法。

框架源码仓库用 `node scripts/sync-skills.mjs` 更新各专业技能内通用资料的受管实体副本，同步前校验摘要以保护定制。用 `node scripts/sync-skills.mjs --check` 只读检查。仓库自用的 project-context 独立注册。

## 已有资料怎样接入？空项目会长成什么样？

动态索引指查询时从实际文件提取标题、正文、路径和引用。比如 `docs/refund.md` 引用了 OpenAPI，Agent 查询退款时可以定位文档及其引用，再打开 OpenAPI 核对字段和兼容条件。修改或删除原文后，后续查询反映实际文件状态。

项目资料自动发现 README 类 Markdown 和 docs、handbook、adr 目录下的 Markdown。`poc` 来源读取 `truss/poc/{主题}/poc-report.md`。其他位置的接口定义、数据库 Schema 等按已知路径或文档引用读取。自动发现的具体范围见[来源定义](../lib/context.mjs)。

空项目运行 `truss init --host codex` 会建立 AGENTS.md、项目配置、五份场景预设与通用模板。项目默认使用 Auto，Agent 创建变更前先匹配[场景预设](custom-schema.md)。以下示例使用自定义产物跟踪退款功能，项目已有的契约继续在原处维护。

```text
AGENTS.md
api/refund.openapi.yaml
docs/refund.md
truss/
  config.yaml                         默认 Schema 和验收规则
  schemas/feature.yaml                新功能
  schemas/api-change.yaml             接口契约变化
  schemas/ui-change.yaml              页面交互变化
  schemas/data-migration.yaml         数据迁移
  schemas/bugfix.yaml                 需跟踪的缺陷
  schemas/default.yaml                显式选择时要求 plan.md
  changes/refund/artifacts.yaml       Auto 的本次定义、注册声明与文件依赖
  changes/refund/change.md            目标、验收记录和发布登记
  changes/refund/design.md            待实施的设计
  changes/refund/plan.md              执行清单，truss tool plan check-plan 校验
  changes/refund/rules/refund.md      候选规则
  changes/refund/units/order-view-refund/spec.md   单元规范
  specs/refund.md                     发布后生效的规则
  specs/index.md                      单元索引
  knowledge/refund-retry.md           有实测依据和适用条件的经验
```

## 如何接续变更？设计何时生效？

用 `truss change list` 查看活跃目标。按用户指定、对话明确、唯一匹配的顺序选取变更。`truss change show refund` 汇总阶段、进度和下一步。`truss-apply` 按可执行批次读取原文、实施并复验。需求修订时用 `truss change show refund --path api.md` 定位受影响的文件与任务。

用 `change stage` 登记规则草稿与新单元目标。用户要求完整交付或发布时，`change publish` 核验验收结果，在隔离目录预检合并结果，复核输入后正式归档和写入。另一变更先发布同一份规则时，核对最新原文后用 `--refresh <current>` 更新基线并重验。后续核实见[归档与同步](../skills/truss/references/publication.md)。

## 怎样防止漏检和复用过期证据？

即时工作和跟踪变更按同一风险要求验收。用 `impact` 对照实际变更、契约、消费者和检查映射。持续变更从创建时的提交起算。首次在干净工作区做即时检查，默认覆盖最近一次提交，跨多次提交时指定 `--base <起始提交>`。

`check --run` 执行已授权检查。限定 inputs 的检查可复用无关改动前的结果，关联文件、变更设计或校验依据变动会使对应证据过期。高影响或用户指定的变更需要独立复核，由 `review` 技能的独立复核路径执行。复核者核对实际差异、原始日志与有效契约，回执绑定本次 reviewVersion。重跑后需重新复核。缺少证据、检查失败、存在未决项或基线冲突时，先处理缺口再交付。操作详见[工作流说明](truss-workflow.md)。

## 自我维护怎样发生？

主技能把维护分成两类，按归属定位唯一位置。

- 项目决定生效、依据过期或出现已验证的项目经验时，更新项目原文和知识，回查引用与适用条件。
- 实测、复核或用户纠正揭示可复用的反例时，定位负责该判断的技能，修正获准维护的源文件并复验。源码仓库可写时直接修订，只持有安装副本时给出目标位置和可直接采纳的修订。

判断能由输入确定却放过反例时，修正对应检查器并补能区分正确与错误实现的回归用例。跨项目经验由 `engineering` 的模式迭代规则维护。

## 如何判断精简后专业能力是否达标？

用同一模型、推理等级、初始项目和验收用例，对照原生 Agent、既有框架和重构版本。记录实际加载的方法及资料、首轮通过率、遗漏和回归、人工干预次数、耗时和 token。重点检查单项 API 设计、跨阶段交付、高影响支付改动和并发契约发布。用真实任务确认专业判断和交付物质量，结合宿主调用记录评价成本。

---
name: pmcoder
description: PMCoder 的能力路由与自我维护。请求跨多个专业领域、需要定位项目依据、跟踪或发布变更、维护规范和知识、复盘技能缺口或诊断安装时使用。验证发现可复用反例时，定位并改进负责该判断的技能。
---

按用户目标和授权范围行动。先核实问题、调用方和影响范围，再决定是否跟踪。单项咨询、设计或审查按需选用专业技能，交付用户指定的结果。

- 用户指定已有 Change，或当前对话已明确任务属于某个变更时，沿用该变更，核对目标与进度。
- 用户要求跟踪、需要跨会话接续、多个模块需要协调交付，或要修改公共契约、迁移存量数据、发布长期规范时，创建 Change。确定跟踪后再按 Schema 选择产物。
- 其余范围明确、可在本次独立验证的局部修复，直接修改并验证。普通小修无需创建 Change 或补写计划。
- 排查或实施中发现影响扩大到上述跟踪范围时，在继续扩大改动前接续或创建 Change，记录已做的修改、验证结果和剩余工作。

确定跟踪后，先尊重用户指定和项目配置的命名 Schema。项目使用 Auto 时，创建前用 `pmcoder change schema` 查看 `presets`。按适用场景、交付范围和约束选择能完整满足目标的模板，创建时传 `--schema <名称>` 并按需 `--include`。无匹配或需要个性化产物时使用 Auto。遇到 `define-schema` 时结合 `registry`、项目约束与宿主能力设计本次产物。同名产物由 Agent 按目标选择来源。

用 `pmcoder context [query] --path <path>` 定位有效约束和经验，按需省略路径。核对原文、调用方和适用条件，遇到 needsReview 重新验证依据。结构引用项目原生契约。

进度查询用 `pmcoder change list` 和 `pmcoder change show <name>`。续做已跟踪变更时按 `pmcoder-apply` 接续实施。单项设计、计划、实施和验收停在请求的交付点。用户要求完整交付或发布受跟踪变更时，验收与必要复核通过后执行 `pmcoder change publish <name>`，核实成功结果。中断时按原名重试。

项目决定生效、依据过期或出现已验证的项目经验时，更新项目原文并回查。实测、复核或用户纠正揭示可复用的反例时，定位负责该判断的技能并复验。两者都在本技能正文中给出方法。

## 路由

查询进度、接续、多步交付、产物依赖和技能选装按[变更生命周期](references/lifecycle.md)核对目标与当前宿主能力。用户改变需求或设计时按[修订方法](references/revision.md)追踪影响。

从用户要拿到的结果和当前缺少的判断出发。宿主负责执行顺序和协作。生成或修订 `plan.md`、拆分实施任务、分析并行依赖时选用 `pmcoder-plan`。单一请求直接匹配已安装技能的描述。跨领域时，先解决会改变后续决定的问题，带着已确认的条件、原文位置和剩余疑点选择下一项能力。交付条件已满足就结束。

项目事实优先查用户指定的原文、实际入口和消费者。需要定位依据时按术语或路径检索，按[资料归属](references/artifact-scope.md)核实权威定义。只有用户指定接续时才读取对应变更。技能选择有歧义时，对照候选技能的 `SKILL.md` 描述和输入要求，按需读取正文链接的资料。

例如“设计一个可重试的退款接口”直接用 `pmcoder-api-data`。若发现渠道可能已扣款但响应丢失，再查 `pmcoder-engineering` 的安全重试模式。若渠道是否支持按原申请号查询仍未知，先核对渠道契约，实测才能决定方案时再选验证方法。

## 变更跟踪与发布

按[变更生命周期](references/lifecycle.md)匹配预设后，用 `pmcoder change create <name> --goal <目标> --schema <名称>` 建立变更目录 `.pmcoder/changes/<name>/`。需要 Auto 时按[动态设计产物](references/auto-schema.md)完成定义。核对 `change show` 的批次、模板、补充要求和校验结果。续做时用 `pmcoder context --change <name>` 回读原文。

例如，登录按钮在请求期间仍可重复点击，若只需修正按钮状态并补充组件测试，直接修复并验证。若排查发现多个客户端重试会重复创建订单，需要统一服务端幂等契约，则先跟踪这项变更，核对各调用方和失败恢复路径。

待生效的整份规则用 `pmcoder change stage <name> --rule <文件>` 登记并准备草稿。新增单元用 `pmcoder change stage <name> --unit <id> --to <specs 相对路径>` 登记目标，并在 `.pmcoder/specs/index.md` 登记该单元。修改已有主规范写成增量规范，由索引定位基准。

只需预览影响和必检项时用 `pmcoder impact`。交付前用 `pmcoder check` 核对已有证据，或用 `pmcoder check --run` 执行授权检查，直接从结果核实影响与 unresolved。跟踪变更时追加 `--change <name>`。高影响或用户指定复核时加 `--review` 执行检查，按 `pmcoder-review` 的独立复核路径交未参与本次设计与实施的一方核验 reviewVersion。

获准发布时按[归档与同步](references/publication.md)核对预检、正式发布结果和变更记录。

## 自我维护

- 项目决定生效、依据过期或出现已验证的项目经验时，按[项目维护](references/maintenance.md)查重、更新原文并回查。长期规范发布按[归档与同步](references/publication.md)核对实际生效范围。
- 实测、复核或用户纠正揭示可复用的反例时，主动按[专业技能演进](references/evolution.md)定位缺口、修正获准维护的源文件并复验。同一证据只复盘一次。普通成功到此结束。
- 遇到入口缺失、引用失效或更新冲突时，按[安装诊断](references/maintenance.md)核实宿主、安装范围和资源来源。

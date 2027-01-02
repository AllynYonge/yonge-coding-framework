# Truss 工作方式与脚本参考

## 接入与分发

在项目根目录运行命令，也可用 `--root <目录>` 指向项目。`init --host codex|claude|pi|opencode|all` 一步建立受管指引、项目配置、初始模板并安装技能，默认依据项目目录识别宿主，空项目使用 AGENTS.md。未传 `--skills` 时，交互式终端每次都会显示技能列表，首次默认全选，重跑预选当前范围已装的技能。非交互模式默认安装全部技能（若该宿主已全局安装则跳过本地复制）。`--skills contracts,review` 选择动作或领域，`id:architecture` 精确选择同名动作，`all` 安装全部，`none` 仅初始化项目骨架。`--global` 用于用户级技能安装与诊断。`doctor` 只读报告入口状态和运行环境。定制文件冲突会报告具体位置。

重跑 `init` 按各宿主已有的安装范围刷新，已配置 `schema` 后不恢复用户删除的预设模板。项目内的 `doctor` 与 `init` 默认覆盖所有已有受管指引，可用 `--host` 限定宿主。指引别名按真实目标合并写入，首次初始化可创建别名目标；指引软链接允许指向项目目录外的目标文件（写入真实目标并保留软链接，循环引用仍报 LINK）。

全局诊断检查主入口记录的安装范围。新增动作使用 `init --skills`。全局安装支持链接到 dotfiles 的宿主目录和技能目录。单个技能的链接目标须位于用户主目录或该宿主的实际技能目录内，外部维护的技能软链显示 external。

宿主直接读取技能正文，按需打开相对路径引用的资料。`truss tool <id> <工具名> [参数]` 从安装包运行专项工具，参数原样传给工具，路径相对当前工作目录。例如 `truss tool prd check-proposal docs/proposal.md` 校验内置提案格式。项目已有模板时沿用项目的检查命令。

## 知识定位

`truss context [关键词] --path src/orders/refund.ts --limit 5` 按路径与意图动态读取原文。`--source spec|knowledge|poc|project|change|all` 选择来源。默认查询生效规范、项目知识、可见的 README、docs、handbook、adr 文档和 `truss/poc/{主题}/poc-report.md`。`--change <name>` 读取指定变更资料，覆盖进行中与已归档目录。接口结构、类型、数据模型直接引用工程里的权威定义。

在 `truss/knowledge/` 写有依据的经验。以下 YAML 文件头字段可按需填写。依赖版本按根 package.json 中声明的字符串精确核对，依据文件相对项目根定位。needsReview 为真时先核实变更后的实际条件。

```yaml
---
title: 退款金额舍入
paths: [src/orders/**]
tags: [refund]
dependencies: {sdk: '^1.1.0'}
evidence: [test/payment.js]
---
```

## 声明验收要求

在 `truss/config.yaml` 按项目实际命令配置检查。命令按参数数组运行。Git 变更创建时记录起始提交，验收覆盖变更期间的提交、工作区修改和未跟踪文件。指定 `--base main` 时同时检查目标分支，目标前进后须整合最新内容再验收。即时检查按工作树和分支缓存比较起点，失败后沿用该起点。首次验收已提交的多次变更时，用 `--base <起始提交>` 明确范围。首次检查干净工作区默认检查最近一次提交。

```yaml
rules:
  refunds:
    paths: [src/refund/**]
    contracts: [api/refund.openapi.yaml]
    consumers: [clients/v1/**]
    checks: [legacy, amounts]
    review: true
checks:
  legacy:
    command: [node, --test, test/legacy.test.mjs]
  amounts:
    command: [node, --test, test/rounding.test.mjs]
```

变动路径按任一匹配计算要求。CLI 合并基线与候选规则，检查同名命令变化。未映射的公共契约列入 unresolved。普通项目可通过 package.json 的 test 脚本验收。首次检查只有根提交的干净仓库时，按全部文件计算影响。

检查默认覆盖所有候选输入。声明 `inputs` 后，检查依据指定路径、本检查规则命中的变动文件、项目配置、变更目标与设计、待发布规则及基线核验证据。其他检查单独命中的文件变化时，可复用本检查的有效证据。

`check` 只读，`check --run` 执行已授权命令，退出码 0 表示全部通过。失败时查看 results 中的 status、evidence.log、unresolved 和 errors。没有检查映射的项目应先声明真实验收命令。原始日志保存在 Git 公共目录下的工作树专属缓存，普通目录使用用户缓存。跨机器接续时按变更中的证据核对实际输入并重跑必要检查。

## 复核与发布

使用 `check --change <name> --run --review` 或 `--base <ref>` 追加持久要求。只读查询收到新增约束时返回 `READ_ONLY`。创建变更或追加基线时，CLI 在写入前验证 Git 引用。变更正文、设计资料、单元规范与待发布规则参与验收版本计算。发布登记与证据字段不参与计算。机器回执及变更的 `evidence/` 目录用于记录结果，将验收输入放在该目录外。

`check --run` 返回实跑项 `executed`、复用项 `reused` 和待办 `nextSteps`。同一候选全部复用时保留 `reviewVersion`。实际执行或候选变化后重新复核。仅缺复核时直接向独立复核者取得回执。需要完整实测时用 `--run --force`。提交过期回执会返回 `STALE_REVIEW`。

遇到 `CONFLICT` 时运行 `change stage <name> --rule <file.md>`，对照 dest 的生效原文与 draft 合并设计。将该次返回的 current 传给同一命令的 `--refresh <current>`，再运行 `check --change <name> --run`。原文再次变化时重新核对。

`change create <name> --goal <目标> --review` 要求独立复核。即时变更在检查命令中使用 `--review`。复核者读取目标、实际候选差异、有效契约和原始测试结果，提供以下 JSON 文件，存放在工作区外或变更证据目录。

```json
{"version":"检查输出中的 reviewVersion","reviewer":"复核者身份","verdict":"PASS","findings":"复核范围、结论和证据引用"}
```

`truss check --change <name> --receipt <文件>` 核验版本、字段和已有检查结果。复核人的身份及独立性由宿主和团队验证。重跑检查后重新取得复核。

## 变更目录与发布

`change create <name> --goal <目标> [--schema <名称>] [--include <产物ID列表>]` 建立 `truss/changes/<name>/` 与 CLI 维护的 `change.md`。显式名称优先于 `truss/config.yaml` 的 `schema`。项目默认 Auto 时，Agent 在创建前查看 `change schema` 返回的 `presets`，匹配时指定预设名称。

需要动态设计时，Agent 根据 `registry` 和 `constraints` 选择产物及来源，用 `change schema <name> --file <文件>` 提交定义，修订时附加 `--revision <schemaRevision>`。详见[场景预设与 Auto 教程](custom-schema.md)。

命名模板用 `--include` 选择产物，`change scope <name> --include api --exclude prototype` 调整选项。命名模板和路径映射可用 `change scope <name> --add-dep plan.md:review.md` 增加前置，换用 `--remove-dep` 删除关系。各模式均按 `dependencies.items` 读取可选的技能建议、模板与指令。建议技能缺失时由 Agent 继续完成，显式配置的 `validate.tool` 在验收和发布时独立检查。

| 路径 | 内容 |
|---|---|
| `change.md` | 目标、起始提交、目标分支、复核要求、发布登记、验收证据。YAML 头部用 `artifacts` 保存文件依赖，命名模板另存 `artifactPolicy`。Auto 用 `autoSchema` 保存定义和注册声明，读取时生成依赖 |
| `design.md`、`proposal.md`、`data-model.md`、`ipc.md`、`testcase.md` | 候选设计与需求依据 |
| `plan.md` | `truss-plan` 根据变更目标、设计依据与代码拆分实施任务，用 `truss tool plan check-plan <变更目录>` 校验 |
| `units/<unit-id>/spec.md` | 单元规范，增量或完整 |
| `units/<unit-id>/prototype.html` | 页面单元原型 |
| `rules/<文件>.md` | 待发布规则草稿 |
| `evidence/` | 独立复核回执 |

`change stage <name> --rule <文件>` 登记整份规则发布目标与基线，草稿在 `rules/`。`change stage <name> --unit <id> --to <specs 相对路径>` 登记新单元目标，同时在 `truss/specs/index.md` 登记该单元。修改已有主规范写成增量规范，由索引定位基准。单元合并、索引与归档后同步的核对见 [归档与同步](../skills/truss/references/publication.md)。

已知名称直接用 `change show <name>` 核对目标、当前文件、依赖补齐批次、计划与下一步。名称未知时用 `change list` 查找匹配的活跃变更，有歧义时请用户确认。`truss-apply` 读取任务原文，按 `plan.ready` 实施并验证。修订时用 `change show <name> --path <变更内文件>` 核对受影响文件及任务。交接前用 `doctor --host <宿主> --skills id:apply` 核实选装情况。

只在用户要求完整交付或发布时执行 `change publish <name>`。在锁内核对产物、验收、计划和索引，隔离预演候选结果，复核输入后移到 `truss/changes/archive/<日期>-<name>/`，合并单元与原型、写入规则、回读索引并记录证据。验收在包含候选规则的临时目录执行，项目根 node_modules 共享，依赖 Git 元数据或忽略文件的检查须提供独立环境。出现 `interrupted` 时按原名重跑，已完成的单元返回 skipped。多工作树在集成入口对最终候选重复验收。

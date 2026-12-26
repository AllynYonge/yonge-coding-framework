# PMCoder 工作方式与脚本参考

## 接入与分发

在项目根目录运行命令，也可用 `--root <目录>` 指向项目。`init --host codex|claude|pi|opencode|all` 建立受管指引，默认依据项目目录识别，空项目使用 AGENTS.md。`install` 与 `update` 分发或刷新方法入口。`--skills api,review` 选择动作或领域，`id:architecture` 精确选择同名动作。`--global` 用于用户级技能安装与诊断。`doctor` 只读报告入口状态。定制文件冲突会报告具体位置。

默认更新范围取自每个宿主的已安装入口。项目内的 `doctor` 与 `update` 默认覆盖所有已有受管指引，可用 `--host` 限定宿主。项目内指引别名按真实目标合并写入，首次初始化可创建别名指向的项目内文件。

全局诊断检查主入口记录的安装范围。新增动作使用 `install --skills`。全局安装支持链接到 dotfiles 的宿主目录和技能目录。单个技能的链接目标须位于用户主目录或该宿主的实际技能目录内，外部维护的技能软链显示 external。

## 知识定位

`pmcoder context [关键词] --path src/orders/refund.ts --limit 5` 按路径与意图动态读取原文。`--source spec|knowledge|project|task|all` 选择来源。默认查询生效规范、项目知识、可见的 README 与 docs、handbook、adr 文档。`--task <name>` 读取指定任务资料。接口结构、类型、数据模型直接引用工程里的权威定义。

在 `.pmcoder/knowledge/` 写有依据的经验。以下 YAML 文件头字段可按需填写。依赖版本按根 package.json 中声明的字符串精确核对，依据文件相对项目根定位。needsReview 为真时先核实变更后的实际条件。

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

在 `.pmcoder/config.yaml` 按项目实际命令配置检查。命令按参数数组运行。Git 任务创建时记录起始提交，验收覆盖任务期间的提交、工作区修改和未跟踪文件。指定 `--base main` 时同时检查目标分支，目标前进后须整合最新内容再验收。即时检查按工作树和分支缓存比较起点，失败后沿用该起点。首次验收已提交的多次变更时，用 `--base <起始提交>` 明确范围。首次检查干净工作区默认检查最近一次提交。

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

检查默认覆盖所有候选输入。声明 `inputs` 后，检查依据指定路径、本检查规则命中的变动文件、项目配置、任务目标与设计、待发布规范及基线核验证据。其他检查单独命中的文件变化时，可复用本检查的有效证据。

`check` 只读，`check --run` 执行已授权命令，退出码 0 表示全部通过。失败时查看 results 中的 status、evidence.log、unresolved 和 errors。没有检查映射的项目应先声明真实验收命令。原始日志保存在 Git 公共目录下的工作树专属缓存，普通目录使用用户缓存。跨机器接续时按任务中的证据核对实际输入并重跑必要检查。

## 复核与发布

使用 `check --task <name> --run --review` 或 `--base <ref>` 追加持久要求。只读查询收到新增约束时返回 `READ_ONLY`。创建任务或追加基线时，CLI 在写入前验证 Git 引用。任务正文、设计资料与待发布规范参与验收版本计算。结项字段、机器回执及任务的 `evidence/` 目录用于记录结果。将验收输入放在该目录外。

每次 `check --run` 都会生成新的 `reviewVersion`，绑定本次执行、候选版本和实测结果。提交过期回执会返回 `STALE_REVIEW`。

遇到 `CONFLICT` 时运行 `task stage <name> --spec <file.md>`，对照 dest 的生效原文与 draft 合并设计。将该次返回的 current 传给同一命令的 `--refresh <current>`，再运行 `check --task <name> --run`。原文再次变化时重新核对。

`task create <name> --goal <目标> --review` 要求独立复核。即时变更在检查命令中使用 `--review`。复核者读取目标、实际候选差异、有效契约和原始测试结果，提供以下 JSON 文件，存放在工作区外或任务证据目录。

```json
{"version":"检查输出中的 reviewVersion","reviewer":"复核者身份","verdict":"PASS","findings":"复核范围、结论和证据引用"}
```

`pmcoder check --task <name> --receipt <文件>` 核验版本、字段和已有检查结果。复核人的身份及独立性由宿主和团队验证。重跑检查后重新取得复核。任务设计文件在 `.pmcoder/tasks/<name>/`，通过 `task stage <name> --spec <相对路径.md>` 登记并编辑草稿。验收在包含候选规范的临时目录执行，项目根 node_modules 共享，依赖 Git 元数据或忽略文件的检查须提供可独立运行的测试环境。`task finish <name>` 在锁内重新核对证据和规范基线，逐文件原子发布到 `.pmcoder/specs/` 并更新 Task。中断后核对已写入内容并重试。多工作树在集成入口对最终候选重复验收。

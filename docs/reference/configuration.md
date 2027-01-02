# 配置、Schema 语法与目录规范

本文档定义 `truss/config.yaml`、`truss/schemas/*.yaml`、知识/规范文档元数据以及 `truss/` 工作区的目录与 Git 协作规范。

---

## `truss/config.yaml`

位于目标项目根目录的 `truss/config.yaml`，全部顶层键均为可选，且采用严格校验（不允许未声明的额外顶层键）。

```yaml
# 默认工作流 Schema：auto（新项目默认值）或 truss/schemas/<名称>.yaml 中的名称
schema: auto

# 仅在 schema 为 auto（或创建变更指定 --schema auto）时生效的约束
auto:
  required: [plan]
  rules:
    - when: 涉及对外接口变化
      require: [api, testcase]
    - paths: ['db/migrations/**']
      require: [data-model]

# 验收检查命令定义
checks:
  refund-tests:
    command: [npm, run, test:refund]
    inputs: [src/orders/**, tests/orders/**, package.json, package-lock.json]
  client-tests:
    command: [npm, run, test:client]

# 影响分析与必检项映射规则
rules:
  refund:
    paths: [src/orders/**, tests/orders/**]
    contracts: [api/refund.openapi.yaml]
    consumers: [src/client/**]
    checks: [refund-tests, client-tests]
    review: true
```

### 字段说明

| 字段 | 类型与约束 | 说明 |
|---|---|---|
| `schema` | `^[a-z0-9][a-z0-9-]*$` | 项目默认 Schema。`truss init` 对新项目写入 `auto`，已有项目保留既有配置。 |
| `auto.required` | 注册产物类型数组 | 每次 Auto 变更都必须包含的注册产物类型（如 `[plan]`）。 |
| `auto.rules[]` | 规则数组（两种形态二选一） | 条件化必选产物：<br>- `{ when: 非空文本, require: [类型...] }`：语义条件，需在 Auto 定义的 `decisions` 中逐条填写判断与理由。<br>- `{ paths: [glob...], require: [类型...] }`：路径条件，CLI 按实际改动自动匹配（排除变更目录）。 |
| `checks.<id>.command` | 非空字符串数组 | 执行命令与参数，首项为可执行文件。检查 ID 须匹配 `^[a-zA-Z0-9][a-zA-Z0-9_.-]*$`，且不能为保留名 `independent-review`。 |
| `checks.<id>.inputs` | glob 字符串数组（可选） | 参与该检查缓存版本计算的输入路径；省略时按完整候选工作树计算版本。 |
| `rules.<id>.paths` | 非空 glob 字符串数组 | 触发该规则的核心代码或测试路径模式。 |
| `rules.<id>.contracts` | glob 字符串数组（可选） | 与该规则关联的契约路径模式；改动命中时同样触发该规则。 |
| `rules.<id>.consumers` | glob 字符串数组（可选） | 消费方路径模式；改动命中时同样触发该规则。 |
| `rules.<id>.checks` | 非空检查 ID 数组 | 规则命中时必须执行的检查 ID，每一项都须在 `checks` 中定义。 |
| `rules.<id>.review` | 布尔值（默认 `false`） | 设为 `true` 时，规则命中后强制要求独立复核。 |

**自动补充行为**：
- 项目存在 `package.json` 且定义了 `scripts.test` 时，若改动没有命中任何规则，或存在未被规则覆盖的改动文件，CLI 自动加入内置检查 `npm:test`（`[npm, test]`）。
- 改动命中以下公共契约模式时自动启用 `review: true`，且若未被任何 `rules` 覆盖还会记入 `unresolved`：
  `**/*openapi*`、`**/*.proto`、`**/migrations/**`、`**/schema.prisma`、`**/*.graphql`、`**/*.graphqls`。
- 当 Git 基线版本与当前版本的 `truss/config.yaml` 存在差异时，CLI 同时合并两版配置并强制启用 `review: true`；同名检查命令变化时会附加 `baseline-<id>` 检查。

---

## `truss/schemas/<名称>.yaml`

支持两种模板写法，模板名匹配 `^[a-z0-9][a-z0-9-]*$`，`auto` 为动态模式保留名。

### 1. 命名模板（条件化产物图，推荐）

```yaml
when: 新增业务能力，需要明确需求范围、验收场景和分步实施任务
artifacts:
  proposal:
    output: proposal.md
    required: true
    skill: truss-prd
    validate:
      tool: check-proposal
  api:
    output: api.md
    when: 变更接口契约
    skill: truss-api-data
    requires: [proposal]
  testcase:
    output: testcase.md
    required: true
    skill: truss-testing
    requires: [proposal]
    after: [api]
  plan:
    output: plan.md
    required: true
    skill: truss-plan
    template: references/plan-template.md
    instruction: 每项任务列出完成依据和可复验的结果
    requires: [testcase]
    validate:
      tool: check-plan
```

| 字段 | 必填 | 说明 |
|---|---|---|
| 顶层 `when` | 否 | 描述整份模板适用场景。带顶层 `when` 和 `artifacts` 的模板会自动出现在 `truss change schema` 的 `presets` 中供 Agent 自动匹配；仅手动选用时可省略。 |
| `artifacts.<id>.output` | 是 | 相对变更目录的唯一文件路径（不能含 `\` 或 `:`，支持子目录，如 `units/orders/spec.md`）。 |
| `artifacts.<id>.when` | 否 | 可选产物的适用条件，由 Agent 判断或 CLI `--include` 显式选中。 |
| `artifacts.<id>.required` | 否 | 为 `true` 时始终纳入该产物。 |
| `artifacts.<id>.requires` | 否 | 必需前置产物 ID 数组。选中当前产物会自动拉入其前置的递归闭包。 |
| `artifacts.<id>.after` | 否 | 顺序约束 ID 数组。仅当前置也被选中时，才要求前置先于当前产物完成。 |
| `artifacts.<id>.skill` | 否 | 建议使用的技能名（可为内置技能或项目/第三方自定义技能）。 |
| `artifacts.<id>.template` | 否 | 模板相对路径；优先查找项目根目录，其次查找建议技能随包资源目录。 |
| `artifacts.<id>.instruction` | 否 | 给 Agent 的额外写作或校验说明。 |
| `artifacts.<id>.validate.tool` | 否 | 内置结构校验器名，支持：`check-proposal`、`check-plan`（仅限变更顶层 `plan.md`）、`check-module-format`、`check-service-format`、`check-view-format`。 |

### 2. 固定文件清单（路径映射）

适合每次变更文件集合完全固定的项目，键为输出文件相对路径，值为直接前置文件数组（空模板可写 `{}`）：

```yaml
proposal.md: []
api.md: [proposal.md]
design.md: [proposal.md]
plan.md: [api.md, design.md]
```

### 3. Auto 定义文件（用于 `truss change schema <name> --file <yaml>`）

```yaml
decisions:
  涉及对外接口变化:
    applies: true
    reason: 订单列表新增游标分页参数
artifacts:
  contract:
    type: api
    # 同名类型有多个候选时填写 source（取自 truss change schema 的 registry）
    # source: .agents/skills/team-rpc/SKILL.md
    reason: 明确游标参数与过期错误语义
    consumer: 客户端与调用方
  orders:
    type: service-spec
    unit: order-search
    requires: [contract]
    reason: 固定分页上限与异常降级规则
    consumer: 订单服务维护者
  benchmark:
    output: benchmark.md
    reason: 记录改造前后的 P95 耗时
    consumer: 性能评审者
  steps:
    type: plan
    requires: [orders, benchmark]
    reason: 协调改造顺序与回归验证
    consumer: 实施者
```

要点：
- `artifacts` 至少包含一项；每项必须提供 `reason` 与 `consumer`。
- 使用 `type` 引用注册产物时，自动继承其默认 `output`、`skill`、`template`、`instruction` 和 `validate`；若输出路径含 `{unit-id}`，通过 `unit` 展开。
- 依赖写法二选一：使用产物 ID 的 `requires` / `after`，或修订时沿用已编译的文件路径 `deps`（二者不可同时出现在同一产物上）。

---

## 变更、规范与知识的 Markdown 元数据

### `truss/changes/<name>/change.md`

由 CLI 维护 YAML frontmatter，Markdown 正文可自由补充背景说明：

| 字段 | 维护方式 | 是否参与验收版本计算 |
|---|---|---|
| `goal`、`start`、`base`、`review`、`schema`、`artifacts`、`decisions`、正文 | `create` / `scope` / `schema` / `check --run` / 人工编辑正文 | **是**（变更会令旧验收证据过期） |
| `rules`、`units`、`publishing`、`evidence`、`bugfixPaths`、YAML 注释、键顺序 | `stage` / `check` / `publish` | **否** |

### `truss/knowledge/*.md` 与 `truss/specs/**/*.md`

支持在 YAML frontmatter 中声明适用范围与防漂移依据（`truss context` 与 `check --change` 自动校验与追踪）：

```yaml
---
title: 退款金额舍入规则
status: effective            # effective / active / 缺省均视为生效；deprecated 视为停用
paths: [src/orders/**]       # 关联代码路径 glob
tags: [refund, money]        # 检索标签
evidence: [test/payment.js]  # 相对项目根的实测依据文件路径；文件缺失时标 needsReview
dependencies:                # 与项目根 package.json 声明版本比对；不一致时标 needsReview
  decimal.js: '^10.4.0'
---
```

### `truss/specs/index.md`（实现单元索引）

由 Agent 维护、CLI 在发布与 `check-specs` 时解析校验。Markdown 表格需包含以下列：

| 列名 | 必填 | 规则 |
|---|---|---|
| `单元 ID`（兼容旧列名 `实现单元 ID`） | 是 | 唯一单元 ID，匹配 `^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$` |
| `主规范` | 是 | 单个指向 `truss/specs/` 内 `.md` 的相对链接；一级标题须包含单元 ID 且不以「（增量）」结尾 |
| `类型` | 否 | `view`、`service` 或 `module`；省略时按单元 ID 中的 `-view-` / `-service-` / `-module-` 推断 |
| `状态` | 否 | `active`（默认）、`deprecated` 或 `replaced-by:<目标ID>` |
| `原型` | 否 | 页面单元关联的 `.html` 相对链接 |

---

## `truss/` 工作区目录与 Git 协作规范

| 路径 | 用途 | 维护者 | 建议提交 Git |
|---|---|---|---|
| `AGENTS.md` / `CLAUDE.md` | 宿主受管指引块与项目自有约定 | `truss init` 写入受管块，团队维护外部正文 | **是**（使用 `--link` 指向本机源码仓时除外） |
| `truss/config.yaml` | 默认 Schema、检查命令与验收规则 | 团队 / Agent | **是** |
| `truss/schemas/*.yaml` | 内置 5 套预设、`default` 与团队自定义 Schema | `truss init` 补齐，团队维护 | **是** |
| `truss/specs/` | 已生效的长期规则、`index.md` 与实现单元主规范/主原型 | Agent 编写，`publish` 写入 | **是** |
| `truss/knowledge/` | 跨任务复用的项目决策、约束与实测经验 | Agent / 团队 | **是** |
| `truss/poc/<主题>/` | 技术可行性验证卡、实验代码与 `poc-report.md` | Agent 与 POC 运行器 | **按需**（推荐提交结论与报告，大体积临时数据忽略） |
| `truss/changes/<name>/` | 进行中的变更产物、计划与草稿 | CLI + Agent | **按需**（多人或跨机器接续时提交；本地临时草稿可暂不提交） |
| `truss/changes/archive/<日期>-<name>/` | 已发布归档的历史变更、产物与证据摘要 | `truss change publish` | **是** |
| `.agents/skills/truss*` 等项目内受管技能目录 | `truss init` 安装的框架技能副本或软链 | `truss init` | **否**（`truss init` 在 Git 项目中自动写入 `.gitignore`） |
| `.git/truss/`（或 `$XDG_CACHE_HOME/truss/`） | 检查原始日志、证据回执、即时基线记录与文件锁 | CLI 自动管理 | **否**（位于 Git 内部目录或系统缓存，天然不入库） |

> 隐私保护：`truss context` 与知识漂移扫描自动跳过路径片段包含 `private`、`secret`、`secrets`、`credentials`、`node_modules`、`vendor` 的文件；`project` 来源在 Git 仓库中仅扫描被 Git 追踪或未忽略的文件。

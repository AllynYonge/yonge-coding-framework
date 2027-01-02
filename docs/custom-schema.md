# 自定义工作流 Schema：产物依赖教程

`truss init` 为新项目写入 `schema: auto`，已有项目沿用显式配置。主技能先判断是否需要跟踪，能独立验证的局部修复直接处理。确定创建 Change 后，Agent 根据目标选择场景预设，预设覆盖不了交付要求时再动态设计产物。

## 使用框架自带的场景预设

框架随包提供以下五份预设。`truss init` 将它们和通用模板 `default.yaml` 写入 `truss/schemas/`。CLI 优先读取项目同名文件，项目缺少某份场景预设时直接读取安装包中的版本。重复初始化只补齐缺少的模板，已有项目可在升级后查看包内预设，按需合并到项目副本。

| 名称 | 适用场景 | 必需产物，按依赖顺序 | 可选产物 |
|---|---|---|---|
| [feature](../lib/presets/feature.yaml) | 新增业务能力 | 提案 → 测试用例 → 计划 | 接口、数据模型、原型 |
| [api-change](../lib/presets/api-change.yaml) | API、IPC 或事件契约变动 | 接口 → 测试用例 | 计划 |
| [ui-change](../lib/presets/ui-change.yaml) | 页面交互与布局调整 | 原型 → 测试用例 | 计划 |
| [data-migration](../lib/presets/data-migration.yaml) | 结构或存量数据迁移 | 数据模型 → 测试用例 → 计划 | — |
| [bugfix](../lib/presets/bugfix.yaml) | 需要跟踪的缺陷 | 测试用例 | 计划 |

1. 用户明确指定模板时，Agent 使用该名称。明确指定 `auto` 时，Agent 直接为本次变更设计产物。
2. 用户未指定时，Agent 读取 `truss/config.yaml`。若项目指定了命名模板，就沿用该模板。
3. 项目默认 Auto 时，Agent 在创建前运行 `truss change schema`，根据 `presets` 中各模板的顶层 `when`、必需项和可选项判断适用性。匹配时用 `--schema` 传入名称，用 `--include` 选择可选项。需要个性化依赖、另选产物来源或执行 `auto.required`、`auto.rules` 时，Agent 参考相近预设生成当前变更的定义。

直接运行 CLI 时，由调用方选择 `--schema`，省略时使用项目配置。下面的命令演示如何选用新功能预设并增加接口契约。

```sh
truss change schema
truss change create order-export --goal '新增订单导出及下载接口' --schema feature --include api
truss change show order-export
```

此例依次准备 `proposal.md`、`api.md`、`testcase.md` 和 `plan.md`。团队可以修改项目中的同名 YAML，也可复制为新的 `<名称>.yaml`，填写顶层 `when` 和 `artifacts` 后即参与场景匹配。只需手动选用的命名模板可以省略顶层 `when`。已创建的变更按自身快照接续。

## 让 Agent 生成本次 Schema

Auto 创建变更和 `truss change schema` 查询都会读取内置与项目级技能的 `metadata.artifacts`，返回 `presets`、`registry` 与项目约束 `constraints`。Agent 根据宿主提供的技能列表核对实际可用性，遇到同名候选时自行选择 `source`。已有变更沿用已确认的声明快照。详见[技能注册方法](extending.md)。

> 用 Auto 跟踪 search-perf，定位订单搜索的长尾延迟，复用现有 API 契约。记录需要哪些产物、谁会使用、先做什么，完成后验收。

Agent 读取目标、项目规范、仓库中的调用方和测试，结合 `truss change schema` 返回的 `registry` 与宿主已安装技能，选择能解决实际问题的产物。若现有契约足够，可只交付基准记录和分析。需要拆分实施时再选择 `plan`。已有 `plan.md` 在发布时需要通过格式校验并完成全部任务。

## 用终端定义和修订 Auto

在新初始化的项目中执行下面的命令。创建结果的 `nextAction` 为 `define-schema`。宿主使用主技能时会继续设计并提交定义，单独运行 CLI 时可以自己提供 YAML。

```sh
truss change create search-perf --goal '定位订单搜索长尾延迟' --schema auto
truss change schema
```

将下面的定义保存到项目根目录的 `search-perf.yaml`。日常使用也可放在工作区外并传入绝对路径。

```yaml
artifacts:
  baseline:
    output: benchmark.md
    reason: 固定数据规模并记录优化前的 P95
    consumer: 性能评审者
  analysis:
    output: performance-analysis.md
    requires: [baseline]
    reason: 解释慢查询原因并比较优化结果
    consumer: 搜索服务维护者
```

```sh
truss change schema search-perf --file search-perf.yaml
truss change show search-perf
```

`dependencies.batches` 依次列出 `benchmark.md` 和 `performance-analysis.md`。在 `truss/changes/search-perf/` 写入实测结果后再次运行 `change show`。CLI 已将 `requires: [baseline]` 编译为前置路径。以下是 `change.md` 的产物部分。项目中的草稿文件也可能计入验收范围。

```yaml
schema: auto
artifacts:
  baseline: {output: benchmark.md, deps: [], required: true, reason: 固定数据规模并记录优化前的 P95, consumer: 性能评审者}
  analysis: {output: performance-analysis.md, deps: [benchmark.md], required: true, reason: 解释慢查询原因并比较优化结果, consumer: 搜索服务维护者}
```

假设还需要为两个独立服务明确查询约束。在 `artifacts` 中追加下列条目。`type` 取注册表中的键，`unit` 展开路径里的 `{unit-id}`。例如 `orders` 生成 `units/order-search/spec.md`。单元规范的发布登记见[使用手册](usage.md#登记发布目标)。

```yaml
  orders: {type: service-spec, unit: order-search, requires: [analysis], reason: 固定分页上限, consumer: 订单服务}
  index: {type: service-spec, unit: index-reader, requires: [analysis], reason: 限制扫描范围, consumer: 索引服务}
  steps: {type: plan, requires: [orders, index], reason: 协调改造顺序, consumer: 实施者}
```

修订时只复制 `change show` 的 `artifacts` 和已有的 `decisions`。可以直接沿用已展开的 `output`、`unit`、`source` 和文件路径 `deps`。要按 ID 重写某项依赖，先去掉该项的 `deps`，再用 `requires` 或 `after`。将完整定义保存到文件，复制同一次查询的 `schemaRevision` 替换下面的占位符。

```sh
truss change schema search-perf --file search-perf.yaml --revision <schemaRevision>
truss change show search-perf --path benchmark.md
```

`schemaRevision` 只核对 `artifacts` 和 `decisions`。登记发布目标、更新验收证据和编辑注释都能沿用该版本。遇到 `CONFLICT` 时重读并合并。沿 `impact.files`、`impact.tasks` 核实已有结果，重新验收。相同实例可以沿用选定来源的绑定，新实例按当前注册表解析。移出定义的文件保留在目录中，需核实引用与发布登记。

每份定义至少列一项产物，每项填写 `reason` 和 `consumer`。实例 ID 用小写字母、数字和连字符，以字母或数字开头。自定义产物填写 `output`，可独立指定 `skill`、`template`、`instruction`、`validate`。注册类型继承相应声明，带校验器的类型使用声明的路径及校验器。`requires` 和 `after` 引用本次定义中的实例 ID。路径须在变更目录内且互不冲突。`skill` 可以是第三方技能，缺少时由宿主自主完成。

## 约束 Auto 的产物

在 `truss/config.yaml` 顶层按需配置。`required` 和 `require` 使用注册类型。`paths` 按项目根目录相对路径匹配实际改动，包含创建起点和指定基线以来的变化，排除变更目录。无 Git 时扫描当前项目文件。

```yaml
schema: auto
auto:
  required: [plan]
  rules:
    - when: 涉及对外接口变化
      require: [api, testcase]
    - paths: ['db/migrations/**']
      require: [data-model]
```

每个 `when` 都需要在定义顶层按条件原文填写判断及依据。下例适用于对外接口变化且未命中迁移路径的情况。

```yaml
decisions:
  涉及对外接口变化: {applies: true, reason: 订单列表新增游标参数}
artifacts:
  contract: {type: api, reason: 明确游标语义, consumer: 客户端}
  cases: {type: testcase, requires: [contract], reason: 覆盖过期游标, consumer: 测试人员}
  steps: {type: plan, requires: [cases], reason: 协调联调, consumer: 实施者}
```

条件不适用时填写 `applies: false` 和依据。需求变化时 Agent 重判语义条件。CLI 在提交定义、查询、验收和发布时核对进行中的变更。后续新增迁移时，`define-schema` 会提示补充 `type: data-model`。`SCHEMA_REQUIRED` 表示需提交定义，`SCHEMA_DECISION` 表示需核对条件原文与判断，`ARTIFACT_REQUIRED` 表示缺少必需项。

## 命名 Schema

将可复用模板放在 `truss/schemas/<名称>.yaml`。名称规则同产物 ID，`auto` 为动态模式保留。`truss init` 提供 [default.yaml](../lib/default-schema.yaml)，用 `--schema default` 选择。该模板要求 `plan.md`，并提供提案、接口、数据模型、原型和测试用例。命令、影响范围与复核要求见 [config.yaml](usage.md#配置验收规则)。

创建时 CLI 在 `change.md` 的 YAML 头部记录模板名称 `schema` 和本次选中的 `artifacts`。比如用 `default` 选择接口时，计划会等待接口。

```yaml
schema: default
artifacts:
  api: {output: api.md, deps: [], skill: truss-api-data}
  plan: {output: plan.md, deps: [api.md], required: true, skill: truss-plan}
```

`change show` 和 `change scope` 从当前项目的 `truss/schemas/<名称>.yaml` 读取候选规则，项目没有同名模板时查内置预设。两处都缺失会返回 `SCHEMA` 和待恢复路径。已选输出与校验器按快照保留。模板新增必需项时，按 `scope` 提示补齐，再重新验收。

## 同一个模板按需求选取产物

将以下内容保存为 `truss/schemas/product.yaml`。顶层 `when` 描述整份模板的适用场景，保存后运行 `truss change schema` 即可查看 `presets.product`。`artifacts` 下的键是产物 ID，使用小写字母、数字与连字符，以字母或数字开头。

```yaml
when: 需要按业务范围选择接口或原型，并用计划协调实施
artifacts:
  proposal:
    output: proposal.md
    when: 需要明确业务范围和验收标准
    skill: truss-prd
  api:
    output: api.md
    when: 接口契约变化
    skill: truss-api-data
    requires: [proposal]
  prototype:
    output: prototype.html
    when: 页面交互变化
    skill: truss-design
    after: [proposal]
  plan:
    output: plan.md
    required: true
    skill: truss-plan
    after: [proposal, api, prototype]
```

| 字段 | 含义 |
|---|---|
| `output` | 必填。变更目录内唯一的具体文件路径，支持嵌套目录。 |
| 产物级 `when` | Agent 对照目标、代码和已确认决策判断是否纳入这一项。直接调用 CLI 时用 `--include` 传入选择结果。 |
| `required` | 为 `true` 时始终纳入。省略时按选择与依赖决定。 |
| `requires` | 必需前置 ID。选中 api 会自动加入 proposal，依赖逐层补齐。 |
| `after` | 同时入选时的顺序约束。单选 prototype 时可以直接开始，选了 proposal 时先准备提案。 |
| `skill` | 可选的技能名称。宿主优先使用已安装的建议技能，支持项目自定义和第三方技能。 |
| `template` | 可选的模板相对路径。优先查项目根目录，其次查建议技能随包提供的资料。 |
| `instruction` | 可选的项目补充要求，供 Agent 写作和复核时使用。 |
| `validate.tool` | 可选的专项校验器名。CLI 校验已选中的产物，失败时返回文件与修复位置。 |

可以直接向 Agent 说“使用 product 创建退款变更，按实际需求选择产物并说明依据”。在终端可显式指定范围。

```sh
truss change create login-ui --goal '调整登录页交互' --schema product --include prototype
truss change create returns --goal '新增退款接口' --schema product --include api
truss change show returns
```

`login-ui` 需要原型和计划。`returns` 自动得到提案、接口和计划。直接创建时省略 `--include`，只选必需项及其前置。用 `change show` 的 `candidates` 查看当前候选条件，与本次 `artifacts` 对照。

### 分别指定技能、模板、要求和校验器

单个产物最少只需 `output`。`required: true` 约束交付文件。省略技能时由 Agent 选择方法，建议技能未安装时由宿主提示并继续完成。下面的例子可保存为 `truss/schemas/team.yaml`。

```yaml
artifacts:
  notes:
    output: notes.md
    required: true
    instruction: 写明复现步骤和预期结果。
  data:
    output: data-model.md
    skill: company-database-design
    template: truss/templates/data-model.md
  plan:
    output: plan.md
    required: true
    skill: truss-plan
    template: references/plan-template.md
    after: [notes, data]
    validate:
      tool: check-plan
```

先在项目根目录创建 `truss/templates/data-model.md`，写入团队模板。然后执行以下命令。

```sh
truss change create retry-order --goal '核实订单重试' --schema team --include data
truss change show retry-order
```

查看 `dependencies.items`。`notes.md` 可直接编写，`data-model.md` 即使缺少建议技能也可按项目模板交付。`plan.md` 在两份输入齐备后编写，模板来自计划技能。`templatePath` 指向 CLI 定位到的文件，值为 `null` 时由宿主再查第三方技能目录。显式模板仍缺失时，先补齐模板或修正来源。变更保存模板路径，读取时使用该路径当前的内容。

`change show` 在文件存在且非空时返回 `validation.ok` 和 `validation.errors`。`check --change` 和 `change publish` 会重新执行显式校验。只校验本次入选项。普通验收检查、计划完成度与独立复核按各自规则执行。模板和指令由 Agent 落实，校验器只验证其支持的结构和约束。

| `validate.tool` | 适用文件 |
|---|---|
| `check-proposal` | 提案或产品简报 Markdown |
| `check-plan` | 变更目录顶层的 `plan.md` |
| `check-module-format` | 模块实现规范 |
| `check-service-format` | 服务实现规范 |
| `check-view-format` | 页面实现规范 |

例如，给提案加 `validate: {tool: check-proposal}` 即可启用结构检查。执行工具来自 Truss 安装包，可以独立于 `skill` 选择。项目自定义命令写入 [验收配置](usage.md#配置验收规则)。

### 开发中途改变范围

```sh
truss change scope returns --include prototype
truss change show returns --path proposal.md
truss change scope returns --exclude prototype
```

`--include` 和 `--exclude` 支持逗号分隔的 ID，可以在一次调整中同时使用。加入原型后，接口与原型在提案就绪后可以并行。移出原型后文件仍保留，需核实相关任务引用与发布登记。

自定义依赖用 `文件:前置文件` 表示，路径相对变更目录。例如让计划等待评审，再移除这条依赖。

```sh
truss change scope returns --add-dep plan.md:review.md
truss change scope returns --remove-dep plan.md:review.md
```

依赖选项可重复，也可和 ID 选项组合。移除关系会保留实际文件。循环、越界路径或删除仍受模板约束的前置会使整次调整失败。调整后用 `change show` 复查批次与受影响任务，再重新验收。

## 固定文件清单

每项变更都需要完全相同的一组文件时，项目模板可以直接写成路径到前置文件数组的映射。创建时 `plan.md: [api.md]` 编译为 `artifacts` 中的 `plan.md: {output: plan.md, deps: [api.md]}`。单个变更用 `--add-dep` 和 `--remove-dep` 调整。按 ID 选取产物需要有条件规则的命名模板。

## 用退款需求走一遍

准备 Node.js 24 或更高版本和[已安装的 Truss](usage.md#环境与安装)。在独立空目录执行下面的命令。若在源码仓库验证，使用 `node bin/truss.mjs` 调用工作树，并给每条命令加 `--root <练习目录>`。

### 1. 定义必需文件

```sh
truss init
```

新建 `truss/schemas/refund-flow.yaml`，填写以下内容。

```yaml
proposal.md: []
api.md: [proposal.md]
design.md: [proposal.md]
plan.md: [api.md, design.md]
```

每一行左边是目标文件，右边是它的直接前置文件数组。`[]` 表示可以直接开始。仅在数组里出现的文件也会纳入检查。多个前置必须全部就绪，文件列出的先后顺序不决定依赖关系。

### 2. 选择 Schema 并读懂补齐顺序

只为这次变更选择 `refund-flow`。下文的提案、接口、设计和计划都写在 `truss/changes/refund/`。

```sh
truss change create refund --goal '订单支持多次部分退款' --schema refund-flow
truss change show refund
```

此时应看到以下关键字段，其他字段已省略。

```json
{
  "state": "blocked",
  "nextAction": "complete-artifacts",
  "dependencies": {
    "batches": [["proposal.md"], ["api.md", "design.md"], ["plan.md"]]
  }
}
```

从 `batches[0]` 开始处理。同一批文件可以分别准备。写入一批后重跑 `change show refund`，根据最新结果继续。`dependencies.items` 解释每个文件的状态。

| 文件状态 | 含义 | 接下来做什么 |
|---|---|---|
| `missing` | 前置已就绪，当前文件缺失、为空或指向目录 | 创建并填写文件 |
| `blocked` | 有前置尚未就绪 | 根据 `blockedBy` 查直接前置，沿 `batches` 查最早缺口 |
| `ready` | 文件有内容且全部前置就绪 | 核对原文，确认内容满足本次需求 |

`missing` 布尔字段单独描述文件本身。提前写好 `plan.md` 时，可能同时看到 `missing: false` 和 `state: blocked`。补齐前置后，应重新核对计划是否符合最新设计。

### 3. 填写产物并验证任务

在 `proposal.md` 中写入以下内容。

```markdown
# 部分退款

一笔订单可申请多次退款，累计退款金额不得超过实付金额。
```

重新查询，第一批应包含 `api.md` 和 `design.md`。创建这两个文件，确保一级标题与下方任务引用一致。

**api.md**

```markdown
# 退款接口

按申请号去重。超额申请返回可退余额。
```

**design.md**

```markdown
# 退款页面

展示可退余额，超额时保留输入并提示。
```

在 `plan.md` 写入两个任务。

```markdown
# 部分退款实施计划

- [ ] 1. 实现退款申请接口
  引用：api.md :: "退款接口"
  验证：重复提交同一申请只扣一次余额。
- [ ] 2. 接入页面并验证超额提示
  依赖：1
  引用：design.md :: "退款页面"
  验证：超额时保留输入，展示最新余额。
```

```sh
truss change show refund
truss tool plan check-plan truss/changes/refund
```

预期 `dependencies.batches` 为空，变更进入 `implementing`，`plan.ready` 为 `["1"]`。`change.md` 中的 `artifacts` 管文件的准备顺序，`plan.md` 里的 `依赖` 管编码任务的执行顺序。这里的接口和页面设计可以并行准备，页面接入任务要等接口实现完成。

### 4. 追踪需求修订

假设退款接口的超额错误响应要增加币种，先查询影响。

```sh
truss change show refund --path api.md
```

`--path` 使用相对当前变更目录的路径。上例的结果包括以下两组信息。

- `impact.files` 包含 `api.md`、`plan.md`。计划明确依赖接口文档。
- `impact.tasks` 包含 `1`、`2`。任务 1 引用接口，任务 2 等待任务 1。

这里的 `design.md` 与 `api.md` 共用前置提案，声明中两者相互独立。因此还要人工核实页面是否需要展示币种。如果页面设计今后也依赖接口定义，把对应一行改成 `design.md: [proposal.md, api.md]`，重新查询即可看到新的影响范围。

查询只读。根据结果改动原文，重新打开需复验的已完成任务，运行计划校验。实施结束后按[验收与发布](usage.md#验收与发布)取得证据并发布。缺少必需文件时，`change publish refund` 会返回 `ARTIFACT`。声明文件依赖和[登记发布目标](usage.md#登记发布目标)各自完成，长期规则和新增单元通过 `change stage` 登记。

## 按项目调整

只涉及接口的变更可以使用下面的声明。提案作为前置被自动纳入，直接前置只有一项时仍用数组。

```yaml
api.md: [proposal.md]
plan.md: [api.md]
```

需要把页面原型和实现规范纳入交付时，可指定具体的嵌套文件路径。

```yaml
units/refund-view/prototype.html: [proposal.md]
units/refund-view/spec.md: [api.md, units/refund-view/prototype.html]
plan.md: [units/refund-view/spec.md]
```

### 更换项目默认值

在 `truss/config.yaml` 将顶层字段设为 `schema: feature`，保留已有的 `checks` 与 `rules`。以下两条命令分别选中 `feature` 和 `default`。

```sh
truss change create checkout --goal '订单结算'
truss change create fix-title --goal '修正标题' --schema default
truss change list
```

声明里的路径都参与发布检查，可选资料可留在变更目录中供 Agent 参考。需要 CLI 提取任务进度时，使用变更目录顶层的 `plan.md`。仅需按实际文件工作的项目可将专用 Schema 内容写成 `{}`。

也可以直接告诉 Agent：

> 用 change scope 调整 refund 的文件依赖。先准备提案，接口和页面设计可以并行，计划依赖这两份设计。用 change show 核实补齐顺序，列出下一批需要编写的文件，停在规划阶段。

## 配置排错

| 现象 | 核对方法 |
|---|---|
| `SCHEMA` | 核对名称、项目默认值和 `truss/schemas/<名称>.yaml`。修正后用同一变更名重试创建。 |
| `ARTIFACT_ID` | 命名模板核对 `candidates` 的产物 ID，Auto 核对 `registry` 中的类型名。 |
| `ARTIFACT_SOURCE` | 查看 `truss change schema` 返回的候选，选择适用声明并将其 `source` 填入该产物。 |
| `ARTIFACT_REQUIRED` | 恢复必需文件及依赖。调整范围时先核对依赖该文件的其他产物。 |
| `ARTIFACT_CYCLE` | 按错误列出的路径检查循环。例如 `api.md` 依赖 `plan.md` 且计划又依赖接口时，先确定两者共同依赖的业务规则，再修正声明。 |
| `PATH` 或 `LINK` | 使用变更内的真实文件和正斜杠。检查绝对路径、空路径段、`.`、`..` 和软链接。文件名按具体路径匹配，通配符不会展开。 |
| `YAML` 或 `INVALID` | 按 `change.md:行:列` 和解析器提示核对缩进、括号和重复键。字段类型错误时检查模板声明及变更中每项的 `output` 和 `deps`。 |
| 文件已有内容，变更仍为 `blocked` | 先看 `dependencies.batches`，再看 `plan.errors`。计划编号、引用锚点和任务依赖由计划校验器单独检查。 |
| `ready` 后改了上游内容 | 产物状态只检查文件类型、大小与依赖。用 `--path` 查受影响的文件和任务，再用 `truss check --change refund` 核实证据是否过期。 |

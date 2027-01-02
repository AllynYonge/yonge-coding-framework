# 工作流 Schema 与场景预设

Truss 用 **Schema** 声明一次变更需要交付哪些产物、按什么依赖顺序补齐、推荐由哪个技能编写以及由哪个校验器检查。

`truss init` 为新项目写入 `schema: auto`，已有项目保留既有配置。只有在需要跟踪变更（创建 Change）时，Schema 才介入；日常小修不受项目默认 Schema 束缚。完整的 YAML 字段约束见 [配置与 Schema 参考](../reference/configuration.md#trussschemas名称yaml)。

---

## 一、五套内置场景预设（开箱即用）

`truss init` 会在 `truss/schemas/` 补齐以下 5 套场景预设与通用模板 `default.yaml`。CLI 优先读取项目内的同名文件，缺失时自动回退到安装包内置版本。

| 预设名 | 适用场景 | 必需产物（按依赖顺序） | 可选产物 |
|---|---|---|---|
| `feature` | 新增业务能力，需要范围、验收与分步实施 | `proposal` → `testcase` → `plan` | `api`、`data-model`、`prototype` |
| `api-change` | API、IPC 或事件契约变动 | `api` → `testcase` | `plan` |
| `ui-change` | 已有页面的布局、交互或状态调整 | `prototype` → `testcase` | `plan` |
| `data-migration` | 表结构、索引或存量数据迁移 | `data-model` → `testcase` → `plan` | — |
| `bugfix` | 需要保留复现与回归用例的缺陷修复 | `testcase` | `plan` |

还有一套通用命名模板 `default`：仅强制 `plan.md`，将 `proposal`、`api`、`data-model`、`prototype`、`testcase` 全部设为可选。

### Agent 如何自动选择 Schema？

1. 用户明确指定模板名（如 `--schema feature`）或 `auto` 时，按用户指定执行。
2. 未指定时检查 `truss/config.yaml`：若已配置命名模板（如 `schema: feature`），沿用该模板。
3. 若项目默认为 `schema: auto`，Agent 在创建前运行 `truss change schema` 查看 `presets`（各模板顶层 `when`、必需与可选产物）：
   - 场景匹配时，选用对应预设并用 `--include` 勾选本次需要的可选项；
   - 预设覆盖不了需求、需要自定义产物来源或需履行 `auto.rules` 时，进入 Auto 动态定义。

命令行显式选用预设示例（新增订单导出并包含接口契约）：

```sh
truss change schema
truss change create order-export --goal '新增订单导出及下载接口' --schema feature --include api
truss change show order-export
```

团队可以直接修改项目内 `truss/schemas/` 下的同名预设，或新建带顶层 `when` 与 `artifacts` 的 `.yaml` 文件，保存后即可自动进入 `truss change schema` 的 `presets` 供 Agent 匹配。

---

## 二、动态设计产物（Auto Schema）

当预设无法贴合任务时（例如纯性能排查、跨服务重构、需要多个单元规范），使用 `auto` 让 Agent 或人工在 `define-schema` 阶段按需定义本次产物。

### 1. 让 Agent 自动生成

在对话中直接给出目标即可：

> 用 Auto 跟踪 `search-perf`，定位订单搜索的长尾延迟，复用现有 API 契约。记录需要哪些产物、谁会使用、先做什么，完成后验收。

Agent 会调用 `truss change schema` 读取 `presets`、内置与项目技能注册的 `registry` 以及项目约束 `constraints`，结合当前宿主的已装技能，只挑选能解决实际问题的产物。

### 2. 用终端定义与修订

```sh
truss change create search-perf --goal '定位订单搜索长尾延迟' --schema auto
truss change schema
```

创建后 `nextAction` 为 `define-schema`。准备定义文件 `search-perf.yaml`（可放在工作区外传入绝对路径）：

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

提交定义并查看补齐批次：

```sh
truss change schema search-perf --file search-perf.yaml
truss change show search-perf
```

CLI 会将依赖编译为统一快照写入 `change.md` 的 `artifacts` 字段，并在 `dependencies.batches` 给出依次补齐的顺序。

如果中途需要为两个服务补写单元规范和计划，可以在 `artifacts` 中引用 `registry` 注册的 `type`（用 `unit` 展开 `{unit-id}`）：

```yaml
  orders:
    type: service-spec
    unit: order-search
    requires: [analysis]
    reason: 固定分页上限
    consumer: 订单服务
  index:
    type: service-spec
    unit: index-reader
    requires: [analysis]
    reason: 限制扫描范围
    consumer: 索引服务
  steps:
    type: plan
    requires: [orders, index]
    reason: 协调改造顺序
    consumer: 实施者
```

修订已有 Auto 定义时，从 `truss change show search-perf` 复制当前的 `artifacts`、`decisions` 和 `schemaRevision`，通过 `--revision` 提交（防并发覆盖）：

```sh
truss change schema search-perf --file search-perf.yaml --revision <schemaRevision>
truss change show search-perf --path benchmark.md
```

- 同一产物上 `deps`（文件路径）与 `requires`/`after`（产物 ID）二选一；用 ID 重写依赖前去掉旧 `deps`。
- 移出定义的文件不会自动删除，请手动核实其引用与发布登记。

### 3. 为项目加上 Auto 护栏（`auto.required` 与 `auto.rules`）

想让团队享受 Auto 的灵活性，又不想漏掉关键交付物，可在 `truss/config.yaml` 配置硬性约束：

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

- **`when`（语义规则）**：必须在 Auto 定义顶层的 `decisions` 按条件原文逐条填写 `applies`（`true`/`false`）和 `reason`，缺少时报错 `SCHEMA_DECISION`。
- **`paths`（路径规则）**：CLI 按实际改动自动匹配；即使一开始没改迁移文件，实施中途新增了 `db/migrations/` 文件，CLI 也会在查询、验收或发布时拦住并提示补充 `data-model`。

```yaml
decisions:
  涉及对外接口变化:
    applies: true
    reason: 订单列表新增游标参数
artifacts:
  contract: {type: api, reason: 明确游标语义, consumer: 客户端}
  cases: {type: testcase, requires: [contract], reason: 覆盖过期游标, consumer: 测试人员}
  steps: {type: plan, requires: [cases], reason: 协调联调, consumer: 实施者}
```

---

## 三、编写命名 Schema 与中途调整范围

### 1. 条件化命名模板

把团队可复用的规则保存为 `truss/schemas/product.yaml`：

```yaml
when: 需要按业务范围选择接口或原型，并用计划协调实施
artifacts:
  proposal:
    output: proposal.md
    when: 需要明确业务范围和验收标准
    skill: truss-prd
    validate:
      tool: check-proposal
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
    template: references/plan-template.md
    instruction: 每项任务写明文件边界与验证命令
    after: [proposal, api, prototype]
    validate:
      tool: check-plan
```

要点：
- **`requires` vs `after`**：`api` 写了 `requires: [proposal]`，所以选中 `api` 会自动带入 `proposal`；`prototype` 写了 `after: [proposal]`，所以单选 `prototype` 时可以直接开始，但同时选中 `proposal` 时必须先写完提案。
- **`skill` / `template` / `instruction` / `validate.tool` 可各自独立配置**：`skill` 支持项目或第三方技能；`template` 优先从项目根目录查找，其次查建议技能随包资料；`validate.tool` 支持 `check-proposal`、`check-plan`、`check-module-format`、`check-service-format`、`check-view-format`，在 `change show`、`check --change` 与 `change publish` 时自动执行。

```sh
# 仅选原型（自动带入 required 的 plan，不需要 proposal）
truss change create login-ui --goal '调整登录页交互' --schema product --include prototype

# 选接口（因 requires 自动带入 proposal，再加上 plan）
truss change create returns --goal '新增退款接口' --schema product --include api
```

### 2. 开发中途调整范围（`change scope`）

命名模板和固定文件清单变更可在进行中随时增删产物或文件依赖：

```sh
# 增删可选产物 ID（逗号分隔）
truss change scope returns --include prototype
truss change scope returns --exclude prototype

# 增删自定义文件依赖（文件:前置文件，参数可重复）
truss change scope returns --add-dep plan.md:review.md
truss change scope returns --remove-dep plan.md:review.md
```

- 移出产物或依赖不会删除磁盘文件，请同步核对任务引用与发布登记。
- 试图移除 `required` 产物、模板要求的前置，或造成循环依赖时，整次调整会原子失败。

### 3. 固定文件清单（路径映射）

如果每次变更都要交付完全固定的一组文件，可以直接写成「输出路径 → 前置路径数组」的简洁映射：

```yaml
# truss/schemas/refund-flow.yaml
proposal.md: []
api.md: [proposal.md]
design.md: [proposal.md]
plan.md: [api.md, design.md]
```

也支持嵌套路径，例如把页面原型与实现规范编排进依赖图：

```yaml
units/refund-view/prototype.html: [proposal.md]
units/refund-view/spec.md: [api.md, units/refund-view/prototype.html]
plan.md: [units/refund-view/spec.md]
```

---

## 四、实战演练：读懂补齐批次与修订影响

用一个简单退款变更观察依赖图如何工作：

```sh
truss change create refund --goal '订单支持多次部分退款' --schema refund-flow
truss change show refund
```

1. **按 `dependencies.batches` 逐批补齐**：

```json
{
  "state": "blocked",
  "nextAction": "complete-artifacts",
  "dependencies": {
    "batches": [["proposal.md"], ["api.md", "design.md"], ["plan.md"]]
  }
}
```

- 先写 `batches[0]`（`proposal.md`），再并行写 `api.md` 和 `design.md`，最后写 `plan.md`。
- `dependencies.items` 中每个文件的状态为：`missing`（前置齐备但本文件缺失或为空）、`blocked`（前置未齐备，查 `blockedBy`）、`ready`（文件非空且前置齐备）。
- **分清两层依赖**：`change.md` 的 `artifacts` 管**文档准备顺序**，`plan.md` 里的 `依赖` 管**编码任务执行顺序**。

2. **上游修订时用 `--path` 查下游影响**：

```sh
truss change show refund --path api.md
```

- `impact.files` 列出直接和间接依赖 `api.md` 的产物（如 `plan.md`）；
- `impact.tasks` 列出引用了相关文件的任务以及等待这些任务的后续任务；
- 对未声明依赖但语义相关的文档（如与 `api.md` 并行的 `design.md`），仍需人工核对是否受影响。

---

## 五、更换项目默认值与排错提示

将 `truss/config.yaml` 顶层的 `schema` 改为任意模板名（如 `schema: feature`）即可切换项目默认 Schema；单次创建仍可用 `--schema <名称>` 临时覆盖。只需自由按文件工作时，可将专用 Schema 写成 `{}`。

常见 Schema 报错（`SCHEMA`、`SCHEMA_REQUIRED`、`SCHEMA_DECISION`、`ARTIFACT_ID`、`ARTIFACT_SOURCE`、`ARTIFACT_REQUIRED`、`ARTIFACT_CYCLE`）的排查步骤见 [CLI 参考 — 返回错误码速查](../reference/cli.md#返回错误码速查)。

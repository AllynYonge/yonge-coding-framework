# 日常开发与变更生命周期

本指南说明如何在日常对话中使用 Truss：什么时候直接修改、什么时候建变更跟踪、如何跨会话无损接续、如何把临时草稿合并为长期规范。

---

## 向 Agent 提出任务与交付边界

宿主根据已安装技能的描述匹配请求。你可以直接描述想要的结果，也可以显式点名 `truss-<动作>`。

| 期望结果 | 可直接发送的请求示例 |
|---|---|
| 明确模糊需求 | 用 `truss-grilling` 梳理退款需求，先确认部分退款、权限与失败恢复规则。 |
| 设计接口与数据模型 | 用 `truss-api-data` 设计退款接口和数据模型，核对重复提交与历史迁移，只交付设计和样例。 |
| 拆分并行计划 | 根据 `refund` 的提案、接口和现有代码，用 `truss-plan` 写出可并行执行的计划并校验。 |
| 只读查看进度 | 只读查看 `refund` 做到哪了，列出阻塞、下一批任务和已有验收证据。 |
| 接续实施 | 用 `truss-apply` 继续 `refund`，逐项验证并更新任务，完成后停在验收结果。 |
| 中途修改需求 | `refund` 现在允许多次部分退款。核对受影响的规范、任务和测试，先交付修订后的计划。 |
| 端到端完整交付 | 继续 `refund`，完成实施、测试及必要的独立复核，通过后发布规范并归档。 |

**交付边界由你的请求决定**：
- 只要求方案、计划、评审或进度查询时，Agent 交付指定结果即停，不越界改代码或发布。
- 只有在你明确要求交付或发布受跟踪变更时，Agent 才在验收通过后执行 `truss change publish`。
- Truss 的「发布」仅作用于项目内的规范库和变更归档；Git 提交、推送与线上部署遵循项目自身流程与授权。

---

## 选对路径：日常小修 vs 跨会话变更

| 场景 | 推荐路径 | 说明 |
|---|---|---|
| 目标清晰、可在当前会话独立改完并验证的局部修复（如修按钮防重复点击并补测试） | **日常小修** | 不建 Change，改完直接运行 `truss impact` 和 `truss check --run`。项目配置的默认 Schema 不介入小修。 |
| 需要跨会话接续、多模块协调、修改公共契约、迁移存量数据、发布长期规范，或用户明确要求跟踪 | **跨会话变更（Change）** | 创建 `truss/changes/<名称>/`，按预设或 Auto Schema 补齐产物、实施、验收并发布。 |
| 被分派的开发任务（工单、任务书、上游派单） | **遵循仓库流程** | 不因单次改动窄而跳过必要核查。 |

如果小修排查中发现影响扩大（例如排查重复点击时发现需要统一服务端幂等契约），在扩大改动前先把已有修改、验证结果和剩余工作记入一个 Change，再继续推进。

---

## 变更生命周期与状态流转

每次变更的核心元数据统一保存在 `truss/changes/<名称>/change.md` 的 YAML 头部（目标、起始基线、目标分支、复核要求、产物依赖快照、发布登记和验收证据摘要）。CLI 按当前文件与证据自动推导状态，不靠人工维护状态字段：

```text
change create ──▶ planning (定义 Schema / 规划)
                      │ 缺少必需产物或校验失败
                      ▼
                   blocked ──▶ 补齐产物并校验通过 ──▶ implementing (按 plan.ready 分批实施)
                                                            │ 任务全勾选
                                                            ▼
                                                        verifying (运行 check --run / 独立复核)
                                                            │ 验收全部通过
                                                            ▼
                                                       publishable ──▶ change publish ──▶ archived
                                                                             │ 中途失败
                                                                             ▼
                                                                        interrupted (原名重跑恢复)
```

### `change show` 状态速查

| `state` | 含义 | 下一步处理 |
|---|---|---|
| `planning` | 刚创建（如 Auto 等待定义产物）或待编写计划 | 提交 Auto 定义（`define-schema`）或生成计划 |
| `blocked` | 存在未补齐的必需产物、循环依赖或格式校验错误 | 按 `dependencies.batches`、`errors` 或 `plan.errors` 修复输入 |
| `implementing` | 产物齐备且计划有效，仍有未完成任务 | `truss-apply` 按 `plan.ready` 逐批编码、实测并勾选 |
| `verifying` | 任务全部勾选，等待验收通过或独立复核回执 | 查看 `acceptance.nextSteps`，运行 `truss check --change <名称> --run` |
| `publishable` | 验收与必要复核全部有效 | 获得交付指令后执行 `truss change publish <名称>` |
| `interrupted` | 发布中途中断 | 保留现场与 `archive-progress.json`，解决报错后原名重跑 `publish` |
| `archived` | 已完成归档 | 只读回查，不再修改 |
| `unmanaged` | 目录下缺少受管 `change.md` | 核实目录归属或补建记录 |

---

## 生成计划、跨会话接续与中途修订

### 1. 编写与校验开发计划（`plan.md`）

用 `truss-plan` 生成 `truss/changes/<名称>/plan.md`，再用 CLI 校验并计算并行批次：

```sh
truss tool plan check-plan truss/changes/refund
```

任务以 Markdown 清单项书写（分组标题 `## N. 标题` 下用 `N.M`，不分组用 `N.`），每项可带 `文件`、`依赖`、`引用`（`文件路径 :: "锚点"`）、`技能`、`验证` 字段。校验通过时输出：
- `ready`：当前无阻塞且文件不冲突、可并行派发的任务编号；
- `blocked`：等待前置组、前置任务或同文件冲突的任务原因；
- `coverage` / `sceneCoverage`：当变更目录存在 `testcase.md` 或 `units/*/prototype.html` 时，列出未被任何任务引用的用例与画面。

### 2. 跨会话无损接续

新会话收到“继续 `refund`”时：
1. 已知名称直接运行 `truss change show refund --host <宿主>`；名称未知先运行 `truss change list`（仅在唯一匹配时自动接续，有歧义时向用户确认）。
2. `truss-apply` 根据 `plan.ready` 选取下一批，按 `plan.tasks` 中的行号、文件和引用回查原文；每项实测通过后再勾选对应 `[x]` 并重读进度。
3. 若当前宿主缺少所需技能，运行 `truss doctor --host <宿主> --skills id:apply`，按 `handoffs` 补装后继续。

### 3. 中途修订需求与追踪影响

当设计、接口或需求在实施中途发生变化时：

```sh
# 查变更内修改某份文件会波及哪些下游产物和计划任务
truss change show refund --path api.md
```

- `impact.files` 列出依赖 `api.md` 的下游产物；`impact.tasks` 列出引用了相关文件及等待它们的任务。
- 命名模板调整范围用 `truss change scope`；Auto 变更调整产物用 `truss change schema <名称> --file <yaml> --revision <schemaRevision>`。
- 修订受影响的测试与计划，重新打开需复验的已完成任务，再重跑验收。

---

## 阶段推荐技能（`suggestedSkills`）

调用 `truss change show`、`truss check --change` 或 `truss change publish` 时带上 `--host <宿主>`，CLI 会结合当前任务阶段 `phase` 和本地证据（如同一路径的 `repeated-bugfix` 或失败修复 `rework`）返回 `suggestedSkills`：
- 项目级安装的自定义技能优先于全局安装；省略 `--host` 时会标记 `needsHostCheck: true`。
- `reasons` 说明触发来源（例如 `["stage", "repeated-bugfix"]`），复盘线索在 `nextSteps` 中标记为 `blocking: false`，不影响验收通过判定。主技能核实条件与授权后按需调用。

---

## 登记长期规范、增量合并与发布归档

如果你的变更需要沉淀或修改长期生效的规范，在验收前用 `truss change stage` 登记目标：

### 1. 整份业务规则（`--rule`）

目标必须是 `truss/specs/` 下除 `index.md` 外的 Markdown 路径：

```sh
truss change stage refund --rule refund.md
```

- 首次登记把当前生效原文复制到 `truss/changes/refund/rules/refund.md`（目标不存在时 `current` 为 `absent`），并在 `change.md` 记录目标文件指纹作为基线。
- 如果在你发布前，别的变更修改了同一个 `truss/specs/refund.md`，`impact` 和 `check` 会报 `CONFLICT`。此时重跑 `truss change stage refund --rule refund.md` 查看最新 `current`，对照正式文件合并草稿后，执行：

```sh
truss change stage refund --rule refund.md --refresh <最新current指纹>
truss check --change refund --run
```

### 2. 实现单元与增量规范（`--unit`）

- **新增单元**：在变更目录编写 `units/<单元ID>/spec.md`（以及可选的 `prototype.html`），在 `truss/specs/index.md` 登记该单元为 `active`，并登记发布目标：

```sh
truss change stage refund --unit order-service-refund --to features/refund/order-service-refund.md
```

- **修改已有单元**：在变更目录编写一级标题以「（增量）」结尾的增量规范。CLI 通过 `truss/specs/index.md` 自动定位基准主规范，不需要再执行 `--unit` 登记；发布时按章节键和表格行键无损合并到主规范（页面原型同步按画面编号合并到主原型）。

### 3. 隔离预演与原子发布（`change publish`）

```sh
truss check --change refund --run
truss change publish refund --host codex
```

`publish` 在验收锁内按顺序执行：
1. 核对必需产物依赖、产物格式校验、验收结果、计划全部勾选（若存在 `plan.md`）与索引一致性。
2. 在隔离临时目录**预演**链接改写、全部单元与原型合并、规则写入及全库引用检查；任一步报错都会直接中止，工作区保持干净可修订。
3. 复核输入指纹未漂移后正式归档目录（移至 `truss/changes/archive/<YYYY-MM-DD>-<名称>/`）、改写相对链接、合并单元、写入规则并记录证据与非阻断知识漂移清单（`affectedKnowledge` / `staleKnowledge`）。
4. 若中途异常中断（状态为 `interrupted`），保留 `archive-progress.json` 解决错误后原名重跑 `truss change publish refund`，已写入单元会自动返回 `skipped`。

---

## 相关阅读

- [工作流 Schema 与场景预设](workflows-and-schemas.md)
- [验收规则、影响分析与独立复核](verification-and-review.md)
- [项目决策、知识防漂移与能力演化](knowledge-and-evolution.md)

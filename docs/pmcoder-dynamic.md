# PMCoder 动态工作流

## 如何判断是否建变更

先查用户指定或实际覆盖本次任务的变更。有关联就沿用，无关变更保持原样。`pmcoder status` 只查询。

没有相关变更时，依据规范、代码和测试判断预期与影响。错字修正、恢复已有明确规则的局部缺陷交回主编码代理直接修复，完成回归验证和独立审查。影响扩大时重新核对范围。需要修改长期业务规则、契约或规范时进入下方流程。

执行目录为项目根目录。使用 Node.js 24 与 OpenSpec CLI。独立审查、范围确认、用户验收和生命周期动作由对应 `pmcoder-*` 技能执行。下列命令通过统一入口 `pmcoder.mjs` 按 `--change "$name"` 执行（使用存储库时附加 `--store "$store"`）。

## 1. 创建变更与确定交付清单

日常使用 `pmcoder`、`pmcoder status` 和「继续」。首次安装依赖用 `npm ci --prefix "$scripts"`。一步完成创建变更与初始化 `pmcoder.json`（`template` 取 `proposal` 或 `minor-change`）：

```sh
scripts=openspec/schemas/pmcoder-spec-driven/scripts
node "$scripts/pmcoder.mjs" init --change "$name" --template "$template"
```

`init` 内部调用 `openspec new change` 并写入 `pmcoder.json`。续跑时用 `plan` 读取 `proposal` 节点的 `template`。[需求技能](../skills/pmcoder-write-prd/SKILL.md#动态变更的交付建议)对照 5.1、主规范和代码提出交付建议。导航把确认结果写入变更目录的 `pmcoder.json`。以下示例同时调整列表布局、详情文案和取消规则：

```json
{
  "template": "minor-change",
  "units": {
    "order-view-list": "prototype",
    "order-view-detail": "tasks",
    "order-service-cancel": "spec"
  },
  "artifacts": ["testcase.md"]
}
```

| 字段 | 含义 |
|---|---|
| units | 逐个覆盖 5.1 的实际单元。`tasks` 直接在任务中验收，`spec` 交付单元规范，`prototype` 同时交付页面规范和原型。 |
| artifacts | 共享文件名列表，可包含 `data-model.md`、`api.md`、`ipc.md`、`testcase.md`。没有时填 `[]`。需求和任务始终交付。 |
| sources | 按节点 ID 声明额外依赖的项目相对文件。其内容变化会使该节点及下游失效。 |

## 2. 生成依赖与自动回收

```sh
node "$scripts/pmcoder.mjs" plan --change "$name"
node "$scripts/pmcoder.mjs" advance --change "$name"
openspec status --change "$name" --json
```

`plan` 只读。`pending` 表示需要重新生成依赖。`advance` 根据[配置](../openspec/schemas/pmcoder-spec-driven/schema.yaml)的 `dynamic` 和 `artifacts` 生成 `pmcoder-auto-*`，通过 CLI 校验后绑定所选变更，并自动删除 `openspec/schemas/` 下未被任何变更引用的旧 `pmcoder-auto-*` 目录。节点的 `artifacts` 与 `files` 一一对应，调用 OpenSpec 使用 `artifacts` 的编号，审核使用节点 `id`。

在 `schema.yaml` 中维护工件的 `requires`、审核项 `review` 和需要等待的单元类型 `specKind`。脚本核对单元覆盖、文件和依赖。模型判断业务含义及间接影响。

| 场景 | 规划结果 |
|---|---|
| 已纳入变更的页面文案 | 需求、任务 |
| 现有页面调整布局 | 需求、页面规范、原型、任务 |
| 现有页面只改行为 | 需求、页面规范、用例、任务 |
| 新页面无后端改动 | 需求、页面规范、原型、用例、任务 |
| 服务新增 REST 接口且实体未变 | 需求、服务规范、接口、用例、任务 |
| 页面、服务、实体和接口联动 | 页面与服务独立准备。服务就绪后可编写数据模型，再生成接口。全部相关规范完成后生成用例与任务。 |

## 3. 推进与复核

```sh
node "$scripts/pmcoder.mjs" advance --change "$name"
node "$scripts/pmcoder.mjs" accept --change "$name" --id "$id" --approval "$approval"
```

`advance` 对就绪且已有文件的节点并行执行脚本，包含需求格式检查（`check-doc.mjs`）、单元格式检查、原型构建与布局检测、派生文档自动生成写回（`derive.mjs` 自动扫描 `openspec/specs/features/*/data-model.md` 校验跨模块外键）和任务检查。`create` 交给对应技能生成，`revise` 核对输入变化，`review` 进入审核，`blocked` 等待上游。

全部节点检查与审核凭据统一存放在变更目录的 `.pmcoder/state.json`。`approval` 指向 JSON 文件或 `-`（标准输入），例如 `{"version":"本轮返回的版本摘要","evidence":{"spec":"独立规范审核记录","visual":"视觉审核记录"}}`。`accept` 确认 `proposal` 或 `spec:<unit>` 时自动保存当时的需求快照；后续修订 `proposal.md` 时，`impact.mjs` 自动对照该快照输出受影响单元、规则差异、`TC-ID` 与需重开的 `reopenTasks`，无需依赖 Git 提交。

仅检查工具变化时，`plan` 显示 `check`，`advance` 自动复检，复检通过即解锁下游。任务勾选只影响实施进度。直接实施或派发前都要核实 `plan` 成功、无 `pending`、`phase: apply`，且 OpenSpec 返回 `state: ready`。

### 任务脚本与组审查绑定

单任务可省略计划头部和文件汇总。整个变更仅有这一项任务，且一次独立审查已覆盖当前完整实现与验证结果时，同时满足组审查和终审。多任务、证据不完整或版本变化时保留完整终审。

运行 `node "$scripts/pmcoder.mjs" tasks --change "$name"` 检查任务、依赖与 `.pmcoder/state.json` 中有效的组审查。直接进入任务的单元须在同一任务中给出 `proposal.md :: "单元ID"` 引用和验证方法。先处理 `review`，再从 `ready` 中选任务。每组代码质量审查通过后执行：

```sh
node "$scripts/pmcoder.mjs" tasks --change "$name" --accept-review 1 --evidence "审查结论与提交范围"
```

脚本对该组任务与代码文件计算哈希存入 `.pmcoder/state.json`，组内任一文件后续发生改动时该组审查自动失效。

| 参数 | 用途 |
|---|---|
| `--task 2.1` | 取单个任务和直接引用的规范片段，按需补充共享约束。 |
| `--accept-review 1 --evidence "..."` | 登记已完成任务组的哈希绑定审查凭据。 |
| `--audit` | 只审计既有任务清单中的显式引用。 |

使用 `derive.mjs er|api|tests <文件> [主规范]` 预览派生内容，`--check` 核对，`--write` 写入。执行 `npm test --prefix "$scripts"` 运行公共脚本和技能回归测试。

## 4. 生产组件与测试

以下示例中的 `schemaDir` 取自 OpenSpec 指令，`skillDir` 取自当前执行技能的 `SKILL.md` 所在目录，两者均使用绝对路径。

### 技能脚本

| 技能 | 入口与用途 |
|---|---|
| [pmcoder-write-implspec](../skills/pmcoder-write-implspec/SKILL.md) | `build-view-prototype.mjs` 比较画面。复用生产组件时参考[静态渲染说明](../skills/pmcoder-write-implspec/references/production.md)。 |
| [pmcoder-poc](../skills/pmcoder-poc/SKILL.md) | 有数值标准时，正式运行用 `uv run poc/runner.py run` 的 `--thresholds` 核对本轮附件。 |
| [pmcoder-test-runner](../skills/pmcoder-test-runner/scripts/) | `run-tests.mjs` 自动从 `tasks.md` 与 `testcase.md` 推导测试清单并采集报告。仅 `node:test` 使用 [Node 原生报告器](../skills/pmcoder-test-runner/references/node-test.md)。 |
| [pmcoder-archive-change](../skills/pmcoder-archive-change/scripts/) | `archive-plan.mjs` 核对范围，`archive-sync.mjs` 合并、校验、支持续跑并在完成时清理 `.pmcoder/` 与孤儿 Schema。 |

修订原型时，构建命令附加 `--previous <上轮JSON>` 和可重复的 `--component <组件名>`。模型对照 diff 和实际交互判断复审范围。首次构建、影响不明或无法比较时全审。

实施全部勾选后，直接执行全量测试采集证据（原始报告自动写入 `.pmcoder/runs/`，结果写入 `.pmcoder/state.json`）：

```sh
node "$scripts/pmcoder.mjs" test --change "$name" -- <测试命令及参数>
node "$scripts/pmcoder.mjs" verify --change "$name"
```

仅在存在失败或漏覆盖 `TC-*` 时调用 `pmcoder-test-runner` 执行定向修复。POC 执行器的回归测试在项目根目录运行 `uv run --offline --with pyyaml python -m unittest discover -s skills/pmcoder-poc/tests`。

### 版本验收

测试预期与需求冲突时，在 `test-plan.json` 的 `conflicts` 数组记录用例、依据、预期和实际，并立即运行 `verify` 撤销旧测试结果。解决冲突后清空 `conflicts` 并重测。

任务、独立审查与测试通过后，按[导航技能](../skills/pmcoder/SKILL.md#版本验收与归档)执行唯一一次代码-规范-需求一致性核查，并查询待验收版本：

```sh
node "$scripts/pmcoder.mjs" acceptance --change "$name"
```

将验证结果、一致性核查结论与预期归档同步清单一次展示给用户。用户回复「验收并归档」时，先通过 `--approval -` 写入验收凭据，随即直接归档；回复「仅验收」则写入验收凭据后结束，后续归档核对版本未变即直接复用。缺失路径仅在需求明确删除且用户确认后列入 `deleted`。

## 5. 归档

归档复用 `pmcoder.json` 交付清单：
- **`spec` / `prototype` 单元**：自动合并单元规范与原型至 `openspec/specs/features/{module}/units/{unit-id}/`。
- **`tasks` 单元且已有单元主规范**：核实任务完成和验收结果，在 `scope.approved` 填入主规范相对路径及 SHA-256，保留主规范原文；若模块导航或架构有变化仍正常更新 `feature-arch.md`。
- **`tasks` 单元且无单元主规范**：在 `scope.units` 提供 `module` 与 `description`（已在 `feature-index.md` 登记的可自动复用），仅同步更新模块 `requirement.md`、`feature-index.md`、必要的模块文档与变更日志，不生成 `units/{unit-id}/spec.md`。

由 `pmcoder-archive-change` 执行（支持单变更及多变更按 `created` 顺序串行归档）。确认并移动后重新读取指令，执行规划、同步与完成校验：

```sh
node "$scripts/pmcoder.mjs" archive-plan --change "$name" --scope "$scope"
node "$scripts/pmcoder.mjs" archive-sync --change "$name" --scope "$scope"
node "$scripts/pmcoder.mjs" archive-sync --change "$name" --scope "$scope" --finish
```

脚本自动从指令读取 `schemaDir`，按 `.pmcoder/state.json` 的 `archive` 进度合并单元、重建原型、更新索引和历史行。出现 `staleDeltas` 时先交由用户核对其他变更，处理完再将返回的 `conflict` 写入 `scope.resolved` 对应单元。`--finish` 逐文件调用 OpenSpec 校验，全部通过后将 `.openspec.yaml` 写回 `schema: pmcoder-spec-driven` 与 `archive_state: done`，删除 `.pmcoder/` 临时目录并回收未引用的 `openspec/schemas/pmcoder-auto-*`。

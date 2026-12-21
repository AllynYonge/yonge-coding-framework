# 预设流程：规范驱动的功能与契约交付

## 1. 任务范围与适用条件

- **适用场景**：一切新增实现单元（页面 `view`、服务 `service`、模块 `module`）或改变已有单元对外接口与规则、交互行为与核心规则的功能与契约交付（单单元与多单元均适用；项目尚未建立 `$ROOT/specs/` 时，受影响单元首次直接编写完整 `spec.md` 并在归档时落入 `$ROOT/specs/`，或按用户意愿先调用 [pmcoder-init-codebase](../../pmcoder-init-codebase/SKILL.md) 建立全库基线规范）。
- **回退动态组合**：对外接口与规则零变化的纯内部改造（局部缺陷修复、性能优化、内部重构）、架构规划与全库规范初始化、仅单独执行某项专项验证/资产补齐/代码审查，以及用户明确要求免规范直改的一次性脚本，退回 `pmcoder` 第 3 节按实际需求动态搭配。
- **中断与接续**：到达用户本轮授权的阶段边界（如仅要求交付到 `proposal.md`、`spec.md` 或 `tasks.md`）即停；若入口已完成前置澄清/实测或用户已提前手动产出部分合格文档，直接沿用已有结论与产物，从首个未满足的节点继续。

## 2. 节点结构关系与按需增减步骤

按以下顺序推进；标为 `[按条件]` 的节点仅在条件命中时执行，其余自动跳过：

1. `[按条件：本次不产出 proposal.md，且目标、范围边界、契约预期或关键取舍仍未收敛]` [pmcoder-grilling](../../pmcoder-grilling/SKILL.md) — 追问目标与场景、范围边界、对外接口与规则预期、关键方案取舍与验收标准；本次需要产出 `proposal.md` 时，由步骤 3 负责需求澄清。
2. `[按条件：存在不成立即推翻方案的技术前提]` [pmcoder-poc](../../pmcoder-poc/SKILL.md) — 用真实依赖跑最小实验并给出继续/调整/终止结论。
3. `[按条件：涉及多角色业务流程、产品方案取舍或跨单元业务规则拆解]` [pmcoder-write-prd](../../pmcoder-write-prd/SKILL.md) — 负责本次方案所需的需求澄清，并在变更目录产出 `proposal.md`（按业务与架构特征动态装配章节），定义 `FEAT-x / BR-xx / AC-xx` 与 5.1 实现单元，运行 `check-proposal.mjs` 至 `ok: true`；沿用上游已确认结论，只补充影响方案且尚未明确的事项；纯技术模块（CLI、代码库、底座、Agent）或规则已清晰的单点需求自动跳过。
4. `[按条件：需要设计系统或画布视觉评审]` 项目尚无设计风格且需建立时先调用 [design-style-generator](../../design-style-generator/SKILL.md)；需要 `.pen` 页面视觉稿时调用 [pmcoder-design-proto](../../pmcoder-design-proto/SKILL.md)。
5. `[必选]` [pmcoder-write-implspec](../../pmcoder-write-implspec/SKILL.md) — 为每个实现单元生成 `specs/<unit-id>/spec.md`（已上线单元只写增量；有 `proposal.md` 时按 5.1 拆单元并引用 `变更名:FEAT-x/BR-xx`，无 `proposal.md` 时直接从已确认目标与现有代码编写），页面单元按需构建高保真 `prototype.html`，通过格式检查、视口布局测量及独立审核子代理 `PASS`。
6. `[按条件：存在需要独立维护或追踪的契约资产]` 按[规范归属与交付范围](../../pmcoder-archive-change/references/artifact-scope.md)确定归属，只将命中项交给对应技能；单元行为约束缺失时回到步骤 5 补齐。
   - 业务数据模型 → [pmcoder-write-datamodel](../../pmcoder-write-datamodel/SKILL.md)（`data-model.md`）
   - 独立通信协议 → [pmcoder-write-api](../../pmcoder-write-api/SKILL.md)（`api.md` / `ipc.md`）
   - 正式用例 → [pmcoder-write-testcase](../../pmcoder-write-testcase/SKILL.md)（`testcase.md`）
7. `[必选]` [pmcoder-write-plans](../../pmcoder-write-plans/SKILL.md) — 定位或创建 `$ROOT/changes/<name>/`，生成 `tasks.md` 并运行 `check-tasks.mjs` 至 `ok: true`，核对 `coverage.unmapped` 与 `sceneCoverage.unmapped`。
8. `[必选]` [pmcoder-subagent-apply-change](../../pmcoder-subagent-apply-change/SKILL.md) — 按 `ready` 批次调度实施与验证；需要隔离时在本阶段调用 [pmcoder-using-git-worktrees](../../pmcoder-using-git-worktrees/SKILL.md)。多组计划按组审推进并终审整份差异，单组计划由覆盖全组的组审同时完成终审；按实际需要配合 [pmcoder-test-runner](../../pmcoder-test-runner/SKILL.md) 补齐自动化测试、[code-review](../../code-review/SKILL.md) 排查缺陷、[simplify](../../simplify/SKILL.md) 精简代码、[qa](../../qa/SKILL.md) 真实浏览器走查。
9. `[必选：获用户归档授权后]` [pmcoder-archive-change](../../pmcoder-archive-change/SKILL.md) — 移动归档目录并自动重写外链，运行 `merge-unit-spec.mjs` 合并主规范与原型，更新模块文档、索引与变更日志，最后运行 `check-specs.mjs` 至 `ok: true`。
10. `[按条件：获用户分支收尾授权]` [pmcoder-cleanup-development-branch](../../pmcoder-cleanup-development-branch/SKILL.md) — 按用户选择合入、提 PR、保留或丢弃分支并清理工作树。

## 3. 阶段间单点交接契约

| 阶段转换 | 关键交付物 / 信号 | 依赖方职责 |
|---|---|---|
| 前置澄清 → 方案或单元规范 | 确认后的目标、边界、取舍与待实测技术前提 | `pmcoder-write-prd` 或 `pmcoder-write-implspec` 直接沿用已确认结论，跳过重复追问 |
| 方案设计（按需） → 单元规范 | 通过 `check-proposal.mjs` 的 `proposal.md`（未走方案设计时为已确认目标与代码现状） | `pmcoder-write-implspec` 有 `proposal.md` 时按 5.1 拆单元并用 `变更名:FEAT-x/BR-xx` 引用，无 `proposal.md` 时直接内联编写单元契约与核心规则 |
| 单元规范 → 契约与计划 | 通过格式/布局脚本与审核子代理的 `specs/<unit-id>/*` | 数据/接口/用例技能与 `pmcoder-write-plans` 按标识引用 |
| 计划 → 实施与审查 | 通过 `check-tasks.mjs` 的 `tasks.md`（含 `ready` 批次） | `pmcoder-subagent-apply-change` 逐批实施、验收勾选并完成组审/终审 |
| 验收 → 归档与主规范同步 | `done = total > 0`、终审 `PASS`、用户归档授权 | `pmcoder-archive-change` 移动归档、防重复写入合并主规范并完成全局校验对齐 |

> **遇阻临时调用规则**：执行任一阶段中途若发现预设未覆盖的临时阻塞（如第三方 SDK 行为未验证），可临时插入对应独立技能（如 `pmcoder-poc`）拿到结论后，携带证据回到原阶段继续。

## 4. 关键关卡与收尾同步

- **用户确认停顿（`⏸`）**：需求范围与方案定稿前、数据实体与接口规划表确认前、归档与主规范同步前、分支合入或清理前，均须获得用户明确确认。
- **脚本自动校验关卡**：按阶段依次满足 `check-proposal.mjs`（产出 `proposal.md` 时）→ `check-<view|service|module>-format.mjs` / `build-view-prototype.mjs` / `check-view-layout.mjs` → `check-tasks.mjs` → `merge-unit-spec.mjs` → `check-specs.mjs`，均须返回 `ok: true`。
- **长期资产闭环**：归档技能按[规范资产同步](../../pmcoder-archive-change/references/feature-spec-sync.md)核实交付范围，更新单元、模块、索引与变更日志，完成目标单元和工作区校验。

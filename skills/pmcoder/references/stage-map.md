# 阶段对照表（工作流配置之外）

每一行是一个前提：「完成信号」不成立时，这一行就是下一步候选。同一张表内按行序检查，取第一条不成立的。

「位置」列：**主路径** 表示前提不满足时后续步骤会返工，作为下一步；**旁路** 表示能提升质量但不阻塞，只在「可选旁路」中列出，由用户决定是否执行。

## 项目基线

| 前提 | 完成信号 | 负责技能 | 位置 |
|---|---|---|---|
| 已有代码的项目有规范基线 | 仓库中没有业务代码，或 `openspec/specs/features/` 已存在 | `pmcoder-init-codebase` | 主路径 |

## 需求

| 前提 | 完成信号 | 负责技能 | 位置 |
|---|---|---|---|
| 需求已经清楚 | 用户的描述（或已确认的需求说明）讲清了目标用户、要解决的问题、做与不做的范围、主流程 | `pmcoder-grilling` | 主路径 |
| 依赖的技术能力已验证 | 方案没有依赖未经项目验证的第三方能力、模型效果、平台能力或性能指标；或 `openspec/specs/poc/{主题}/poc-report.md` 已覆盖这些前提 | `pmcoder-poc` | 主路径 |

需求清楚后进入新建变更（`SKILL.md`「选择工作流配置」）。

## 规划中的关口

进入工作流配置中的某个产物之前检查。「适用产物」列写的是产物 id。

| 适用产物 | 前提 | 完成信号 | 负责技能 | 位置 |
|---|---|---|---|---|
| `proposal` 之后的任一产物 | `proposal.md` 6.1「待验证技术前提」已验证 | 6.1 为空，或每条前提都有对应的 `openspec/specs/poc/{主题}/poc-report.md` | `pmcoder-poc` | 主路径 |
| `impl-spec` | 新项目有项目架构规范 | 仓库中已有业务代码，或 `openspec/specs/architecture/project/project-arch-spec.md` 已存在 | `pmcoder-build-appframework` | 主路径 |
| `impl-spec` | 多服务 / 多进程项目有系统架构规范 | `proposal.md` 5.6「系统架构影响」为空，或 `openspec/specs/architecture/system/system-arch-spec.md` 已存在 | `pmcoder-design-sys-arch` | 主路径 |
| `impl-spec` | view 单元有视觉依据 | `proposal.md` 5.1 没有 `view` 类型单元，或 `design-styles/manifest.json` 已存在 | `design-style-generator` | 主路径 |
| `impl-spec` | 关键页面有设计稿 | `proposal.md` 没有 5.5 页面架构，或已有 5.5.3「设计稿对照」 | `pmcoder-write-prd`（「生成关键页面设计」，内部调用 `pmcoder-design-proto`） | 旁路 |

## 实现与收尾

`isPlanningComplete` 为 `true` 后检查。

| 前提 | 完成信号 | 负责技能 | 位置 |
|---|---|---|---|
| 任务全部完成 | `openspec list --json` 中该变更 `completedTasks` 等于 `totalTasks` | `openspec-apply-change`；多数任务互不依赖、文件范围不重叠时用 `openspec-subagent-apply-change` | 主路径 |
| 测试已执行 | 变更目录没有 `test-spec.md`，或已有 `test-report.md` | `pmcoder-test-runner` | 主路径 |
| 实现与规范一致 | 用户在本次会话中确认已验证 | `openspec-verify-change` | 主路径 |
| 变更已归档 | 变更已移入 `openspec/changes/archive/` | `openspec-archive-change` | 主路径 |

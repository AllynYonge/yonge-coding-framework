---
name: truss-plan
description: 根据需求、设计、实现规范和现有代码生成或修订开发计划 plan.md。用于拆分实施任务、安排依赖与并行批次、明确文件边界、关联用例和验收条件。
metadata:
  domain: architecture
  inputs: 交付目标,范围与约束,设计依据,代码入口,验收条件
  artifacts:
    plan:
      output: plan.md
      when: 实施任务需要拆分、排序或跨会话交接
      template: references/plan-template.md
      instruction: 每项任务列出完成依据和可复验的结果
      validate: {tool: check-plan}
---

# 开发计划

以用户指定的目标和范围为准。跟踪变更时，按 `truss change show <name>` 的目标、状态和引用回读相关原文，缺少依据时才用 `truss context --change <name> <关键词>` 定位资料。新建或调整范围时按主技能的变更生命周期判断条件产物。核对 `dependencies.items` 中的前置和生成要求，优先采用项目指定的计划模板与补充指令。已归档的计划只作参考。

1. 核对本次实际存在的需求、单元规范、原型、接口、数据定义和测试用例。沿源码入口查调用方、共享模块和验证命令。依据冲突会改变交付范围时，明确受影响的任务和待定决策。
2. 按[任务拆分与依赖分析](references/planning.md)落实每个交付结果的责任任务、文件、前置条件和验证方法。修订前重读现有计划，保留有效编号、人工补充与有证据的进度。验收条件变化时重新核对相关任务及其下游。
3. 按[计划模板](references/plan-template.md)交付清单或写入指定路径，受管变更写入 `truss/changes/<name>/plan.md`。按需参考[平铺、分组和规范引用示例](references/examples.md)。
4. 反查每项验收条件能否落到具体任务，核对依赖无环、首批可执行、并行写入无冲突。受管计划运行 `truss tool plan check-plan <变更目录>`。修复 `errors` 并复验，核对 `warnings` 和 `coverage`、`sceneCoverage` 中的 `unmapped`，补齐范围内的用例和画面，说明排除依据。

交付计划、校验结果、首批可执行任务和阻塞项。计划修订负责结构、依赖、引用与验收条件。完成勾选由实施时的验证证据决定。

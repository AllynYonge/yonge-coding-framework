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
3. 按[计划模板](references/plan-template.md)编写 `truss/changes/<name>/plan.md`。按需参考[平铺、分组和规范引用示例](references/examples.md)。用户只要对话中的计划时直接给出清单。
4. 对落盘的计划运行 `truss tool plan check-plan <变更目录>`。修复 `errors` 并复验，按 `warnings` 核对任务能否在整体验收前独立完成。逐项核对 `coverage` 和 `sceneCoverage` 中的 `unmapped`，补齐范围内的用例和画面，说明排除依据。

交付计划路径、校验结果、首批可执行任务和待解决的阻塞。仅请求规划时到此结束。获准实施时，由宿主安排执行与协作，每批完成后依据验证结果更新勾选并重跑校验。

---
name: truss-apply
description: 实施开发计划，继续未完成的变更，按任务依赖推进编码、逐项验证并恢复实施进度。适用于用户已要求开始或继续实现的工作。
metadata:
  domain: architecture
  inputs: 变更目标,实施范围,任务与依赖,验证入口
---

# 实施开发计划

接续时若 `nextAction` 为 `define-schema`，按主技能的 Auto Schema 指引结合 `truss change schema` 确定产物。已有定义按 `autoSchema.definition` 接续。`plan` 为空时按目标和已确认产物实施验证，直接进入验收步骤。

1. 已知名称直接用 `truss change show <name>` 核对目标与状态，已有当前结果就复用。名称未知时用 `truss change list` 查找唯一匹配的受管活跃变更。指定名称缺失、目标不符或有歧义时，列出候选名称、目标和进度请用户确认，不自动改选或新建。同名冲突先解决。发布中断按主技能的恢复指引处理，已归档记录只供追溯。按任务引用读原文，缺少依据时才按关键词或路径查 `truss context`。
2. 读变更目录里的 `change.md`、相关 `files`、计划和任务引用的原文。需求变化时按主技能的修订方法重判 `artifactPolicy`。按 `dependencies.batches` 和 `dependencies.items` 的模板与指令补齐已授权输入。优先使用可用的建议技能，缺失时说明并自主完成。解决 `validation.errors` 和 `plan.errors` 后重新查询。需要拆分时可用 `truss-plan`；已明确范围的单项实现可直接验证。
3. 从 `plan.ready` 取一批编号，对照 `plan.tasks` 的标题、行号、文件、前置任务及引用。核对实际代码和本地变更，隔离共享服务、数据库和生成物。由宿主按授权安排执行，冲突项串行。按任务和共享验收条件实测成功、拒绝和中断路径。
4. 取得证据后重读 `plan.md`，核对编号、描述和复选框位置。计划发生变化时重新查询并核实结果。只勾选本次已验证的任务，保留并行修改。每批结束重跑 `change show`，核实进度与下一批。遇到规则变化时用 `change show <name> --path <变更内文件>` 定位影响，按主技能的修订方法核实后继续。
5. 完成或受阻时报告证据、剩余事项和续做位置。任务全勾选后核对跨组集成与 `truss check --change <name> --run` 的实跑项、复用项和 `nextSteps`。仅缺复核时按 `truss-review` 取得独立回执。仅要求实施或验收时到此结束。用户要求完整交付或发布时交回主技能执行发布并核对结果。

---
name: truss-implspec
description: 从需求或既有源码编写、修订单元 spec.md，核实页面、服务、模块的行为、状态转换、布局与异常分支。
metadata:
  domain: contracts
  inputs: 实现单元,业务规则
  artifacts:
    module-spec:
      output: units/{unit-id}/spec.md
      when: 模块职责和跨单元约束需要落为单元规范
      validate: {tool: check-module-format}
    service-spec:
      output: units/{unit-id}/spec.md
      when: 服务行为、状态或异常分支需要单元规范
      validate: {tool: check-service-format}
    view-spec:
      output: units/{unit-id}/spec.md
      when: 视图的状态与交互需要单元规范
      validate: {tool: check-view-format}
---

# 实现单元规范

按可独立验收的页面、服务或模块确定单元。复用已核实的单元 ID 和入口，缺清单时从目标行为沿调用方、源码和测试定位边界。引用业务规则、原型与原生契约。

按单元选指南，沿用项目格式或[实现模板](templates/impl.md)。独立使用时逐项对照指南和真实调用验证。Truss 项目采用模板时再用 `truss tool implspec <检查名> <单元目录>` 校验。

| 单元 | 指南 | 检查名 |
|---|---|---|
| 页面 | [交互与布局](references/view-spec-guide.md) | check-view-format，有浏览器和原型时再用 check-view-layout |
| 服务 | [服务决策](references/service-spec-guide.md) | check-service-format |
| 模块 | [公开行为](references/module-spec-guide.md) | check-module-format |

校验通过后仍按真实调用方式从外部复现使用过程：页面从角色可进入的场景对照需求、`spec.md` 与设计稿推演状态；服务沿实际调用者追踪授权、决策顺序、事务边界与终态清理；模块核对每个 MOD 的前置条件、不变式和依赖方向。问题附调用样例、规范位置、预期与可观测偏差。

增量修订对照[增量规则](references/delta.md)核实合并后的完整视图，核对删除项引用和未改行为。需求修订时按[影响追踪](references/sync-from-proposal.md)识别受影响单元。需要转换存量格式时参照[规范化](references/normalize.md)，项目提供静态渲染命令时可[复用生产组件](references/production.md)。跨页面与服务的重试同时检查控件重复触发和服务端幂等。实现前区分设计假设和生效承诺。

修订前核对现行规范，标出变更行为和受影响的消费者。

- 页面写清进入条件、数据来源、用户操作、状态转换、校验反馈、异步竞争及返回时的恢复行为。明确每个动作在什么状态可用。
- 服务写清调用者与权限、决策顺序、事务边界、外部副作用、并发冲突和部分失败后的可重试条件。
- 库、CLI、组件或 Agent 写清公开入口、参数约束、输出和错误语义、资源生命周期及版本兼容承诺。自动化调用需能判断已完成范围和恢复动作。

对关键状态逐项写出“当前状态 + 事件 + 条件 → 结果状态 + 副作用”，覆盖非法转换、重入和中断。用一条主路径和可能破坏不变量的反例走查上下游，检查术语、枚举及失败语义一致。交付指定单元的规范与可观测验收场景。

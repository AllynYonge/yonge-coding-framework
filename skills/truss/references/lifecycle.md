# 变更接续与交付边界

已知名称直接用 `truss change show <name>` 核对目标、文件、依赖、任务和验收状态。按引用读原文，缺少依据时才用 `truss context --change <name> <关键词>` 或按项目路径检索。

名称未知或需要总览时用 `truss change list`。仅接续唯一匹配目标的受管活跃变更。指定名称找不到、目标不符或存在歧义时，列出候选名称、目标和进度请用户确认。遇到同名冲突先解决冲突。接续请求不得自动改选或新建。

| 状态 | 获准继续时的动作 |
|---|---|
| planning | 核实需要的产物，按目标设计或安排实施 |
| blocked | 查看错误和补齐批次，修订依赖或计划后重查 |
| implementing | 按 `truss-apply` 实施当前可执行批次 |
| verifying | 处理未通过项、过期证据、未决影响和要求的复核 |
| publishable | 完整交付或发布请求进入[发布流程](publication.md) |
| interrupted | 核对现场与错误，按原变更名重跑获准的发布 |
| archived | 只供追溯，告知已归档并确认后续目标 |
| unmanaged | 根据已有资料核实归属和目标 |

交接时核对当前宿主技能列表，优先使用可用的建议技能，支持团队自定义和第三方技能。省略 `skill` 时自主选用合适的方法或直接编写。建议技能不可用时简要说明并继续完成产物。诊断内置技能时用 `truss doctor --host <宿主> --skills id:<动作>`，用户级另加 `--global`。独立复核由未参与实施的一方完成。

## 确定本次产物

用户指定的 Schema 优先，其他情况读取 `truss/config.yaml`。项目默认 Auto 时，在创建前用 `truss change schema` 查看 `presets`，逐项核对顶层 `when`、必需项、可选项和依赖。选择能覆盖任务且多余交付最少的模板。若范围不符、需要另选产物来源，或需执行 `constraints` 中的 Auto 规则，则使用 Auto 并复用适用模板的产物关系。显式指定 Auto 时直接动态设计。Auto 在 `define-schema` 或需求变化时按[动态设计产物](auto-schema.md)提交定义。续做读 `change show` 的 `artifacts` 和已有的 `decisions`。

命名模板优先读 `truss/schemas/<名称>.yaml`，其次读内置预设。续做用 `change show` 的 `candidates` 对照已选清单。对照需求、调用方、已确认决策和实际改动逐项判断 `when`。只选择本次需要交付的产物，条件涉及未决业务范围时先澄清。列明判断依据。纯页面样式调整可选 prototype，只有数据索引变化可选 data-model。

命名模板创建时将适用 ID 传入 `--include proposal,api`。已有变更用 `truss change scope <name> --include api --exclude prototype` 调整。CLI 补齐 required 和 requires，计算 after 顺序。按批次读 `dependencies.items` 的输入和生成要求。

有 `template` 时先读 `templatePath`；路径为空时在宿主对应的技能目录内查找该相对路径。仍找不到时报告缺失的具体模板并先推进独立产物。省略模板时沿用项目格式。把 `instruction` 应用于该产物，按 `file` 写入，回查 `validation.errors` 并修正。未指定专项校验时按实际内容验证。`required` 只决定文件是否必需。

`change.md` 的 `artifacts` 只保存已选产物。`output` 和 `deps` 中的路径相对变更目录。命名模板和路径映射可用 `truss change scope <name> --add-dep plan.md:review.md` 添加前置，换用 `--remove-dep` 删除自定义关系。参数可重复。以下是路径映射的编译结果。

```yaml
artifacts:
  api.md: {output: api.md, deps: [proposal.md]}
  prototype.html: {output: prototype.html, deps: [proposal.md]}
  units/refund-view/spec.md: {output: units/refund-view/spec.md, deps: [api.md, prototype.html]}
  plan.md: {output: plan.md, deps: [units/refund-view/spec.md]}
```

`dependencies.items` 提供直接阻塞项，`batches` 提供从前置到下游的补齐顺序。文件就绪后核实语义和引用。需求变化时按[修订方法](revision.md)判断复验范围。

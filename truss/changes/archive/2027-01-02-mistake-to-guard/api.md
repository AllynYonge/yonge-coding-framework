# 变更建议接口

- `change show`、`check --change`、`change publish` 返回 `phase` 和按技能去重的 `suggestedSkills`。每项含 `skill`、`source`、`host`、`scope`、`reasons`，有挂载时提供 `when`。声明错误通过 `suggestionErrors` 标出。
- 指定 `--host` 时匹配单个宿主，项目入口优先于全局。省略时仅列项目候选并标记 `needsHostCheck: true`。宿主核实实际来源后再调用。
- `reasons` 为原因名数组。`stage` 对应顶层 `phase`，其余名称按 `action` 查找 `nextSteps` 中的非阻断动作。`change show` 从 `acceptance.nextSteps` 读取。`repeated-bugfix` 提供 `matches`，`rework` 提供 `checks`。缺少对应技能时省略该建议。
- 无命中时建议为空数组。保留原有退出码、错误、必检结果和复核要求。查询与只读验收不写证据。

# 阶段与复盘证据

- `phase` 由工作流动作推导。界定范围、定义清单、补齐与修订前置产物归规划。实施、验收、待发布各匹配对应阶段，归档、中断和未知动作取 null。
- `reasons` 按 `stage`、`repeated-bugfix`、`rework` 的顺序引用命中项。主技能按任务、技能与独立证据复用判断，不持久化调用状态。

- 技能的可选 `metadata.attach` 只含非空、不重复的 `stages` 数组和去除首尾空白后非空的 `when`。阶段取 planning、implementing、verifying、publishable。
- Git 项目归档 bugfix 时保存实际改动路径 `bugfixPaths`，排除流程文件。没有路径快照时按计划的明确文件归属核对。登记的单元 ID 可用于跨文件匹配。归档证据不参与验收摘要。
- 同一检查同一命令从有日志可核实的非零退出到新版通过时，回执及摘要记录 `rework: {from, to}`。后续成功沿用首个修复版本，下一次独立失败后修复才替换事件。动作按 `{id, from, to}` 提供证据。

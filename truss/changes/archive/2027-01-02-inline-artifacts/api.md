# CLI 契约

开发者和宿主以退出码、JSON 的 `ok` 和 `errors[].code/message/fix` 判断后续动作。

- `change scope <name> --add-dep plan.md:review.md` 为计划增加前置。用 `--remove-dep plan.md:review.md` 删除该关系。两项均可重复，可与命名模板的 `--include`、`--exclude` 组合。路径映射模板直接使用文件关系。返回最终 `dependencies`，重复添加不产生重复边。
- 仅调整活跃且未进入发布的变更。路径越界、循环和违反模板约束时整次拒绝，核对路径、依赖方向和必需项后重试。移除关系保留实际文件。
- Auto 使用 `change schema <name> --file <yaml>`，修订携带最近一次查询的 `--revision`。收到 `CONFLICT` 时重读定义并合并。查询和提交均返回带 `files` 的快照。
- `check --run` 和 `--receipt` 按当前输入记录证据。检查期间语义发生变化需重新验收。语法错误按 `change.md` 实际行列修复。

# 动态设计产物

收到 `define-schema` 时由宿主完成以下判断和提交。仅查询进度时报告缺口。交付范围已清楚就直接推进，影响业务承诺的歧义交给用户决定。

注册表汇总内置和项目级技能。`registry` 中同一类型有多个候选时，结合适用条件、模板、校验器、项目惯例与实际可用技能自主选择，把所选条目的 `source` 原样写入对应产物。不同实例可选不同来源。续做时核对已选快照。

1. 读 `change show <name>` 的目标、已确认决定和现有文件，结合 `truss context`、实际调用方与验收入口，找出实施或验证还缺什么信息。能引用现有契约就直接引用。只有交付者、评审者或后续任务会用到的内容才单列文件。需要跨批次安排任务时选 plan。
2. 从创建结果或 `truss change schema` 读取 `registry` 和 `constraints`。核对宿主实际可用技能，按 `when` 判断适用性。`required` 和命中规则的 `require` 按注册类型纳入。每条语义条件用原文作 `decisions` 的键，记录 `applies` 布尔值和 `reason`，包括判否依据。`paths` 由 CLI 随改动重判。
3. 为每项产物写唯一 ID、解决的问题 `reason` 和使用者 `consumer`。用 `type` 选注册类型，含 `{unit-id}` 的路径需给 `unit`。自定义文件直接写 `output`。`skill` 可建议宿主的其他技能。按实际输入用 `requires` 引用本次 ID，独立项可并行。示例用于服务需要压测基线的变更。

```yaml
artifacts:
  baseline: {output: benchmark.md, reason: 记录同数据量的延迟分位数, consumer: 性能评审者}
  query: {type: service-spec, unit: order-query, reason: 限定分页行为, consumer: 查询服务开发者}
  steps: {type: plan, requires: [baseline, query], reason: 排列改造和回归步骤, consumer: 实施者}
```

4. 把完整定义写入工作区外的临时 YAML。运行 `truss change schema <name> --file <文件>`，回读 `truss change show <name>`。按 `dependencies.batches` 补齐文件，核实内容、引用和验证结果。建议技能缺失时说明并自行完成。存在 `plan.md` 时按计划接续，否则按目标实施并取证。
5. 修订时从同一次 `change show` 复制 `artifacts` 和已有的 `decisions`，只用这两项作底稿。每个实例可沿用 `deps` 中的文件路径，或改用 `requires`、`after` 引用 ID。保留选定的 `source`、`unit` 和校验器绑定。按[修订方法](revision.md)核对下游。提交完整定义时加 `--revision <schemaRevision>`，版本仅绑定这两项输入。冲突时重读并合并，核对已有文件与发布登记，重跑验收。

# 从一个任务开始

在项目根目录运行 `pmcoder init`。普通修改可以直接运行 `pmcoder impact` 和 `pmcoder check --run`。跨会话跟踪或需要发布规范的工作按名称保存变更。

新项目默认设置 `schema: auto`。可以直接说“跟踪订单导出功能，包含下载接口，完成后验收”。Agent 先从[五种场景预设](custom-schema.md)中选择合适的模板，例如为订单导出选择 `feature` 并加入 `api`。需要个性化交付时，Agent 在 `define-schema` 阶段提交本次定义。

在终端运行 `pmcoder change schema` 可查看预设、技能产物和项目约束。下面以已有 `npm test` 的项目为例，显式选择 `default` 模板，跟踪搜索规则和实施计划。

```sh
pmcoder change create search --goal '搜索支持前后空格' --schema default
pmcoder change stage search --rule search.md
```

在返回的 draft 文件中写入目标规则。初始化提供的 `default` 要求在 `.pmcoder/changes/search/plan.md` 写入任务，例如 `- [ ] 1. 处理首尾空格并验证`。完成代码和测试后勾选任务。用 `pmcoder change show search` 查询依赖，用 `pmcoder context --change search` 核对设计。可在创建时用 `--schema <名称>` 选择[项目模板](custom-schema.md)，用 `--base main` 指定 Git 集成分支。

```sh
pmcoder change list
pmcoder change show search
pmcoder impact --change search
pmcoder check --change search --run
pmcoder change publish search
pmcoder context --source spec 搜索
pmcoder change show search
```

新会话可直接说“继续 search 的实现”。`pmcoder-apply` 依据任务和依赖接续，逐项实测后更新进度。需要完整交付时说“继续 search 并验收发布”。仅在完整交付或发布请求下执行上面的 `change publish`。

若结果有 unresolved 或检查未通过，根据返回的原因处理并复验。独立复核的记录方式见 [验收说明](pmcoder-workflow.md)。发布后规则出现在当前规范查询中，变更目录移到 `.pmcoder/changes/archive/`。

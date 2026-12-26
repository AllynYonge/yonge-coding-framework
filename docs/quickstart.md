# 从一个任务开始

在项目根目录运行 `pmcoder init`。普通修改可以直接运行 `pmcoder impact` 和 `pmcoder check --run`。持续跟踪的工作按名称保存。

已有 `npm test` 的项目可以用以下流程记录一次功能交付。

```sh
pmcoder task create search --goal '搜索支持前后空格'
pmcoder task stage search --spec search.md
```

在返回的 draft 文件中写入目标规则，完成代码及测试。用 `pmcoder context --task search` 核对设计。Git 项目需要对比集成分支时，在创建任务时指定 `--base main`。

```sh
pmcoder impact --task search
pmcoder check --task search --run
pmcoder check --task search
pmcoder task finish search
pmcoder context --source spec 搜索
pmcoder status search
```

若结果有 unresolved 或检查未通过，根据返回的原因处理并复验。独立复核的记录方式见 [验收说明](pmcoder-workflow.md)。任务结项后规则出现在当前规范查询中。

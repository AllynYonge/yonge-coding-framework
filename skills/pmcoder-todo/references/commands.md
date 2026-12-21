# 待办命令与文档

在项目根目录用 Node.js 24 运行 `node "<pmcoder-todo 目录>/scripts/todo.mjs" <命令>`。缺少依赖时执行 `npm install --no-package-lock --no-audit --no-fund --prefix "<pmcoder-todo 目录>/scripts"`。禁止安装的只读场景直接读取 Markdown。

| 命令 | 用途 |
|---|---|
| `list [--all] [--query 关键词] [--tag 标签] [--change 变更名]` | 默认查活跃项，`--all` 含归档。关键词在标识、标题、标签、正文和处理结果中做字面匹配。筛选条件同时生效。返回 `total` 与 `items` |
| `show <id>` | 在活跃和归档目录定位原文，返回 `item` 和正文 `body` |
| `add <id> --title 标题 [--body 正文] [--priority 优先级] [--tag 标签] [--change 变更名]` | 新建，自动填写本地日期 |
| `update <id> --rev 版本` | 追加要改的参数，支持 add 的全部字段。只传修改的字段，正文传合并后的全文 |
| `done <id> --rev 版本 --result 完成依据` | 记录完成结果并归档 |
| `cancel <id> --rev 版本 --result 取消原因` | 记录取消决定并归档 |
| `reopen <id> --rev 版本` | 恢复为活跃待办，保留上次处理结果 |

写入时 `--tag` 和 `--change` 可重复，按完整列表替换。传空字符串清空该列表或优先级。变更名以 `workspace.mjs list` 的活跃项为准。多条待办可以关联同一个变更。

修改前先 `show`，使用返回的 `item.rev`。成功返回 `ok: true` 与当前记录，退出码 0。失败退出码 1，查看 `step`、`completed` 和 `errors[].fix`。冲突或中断后重新读取，目标已达成则结束，内容有变化先合并。若只写入了 `resolution`，核对仍在活跃目录后用最新版本继续核销。

## 文件约定

`PMCODER_ROOT` 指向项目内的工作区子目录，默认 `openspec`。首次添加时创建 `todos/`。文件名 `<id>.md` 使用小写 kebab-case，归档时移入 `todos/archive/`。正文资料用项目根目录相对路径或稳定标识，便于移动后定位。

```markdown
---
title: 优化混合检索排序
created: 2026-12-20
tags: [检索, 体验]
priority: 高
changes: [search-ranking]
---

搜索完整函数名时，精确匹配的文档应优先展示。
```

只有 `title` 和 `created` 必填。活跃目录中的 `status` 为 `open`，`activeChanges` 由关联变更目录实时计算。归档项读取最近一次 `resolution.status`（`done` 或 `cancelled`）和 `resolution.result`。列表、状态和版本随读取生成。

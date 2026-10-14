---
name: first-time-setup
description: pmcoder-poc 的首次设置流程
---

# 首次设置

## 触发情况

| 情况 | 处理 |
|------|------|
| 第一次保存验证，`library info` 输出的 `config` 为 `null` | 流程 A：完整设置 |
| 用户要换验证库位置 | 流程 B：只改 `library_dir` |

只有保存验证会被阻断，直到设置完成。搜索验证库、写卡、执行实验不需要配置。

## 流程 A：完整设置

### A1 确认验证库位置

用提问工具一次问完：

**Q1 验证库放在哪里？**

- 默认位置（推荐）— `~/.yonge/.yonge-skills/.pmcoder-poc/library`，本机所有项目共用
- 自定义位置 — 用户给出绝对路径，如同步盘或团队共享目录，换电脑时可以带走

**Q2 配置保存位置**

- 用户级（推荐）— `~/.yonge/.yonge-skills/.pmcoder-poc/EXTEND.md`，所有项目共用同一个验证库
- 项目级 — `<cwd>/.yonge/.yonge-skills/.pmcoder-poc/EXTEND.md`，只对当前项目生效

### A2 写入 EXTEND.md

选默认位置时不写 `library_dir`，以后默认值调整时能跟着更新：

```yaml
---
version: 1
library_dir: <用户给出的路径，选默认位置时删掉这一行>
---

由 pmcoder-poc 首次设置生成。字段说明见技能的 references/config/preferences-schema.md。
```

写完后运行 `uv run poc/runner.py library info`，确认 `library` 是用户选的位置、`library_source` 指向刚写的 EXTEND.md（选默认位置时为「内置默认值」，`config` 不再为 `null`）。

### A3 确认并继续

告诉用户：配置写在哪个文件、验证库在哪里、以后怎么换位置（见流程 B）。然后继续保存验证。

## 流程 B：只改 `library_dir`

1. 运行 `uv run poc/runner.py library info`，告诉用户当前位置和已有存档数量
2. 有存档时运行 `uv run poc/runner.py library migrate --to <新位置>`，把存档移过去；`left_in_old` 不为空时告诉用户旧位置还剩哪些文件
3. 修改命中的 EXTEND.md，只改 `library_dir` 这一个字段，其它内容（包括注释和正文）保持原样；没有 EXTEND.md 时按 A2 写入
4. 再运行一次 `library info`，确认新位置已经生效

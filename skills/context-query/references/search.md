# 按问题检索

在已配置目录的 Markdown 文档里同时做关键词检索和向量检索，返回按相关度排序的正文片段。范围是主题或自然语言问题、不能直接对应到文件路径时使用。

## 配置

检索目录与向量模型来自 EXTEND.md，加载规则见 `SKILL.md` 的步骤 0，字段见 [config/preferences-schema.md](config/preferences-schema.md)。

索引位于 `<项目根目录>/.yonge/.yonge-skills/.context-query/index.db`，每次检索前自动按文件哈希增量更新，只给变化的片段重新生成向量；更换模型后全部重新生成。以 `.` 开头的文件和目录不索引。

## 命令

脚本位于本技能目录的 `scripts/` 下，用 `uv run` 执行，首次运行会自动安装依赖；读取配置需要 `bun` 或 Node 24 及以上版本。找不到时先安装（`brew install uv`、`brew install bun`）。

```bash
uv run <本技能目录>/scripts/search.py "{问题}" \
  [--path {已配置目录或其子目录、文件}] \
  [--filter {key=value | key~=value}] \
  [--mode {hybrid|keyword}] \
  [--max-results {N，默认 10}] \
  [--root {项目根目录，默认当前目录}]
```

- 问题原样传入，保留否定、条件、时间等限定，供向量检索理解语义；关键词检索由脚本自动切词。
- `--filter` 匹配 frontmatter，可重复，多个条件同时满足。`key=value` 精确匹配；`key~=value` 对字符串做子串匹配，对列表做元素匹配。
- `--mode keyword` 不调用向量服务，适合查明确的术语、标识或文件名。

## 结果

输出 JSON。`ok` 为 true 时，`results[]` 每项包含 `path`、`heading_path`、`start_line`/`end_line`（含 frontmatter 在内的原文行号）、`matched_by`（`keyword`、`dense` 或两路都命中的 `both`）、`similarity`、`meta`（frontmatter）、`snippet`（原文片段）。`index` 给出本次的文件数、更新数、删除数、新生成向量数和过滤后在范围内的文件数。`config` 给出生效的配置文件、检索目录、向量模型与服务地址；`config.warnings` 不为空时转告用户。

片段缺少指代、条件或因果时，按 `path` 和行号用 Read 读取前后原文，不要打开整份文档。

`ok` 为 false 时，脚本以退出码 1 结束，输出 `stage`（`config`、`scope`、`embed`）、`error`、`completed`、`hint`，按 `hint` 调整后重试。`stage` 为 `config` 且没有找到 EXTEND.md 或 `directories` 为空时，按 [config/first-time-setup.md](config/first-time-setup.md) 设置。向量服务不可用时，可以显式改用 `--mode keyword`，并在返回摘要里说明本次只做了关键词检索。

## 多轮检索

先检索一次，判断片段能否直接回答调用方的问题。不够时，把缺口改写成更小、更具体的问题再检索，保留已有证据；不要只重复原问题或加大结果数。某一轮没有带来新的相关片段时停止，返回已有证据并列出缺口。

## 证据纪律

- 片段只是检索信号。路径、标题命中、相似度和 `both` 都不能代替事实证据；核心结论必须由片段原文或读取到的原文直接支撑。
- 引用保留实际返回的 `path`、`heading_path` 和行号，不猜测。
- 检索失败、结果为空或范围不足，只说明「已检索范围内没有可引用的内容」，不等于项目里没有相关信息。

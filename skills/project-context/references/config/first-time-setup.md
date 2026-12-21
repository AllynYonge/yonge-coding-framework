---
name: first-time-setup
description: project-context 的首次设置流程
---

# 首次设置

## 触发情况

| 情况 | 处理 |
|------|------|
| 没有 EXTEND.md（检索报 `stage: config`，`error` 为没有找到 EXTEND.md） | 流程 A：完整设置 |
| 有 EXTEND.md，但 `directories` 为空 | 流程 B：只补问该字段 |
| 用户要求调整检索目录或向量模型 | 读取命中的 EXTEND.md，只改相关字段，然后执行 A4、A5 |

按问题检索会一直被阻断，直到设置完成。按路径读取不受影响。不要先问内容或任务细节。

## 流程 A：完整设置

### A1 检查运行环境

```bash
uv --version
bun --version
curl -s http://127.0.0.1:11434/api/tags
```

- 找不到 `uv`：运行 `brew install uv`。
- 找不到 `bun`：运行 `brew install bun`（已有 Node 24 及以上版本时也可以不装）。
- Ollama 没有安装：运行 `brew install ollama`。
- Ollama 没有运行（请求被拒绝）：运行 `ollama serve`，或启动 Ollama 应用。
- 返回的模型列表里没有要用的模型：运行 `ollama pull qllama/bge-m3:q4_k_m`。

能用命令完成的直接执行，并在回复里说明执行了什么。本技能不涉及密钥。

### A2 收集偏好

先列出项目顶层目录和 `$ROOT/specs/` 下的子目录，结合每个目录里的 Markdown 文件数，按下面的标准整理候选目录：

- 适合加入：内容是成文的 Markdown，调用方会按主题或问题来查找，例如知识库、主规范、架构文档、项目外的设计文档目录。
- 收益较小：调用方总能按明确标识精确定位的内容，例如进行中的变更 `$ROOT/changes/`，按来源表路径读取就够了。
- 不能整体加入：含依赖、构建产物或第三方文档的目录。脚本会递归索引目录下所有 `.md` 文件，只跳过以 `.` 开头的文件和目录，`node_modules/` 里的文档也会被索引。这类情况改为配置更具体的子目录。

用提问工具一次问完：

**Q1 检索目录**（多选）

- 列出候选目录，把适合加入的标为推荐。`$ROOT/specs/knowledge`（存在时）默认推荐，配置中写实际的项目相对路径
- 用户可以补充项目外的目录路径

**Q2 保存位置**

- 项目级（推荐）— `<cwd>/.yonge/.yonge-skills/.project-context/EXTEND.md`，检索目录随项目走，可以提交到仓库
- 用户级 — `~/.yonge/.yonge-skills/.project-context/EXTEND.md`，所有项目共用同一组目录；相对路径按各项目根目录解析，目录在某个项目里不存在时检索会报错

向量模型、服务地址、相似度阈值使用默认值，不在首次设置里问。

### A3 写入 EXTEND.md

只写用户回答过的字段：

```yaml
---
version: 1
directories:
  - {{用户选择的目录}}
---

由 project-context 首次设置生成。字段说明见技能的 references/config/preferences-schema.md。
```

### A4 验证

用新目录中某份文档的主题做一次混合检索（hybrid）：

```bash
uv run <本技能目录>/scripts/search.py "{新目录中某份文档的主题}" --max-results 3
```

检查以下几点：

- `ok` 为 true，`config.source` 指向刚写的 EXTEND.md，`config.warnings` 为空。
- `index.files` 与配置目录中应被索引的 Markdown 文件总数一致。
- 首次运行时 `index.embedded` 大于 0。

首次运行要给全部片段生成向量，目录较大时耗时较长；之后只处理变化的文件。`ok` 为 false 时按输出中的 `hint` 处理。

### A5 确认并继续

告诉用户：配置写在哪个文件、生效的检索目录、验证结果、以后怎么改（编辑 EXTEND.md）。然后继续原来的任务，不要让用户把需求重新说一遍。

## 流程 B：只补问缺失字段

1. 只问 Q1 检索目录，选项同 A2
2. 读取现有 EXTEND.md，只改 `directories`，其它内容（包括注释和正文）保持原样
3. 执行 A4 验证，然后继续原任务

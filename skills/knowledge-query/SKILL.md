---
name: knowledge-query
description: 查询 openspec/specs/knowledge/ 下的知识文档库（工程知识与业务知识），支持按知识类型/标签/组件/框架过滤和全文搜索。当编码任务涉及已有组件或库，或需求与方案设计涉及已有业务领域时，应主动搜索知识库确认是否有相关记录。触发词：查知识、搜knowledge、有没有关于X的经验、找经验、查文档。即使用户没有明确要求查询，只要当前任务涉及的组件/库/模式或业务领域可能在知识库中有记录，也应主动使用本技能先查一遍。
---

# knowledge-query

本技能是只读的——只搜索和呈现，不修改任何文件。

## 何时使用

两种触发场景：

1. **用户主动查询**：用户说"查知识"、"有没有关于 X 的经验"、"搜一下 knowledge"
2. **任务自动触发**：编码任务涉及特定组件/库/框架时，在动手写代码前查已知陷阱或最佳实践；需求与方案设计涉及已有业务领域时，在出题前查业务背景、外部规则与决策原因。这能避免重复踩坑、重复问用户。

## 流程

### Step 1：构造搜索

根据用户意图或当前编码上下文，确定搜索维度：

```bash
python .claude/skills/knowledge-query/scripts/search-yaml.py --dir openspec/specs/knowledge \
  [--filter domain={engineering|business}] \
  [--filter tags~={标签}] \
  [--filter component~={名称}] \
  [--filter framework~={库名}] \
  [--filter language~={语言}] \
  [--filter status=active] \
  [--query "{关键词}"] \
  [--json]
```

常用过滤维度：
- `domain`: engineering（工程知识）, business（业务知识）
- `tags`: pitfall, best-practice, pattern, library, technique, term, constraint, rationale
- `component`: 模块/组件名
- `language`: typescript, python, ...
- `framework`: vue, prisma, ...
- `status`: active（默认只查活跃文档）, superseded

多维度组合时用 AND 逻辑。不确定精确词时用 `--query` 全文搜索。

### Step 2：通用性记忆检索

搜索完成后，扫描项目级 `MEMORY.md` 索引文件中的记忆条目：
- 根据索引内容，判断是否存在与用户意图相关的记忆条目；若存在，则读取 memory 目录下对应的详情文件；
- 若同一主题的记忆条目累计达到 3 个及以上，推荐用户考虑使用 knowledge-deposit 技能将其归档为正式知识文档，归档完成后可删除相关记忆条目；
- 若单条记忆内容过于复杂，超出记忆条目的承载能力，同样建议用户进行上述归档操作。

### Step 3：呈现结果

**有结果时**：
- 读取匹配文档全文
- 提炼要点，突出与当前任务相关的部分
- 如果文档 `created` 日期较早且涉及具体代码路径，提醒用户验证代码是否仍如文档所述

**无结果时**：
- 如实告知目前无相关知识文档
- 如果是任务自动触发的场景，说明"知识库中无相关记录，正常继续"即可

---

## 注意事项

- 知识文档可能过时。文档记录的是写入时的状态，代码可能已经变了。涉及具体文件路径或 API 时，建议验证。
- 搜索无结果不等于"没有经验"——可能只是还没沉淀。可以建议用户在 memory 里留个记录。
- 本技能只读。需要新建/更新知识文档时，切换到 knowledge-deposit。

---

本技能只负责搜索和呈现已有知识。写入操作使用 knowledge-deposit 技能。

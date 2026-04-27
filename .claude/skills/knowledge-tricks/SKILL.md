---
name: knowledge-tricks
description: 把"要做这类事，正确做法是这样"的可复用编程模式/库用法/技术技巧整理成处方性参考库。三种类型：pattern（设计模式、编程惯用法）、library（某个库/框架的用法和坑）、technique（具体操作技巧/命令配方）。触发场景：用户说"记录一个技巧"、"这个用法值得记"、"tricks"、"记录库用法"，或发现值得沉淀的技巧时主动推送。
---

# knowledge-tricks

knowledge-tricks 是面向问题的**处方性参考库**，回答一个问题：**要做 X，经过验证的正确做法是什么？**不需要触发事件，任何时候发现值得沉淀的模式或用法都可以直接写。

典型内容：

- 某个设计模式在这个项目里的标准写法
- 某个库 / 框架的核心 API 用法 + 已知坑
- 某类操作（调试、部署、数据处理……）的命令配方

产出写入 `openspec/specs/knowledge/`，文件命名 `YYYY-MM-DD-trick-{slug}.md`，frontmatter 带 `doc_type: trick`。

---

## 三种文档类型

每条技巧文档归属下面三类之一，在 frontmatter 的 `type` 字段标注：

| 类型 | 适用情境 | 示例 |
|---|---|---|
| `pattern` | 设计模式、架构模式、编程惯用法 | "用 Repository 模式隔离数据访问层" |
| `library` | 某个库/框架的用法、配置方式、常见坑 | "Prisma 事务的正确写法" |
| `technique` | 具体操作技巧、工具用法、命令配方 | "git bisect 定位引入 bug 的提交" |

---

## 文档格式

技巧文档的 frontmatter、正文模板和长示例见 `references/template.md`。规则：

- `type` 只允许 `pattern` / `library` / `technique`
- 示例优先用项目里的真实代码或命令
- `何时不适用`、`已知坑`、`相关文档` 是可选节，用户说"没什么"就省略

---

## 工作流阶段

### Phase 1：识别类型（和用户对话）

用**最多两个问题**确认核心信息：

1. "这是关于模式 / 结构、某个库 / 框架的用法，还是操作技巧 / 命令？" → 确定 `type`
2. "一句话说：遇到什么情况时会用到它？" → 确定 `topic`

用户描述已经够清楚就跳过问题直接进 Phase 1.5。

### Phase 1.5：查重叠与意图分流（必做）

- 用户话里含"改 / 更新 / 修订 / 补充 / 某条 trick"或明确指向某份旧文档 → 直接走**更新已有条目**路径
- 否则用搜索工具 `--query` 查一遍 `topic`，命中语义相近的旧文档时把候选列给用户，让用户选：更新 / supersede / 确实不同主题

**更新已有条目的流程**：读取旧文档 → 和用户对齐要改哪几节 → 跳过 Phase 2 完整代码调查（但被改的节涉及的代码要重读确认未失效） → 起草 diff 给用户 review → 写回原文件，补 `updated: YYYY-MM-DD`。

### Phase 2：代码调查（必做，不可跳过）

技巧是通过代码体现的——**用户不贴代码不等于不需要看代码**。AI 必须主动调查代码仓，找到技巧的实际落点。

1. **根据 topic 和 type 搜索代码仓**：
   - Grep 关键词（函数名、类名、库导入、模式特征）
   - 搜索相关文件（按文件名、目录结构、import 路径）

2. **读取关键文件**：
   - `library` 类：找到库的 import 语句和调用处
   - `pattern` 类：找到模式的结构性代码（接口定义、类继承、组合关系）
   - `technique` 类：找到操作步骤对应的脚本或配置

3. **产出**：
   - 记下找到的文件路径和关键代码片段，作为后续起草的事实基础
   - 代码仓里完全找不到相关代码就在 Phase 3 起草时说明"本技巧暂无项目内代码实例"

补充：
- 用户附带了文件 → 仍然要搜一遍代码仓，确认有没有其他使用点
- 找到的代码和用户描述矛盾 → 主动跟用户确认

### Phase 3：提炼要点（一次一个问题）

结合 Phase 2 找到的代码来提问和补充：

1. "标准做法是什么？"——代码调查已看到实现的，直接展示理解请用户确认
2. "为什么这样做有效？有什么原理吗？"
3. "有什么反例——什么情况下不该用它？"（可选）
4. "有没有踩过坑，或者有什么要注意的？"（可选，library 类重点问）
5. "有代码片段或命令示例吗？"（Phase 2 已找到实际代码就跳过此问）

### Phase 4：确认内容（AI 起草，用户 review）

- AI 根据对话 + Phase 2 代码调查结果起草完整文档
- 示例代码优先用 Phase 2 找到的真实项目代码（可精简）
- 一次性展示给用户 review
- 用户确认后写入文件；有修改就按用户意见调整再写

### Phase 5：归档

- 新建路径：文件写入 `openspec/specs/knowledge/`，命名 `YYYY-MM-DD-trick-{slug}.md`，frontmatter 顶部带 `doc_type: trick`
- 更新路径：写回 Phase 1.5 定位到的原文件，frontmatter 补 `updated: YYYY-MM-DD`
- supersede 路径：旧文件加 `status: superseded` + `superseded-by: {新文件名}`
- 写完后报告完整文件路径

### Phase 6：可发现性检查

写完后检查项目 `CLAUDE.md` 里是否有指引 AI 查阅 `openspec/specs/knowledge/` 沉淀目录的说明。**没有就提示用户是否要加一行**——别自作主张改文件，只提示，由用户决定。

---

## 搜索工具

```bash
# 按类型 + 框架筛选
python .claude/skills/knowledge-tricks/scripts/search-yaml.py --dir openspec/specs/knowledge --filter doc_type=trick --filter type=library --filter framework~={库名}

# 按技术栈浏览
python .claude/skills/knowledge-tricks/scripts/search-yaml.py --dir openspec/specs/knowledge --filter doc_type=trick --filter language=typescript --filter status=active

# 归档后查重叠
python .claude/skills/knowledge-tricks/scripts/search-yaml.py --dir openspec/specs/knowledge --filter doc_type=trick --query "{关键词}" --json
```

---

## 守护规则

1. **只归档已验证的做法**——"也许应该这样做"不归档；文档内容必须是用户或 AI 确认过有效的
2. **必须调查代码仓**——Phase 2 代码调查不可跳过。示例代码优先用项目真实代码
3. **不替用户写原理**——用户说不清楚"为什么有效"的写"原理待补充"，不要 AI 编造
4. **示例优先于描述**——能用代码说清楚的就用代码
5. **只认自己的 doc_type**——只读写 `doc_type: trick` 的文档

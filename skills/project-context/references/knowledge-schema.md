# 知识文档结构

`openspec/specs/knowledge/` 下知识文档的 frontmatter 与正文结构。沉淀时按本文件填写，读取时按这里的字段做 `--filter` 过滤。

## Frontmatter

```yaml
---
doc_type: knowledge
title: "简洁标题"
domain: engineering         # engineering（工程知识）| business（业务知识）
tags: []                    # pitfall | best-practice | pattern | library | technique | term | constraint | rationale | 自定义
component: []               # 涉及的组件/模块名
language: ""                # 仅工程知识填写：typescript | python | ...
framework: []               # 仅工程知识填写：vue | prisma | ...
status: active              # active | superseded
created: YYYY-MM-DD
updated: YYYY-MM-DD         # 更新时添加
superseded-by: ""           # supersede 时填写新文件名
---
```

**标签含义**：

| 标签 | 含义 | 示例 |
|------|------|------|
| `pitfall` | 踩过的坑、调试记录 | 配置陷阱、集成失败 |
| `best-practice` | 最佳实践、架构决策 | "以后默认这样做" |
| `pattern` | 设计模式、编程惯用法 | Repository 模式 |
| `library` | 库/框架用法与常见坑 | Prisma 事务写法 |
| `technique` | 操作技巧、命令配方 | git bisect 定位 bug |
| `term` | 业务术语及其在本项目中的确切含义 | "结算周期"在本项目指自然月 |
| `constraint` | 平台规则、监管要求、客户约束等外部限制 | 平台规定退款超过 7 天须走仲裁 |
| `rationale` | 业务决策的原因 | 为什么只支持企业账号注册 |

标签与 `domain` 相互独立，`pitfall`、`best-practice` 等标签业务知识同样可用。一条文档可携带多个标签（如 `[library, pitfall]`、`[constraint, pitfall]`）。

## 正文结构

```markdown
## 背景
[什么情境下会遇到 / 为什么需要这个知识]

## 要点
[核心结论 / 正确做法 / 关键发现]

## 示例
[代码片段、操作步骤或业务实例，优先使用项目中的真实内容。无则省略此节。]

## 脚本方案
[完整可运行的脚本实现。无则省略此节。]
格式：运行环境 + 依赖 + 用法示例 + 自包含脚本

## 踩坑记录
[什么不起作用 / 常见误区，无则标注"待补充"]

## 适用边界
[什么情况下不该用 / 反例，无则标注"待补充"]
```

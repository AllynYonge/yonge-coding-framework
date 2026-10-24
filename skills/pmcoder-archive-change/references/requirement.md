# {{module}} — 需求与实现规范

## 变更历史

<!-- 每次同步时追加一条记录，记录来源变更和日期 -->

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| {{date}} | [{{change-name}}]({{proposal-path}}) | {{本次整合的内容概要}} |

## 模块概要

<!-- 1-2 段概要：该功能模块做什么、解决什么问题（从 proposal.md 提取） -->

{{requirement-summary}}

---

## {{unit-id-1}}

<!-- 功能清单取自 proposal.md（第五章 5.1 中映射到本单元的能力），关键业务规则取自 proposal.md 中本单元引用的 CAP-x/BR-xx；「来源」列指向引入该功能的变更中的 spec.md（增量规范即该次变更的改动范围），完整规范见「主规范」 -->

**概述**：{{one-line-summary}}

**主规范**：[units/{{unit-id}}/spec.md](units/{{unit-id}}/spec.md)

**核心功能**：

| 变更类型 | 功能名称 | 功能摘要 | 关键业务规则 | 优先级 | 来源 |
|----------|----------|----------|--------------|:------:|------|
| {{type}} | {{name}} | {{summary}} | {{规则要点，多条用无序列表样式展示}} | {{priority}} | [changes/archive/{{target-name}}/specs/{{unit-id}}/spec.md]({{spec-path}}) |

---

## {{unit-id-2}}

<!-- 重复上述结构，每个功能实现单元一个章节 -->
<!-- 章节 ID 使用实现单元 ID 作为锚点，供 feature-index.md 链接 -->

{{...}}



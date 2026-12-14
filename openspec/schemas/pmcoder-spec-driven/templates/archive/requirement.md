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

<!-- 功能清单取自 proposal.md 5.1 中本单元的变更说明，每条一行；关键业务规则取自本单元变更单元规范引用的 CAP-x/BR-xx（无单元规范的 tasks 单元取 proposal.md 对应能力规则），每条规则归到引用它的步骤所对应的功能行，找不到规则的行填「—」，不编造；已有单元主规范时「来源」指向变更 spec.md，无单元主规范时「主规范」写「无（按任务直接交付）」、「来源」指向归档 proposal.md -->

**概述**：{{one-line-summary}}

**主规范**：[units/{{unit-id}}/spec.md](units/{{unit-id}}/spec.md)

**核心功能**：

| 变更类型 | 功能名称 | 功能摘要 | 关键业务规则 | 优先级 | 来源 |
|----------|----------|----------|--------------|:------:|------|
| {{type}} | {{name}} | {{summary}} | {{规则要点，多条用 <ul><li> 写在单元格内}} | {{priority}} | [../../../changes/archive/{{target-name}}/specs/{{unit-id}}/spec.md](../../../changes/archive/{{target-name}}/specs/{{unit-id}}/spec.md) |

---

## {{unit-id-2}}

<!-- 重复上述结构，每个功能实现单元一个章节 -->
<!-- 章节 ID 使用实现单元 ID 作为锚点，供 feature-index.md 链接 -->

{{...}}



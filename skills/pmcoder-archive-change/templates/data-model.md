# {{module}} — 数据模型规范

<!-- 整合变更目录下 data-model.md 中该模块使用的实体定义到此文件 -->
<!-- 此文件描述模块的当前全貌，每次同步时补充缺失或更新变更的部分 -->
<!-- 章节与变更目录 data-model.md 一一对应（由 pmcoder-write-datamodel 产出），按章节完整搬入，不删减栏位 -->

## 实体关系

<!-- 沿用来源的 Mermaid erDiagram -->

```mermaid
{{er-diagram}}
```

## 实体定义

### {{entity-1}}（{{中文名}}）

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|------|------|------|--------|------|
| {{field}} | {{type}} | {{constraints}} | {{default 或 —}} | {{description，含关联规则 FEAT-x/BR-xx}} |

**索引：**

| 索引名 | 字段 | 类型 | 用途 |
|--------|------|------|------|
| {{index-name}} | {{fields}} | {{PRIMARY KEY/UNIQUE/INDEX}} | {{purpose}} |

**业务约束：**

- {{constraint}}

**运行时派生字段（不入库）：**

<!-- 来源没有运行时派生字段时删除本小节 -->

| 字段 | 来源 | 说明 |
|------|------|------|
| {{field}} | {{source}} | {{description}} |

### {{entity-2}}（{{中文名}}）

{{...}}

## 枚举定义

### {{enum-name}}（{{所属字段，或「运行时派生，不入库」}}）

| 值 | 含义 |
|----|------|
| {{value}} | {{meaning}} |

**状态流转 / 派生规则：**

<!-- 来源给出的状态流转或派生规则（如「存在失效片段即为部分失效、阻止导出」），没有时删除本小节 -->

{{transitions-or-derivation}}

## 关系约束与级联规则

- {{foreign-key / cascade rule}}

## 设计决策

<!-- 取自来源「设计决策说明」 -->

- {{decision}}

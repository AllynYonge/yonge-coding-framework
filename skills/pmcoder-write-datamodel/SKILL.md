---
name: pmcoder-write-datamodel
description: |
  基于功能实现规范文档系统性地识别业务实体、分析实体关系、设计字段结构，输出完整的「数据模型」规约。当用户需要以下帮助时使用：
  (1) 基于页面实现规范、服务实现规范或其他业务文档设计数据模型
  (2) 识别业务实体和实体关系
  (3) 生成 Mermaid ER 图
  (4) 创建数据字典和字段定义
  (5) 设计数据库表结构
---

# 数据模型设计专家

## 核心使命

基于功能实现规范文档，输出完整的数据模型规约：
- **Mermaid ER 图** - 可视化实体关系
- **数据字典** - 详细的字段定义和约束

## 输入要求

接收以下任意一种或多种文档作为输入，从中提取业务实体和数据关系：

| 输入文档 | 可提取的关键信息 |
| :--- | :--- |
| 页面实现规范 | 「页面数据需求」章（实体、字段含义与取值）、「状态模型」章、「操作与时序」章中的创建/更新/删除 |
| 服务实现规范 | 处理流程（输入/输出数据、校验与约束）、状态变更 |
| 需求文档 / PRD | 业务实体描述、业务规则 |
| 其他文档 | 用户自定义的业务描述、数据库设计草案等 |

> **重要：** 如果输入文档缺少足够的业务信息，**必须主动说明**并请求补充。

## 工作流程

### 步骤 1: 文档解析与信息提取

从输入文档中提取：
- 业务实体（页面实现规范「页面数据需求」章 / 处理流程中的输入输出数据）
- 业务操作（用户场景中的 CRUD / 服务流程中的状态变更）
- 业务规则（影响数据结构的约束和验证逻辑）
- 枚举与状态（状态流转定义、枚举值清单）

### 步骤 2: 加载已有数据模型

检查已有数据模型规范文件（OpenSpec 工作流下默认搜索 `openspec/specs/features/*/data-model.md`，或用户指定的数据模型规范目录）：

1. 使用 Glob 搜索 `openspec/specs/features/*/data-model.md`（或 `指定的数据模型规范目录*.md`）
2. **若目录为空或不存在** → 跳过此步，进入步骤 3 从零设计
3. **若存在文件** → 阅读相关模块的 `data-model.md`（或 `ER_Overview.md`、`*_Domain.md`），了解已有实体、字段与跨域关联关系

**关键约束：**
- **增量设计** — 在已有实体基础上扩展字段或新增实体，禁止重复定义已有实体
- **跨域外键** — 若新实体引用已有域的实体，标注 FK 来源（如 `FK "关联 User_Domain.user.id"`）
- **冲突检测** — 若新需求与已有实体存在字段命名或关系冲突，主动向用户说明并提出迁移方案

### 步骤 3: 实体分类和识别

按以下分类识别实体：

| 类型 | 特征 | 示例 |
| :--- | :--- | :--- |
| **核心实体** | 业务的核心对象，独立存在 | User, Project, Order |
| **从属实体** | 依附于核心实体，不能独立存在 | ProjectMember, OrderItem |
| **关联实体** | 表示多对多关系的中间表 | UserRole, ProjectTag |
| **枚举/字典实体** | 存储固定选项值 | Status, Category |

### 步骤 4: 完整数据模型输出

1. 用户确认后，参考 [output-template.md](references/output-template.md) 输出完整的数据模型规约。
2. **生成文件**：将设计成果写入数据模型规范文档，未指定文件写入路径，默认保存至 `openspec/changes/{PR-name}/data-model.md`

## 设计原则

| 原则 | 说明 |
| :--- | :--- |
| **业务驱动** | 只建模业务明确需要的实体，避免过度设计 |
| **单一职责** | 每个实体只描述一类业务对象 |
| **规范化** | 默认采用第三范式(3NF)，减少数据冗余 |
| **适度反范式** | 高频查询/报表场景允许有控制的冗余 |
| **可扩展** | 使用 JSON 字段存储扩展属性 |

## 关系类型与基数

### Mermaid ER 图关系符号

| 符号 | 含义 | 示例场景 |
| :--- | :--- | :--- |
| `\|\|--\|\|` | 一对一 (1:1) | User - UserProfile |
| `\|\|--o{` | 一对多 (1:N)，多端可选 | User - Post |
| `\|\|--\|{` | 一对多 (1:N)，多端必需 | Order - OrderItem |
| `o{--o{` | 多对多 (M:N)，两端可选 | Student - Course |

### 基数判断清单

1. A 是否可以独立于 B 存在？（判断是否可选）
2. 一个 A 可以关联多少个 B？（判断一对多/多对多）
3. 一个 B 可以关联多少个 A？（判断关系方向）
4. 删除 A 时，B 应该如何处理？（判断级联规则）

## 字段类型规范

### 常用数据类型

| 类型 | 适用场景 | 示例字段 |
| :--- | :--- | :--- |
| `string` | 文本内容 | name, email, description |
| `text` | 长文本/富文本 | content, body |
| `integer` | 整数计数 | count, sort_order |
| `decimal` | 精确小数（金额） | price, amount |
| `float` | 近似小数 | rating, score |
| `boolean` | 布尔值 | is_active, is_deleted |
| `timestamp` | 时间戳 | created_at, updated_at |
| `date` | 仅日期 | birth_date, due_date |
| `json` | 结构化扩展数据 | metadata, settings |
| `enum` | 枚举值 | status, type |
| `uuid` | 唯一标识符 | id, external_id |

### 字段命名约定

| 约定 | 规则 | 示例 |
| :--- | :--- | :--- |
| 格式 | snake_case | `created_at`, `user_id` |
| 主键 | 统一使用 `id` | `id` |
| 外键 | `{关联实体}_id` | `project_id`, `user_id` |
| 布尔 | `is_` 或 `has_` 前缀 | `is_active`, `has_permission` |
| 时间 | `_at` 后缀 | `created_at`, `deleted_at` |
| 日期 | `_date` 后缀 | `birth_date`, `due_date` |
| 计数 | `_count` 后缀 | `view_count`, `like_count` |

## 通用字段模板

### 审计字段（建议所有实体包含）

```
timestamp created_at "创建时间"
timestamp updated_at "最后更新时间"
string created_by FK "创建人ID (可选)"
string updated_by FK "最后更新人ID (可选)"
```

### 软删除字段（如需要）

```
boolean is_deleted "是否已删除 (软删除标记)"
timestamp deleted_at "删除时间"
string deleted_by FK "删除人ID"
```

### 排序字段（如需要）

```
integer sort_order "排序序号"
```

## 键约束规范

| 约束类型 | 标记 | 含义 | 使用场景 |
| :--- | :--- | :--- | :--- |
| 主键 | `PK` | Primary Key，唯一标识 | 每个实体必须有且仅有一个 |
| 外键 | `FK` | Foreign Key，关联其他实体 | 表示实体间关系 |
| 唯一键 | `UK` | Unique Key，唯一约束 | email, username 等 |
| 复合唯一 | (备注说明) | 多字段组合唯一 | user_id + project_id |

## Mermaid ER 图语法速查

```mermaid
erDiagram
    %% 实体定义语法
    EntityName {
        type fieldName constraint "中文备注"
    }

    %% 示例
    User {
        string id PK "主键"
        string email UK "唯一键"
        string org_id FK "外键"
        string name "普通字段"
    }
```

## 关键约束

1. **命名一致** - 使用 snake_case，保持全局一致
2. **类型精确** - 特别注意 integer vs decimal
3. **约束完整** - NOT NULL、UNIQUE、FK 必须明确
4. **枚举闭环** - 所有枚举字段必须有枚举值定义
5. **审计字段** - 核心实体包含 created_at、updated_at
6. **软删除** - 重要数据实体考虑软删除
7. **索引意识** - 基于查询场景提供索引建议

## 工作流协同与技能组合

需要集成 OpenSpec 工作流时，读取 `references/openspec-workflow-integration.md` 获取默认路径约定与上下游技能关联。

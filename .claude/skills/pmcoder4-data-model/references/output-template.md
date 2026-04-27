# 数据模型输出模板

## 文档结构

````markdown
---
# 数据模型规约

## 文档信息
- **生成日期：** [YYYY-MM-DD]
- **基于 UXD 版本：** [版本号]
- **实体总数：** [N] 个

---

## 1. ER 关系图 (Mermaid)

```mermaid
erDiagram
    %% ===== 关系定义 =====
    User ||--|{ Project : "拥有"
    User ||--o{ ProjectMember : "参与"
    Project ||--|{ ProjectMember : "包含成员"
    Project ||--|{ Document : "包含"

    %% ===== 实体定义 =====

    User {
        string id PK "用户ID (主键, UUID)"
        string email UK "电子邮箱 (唯一键, 用于登录)"
        string password_hash "密码哈希值 (加密存储)"
        string name "用户昵称或姓名"
        string avatar_url "头像URL"
        enum role "用户角色 (ADMIN, MEMBER, GUEST)"
        enum status "账户状态 (ACTIVE, INACTIVE, BANNED)"
        timestamp last_login_at "最后登录时间"
        timestamp created_at "账户创建时间"
        timestamp updated_at "账户更新时间"
    }

    Project {
        string id PK "项目ID (主键, UUID)"
        string user_id FK "项目所有者ID (外键, 关联User)"
        string name "项目名称 (必填, max:50)"
        text description "项目描述 (可选, max:500)"
        enum status "项目状态 (PENDING, IN_PROGRESS, COMPLETED, ARCHIVED)"
        json settings "项目配置 (扩展字段)"
        timestamp created_at "项目创建时间"
        timestamp updated_at "项目最后更新时间"
        boolean is_deleted "软删除标记"
        timestamp deleted_at "删除时间"
    }
```

---

## 2. 数据字典

### 2.1 User（用户）

**实体描述：** 存储系统用户的基本信息和认证凭据。

| 字段名 | 类型 | 约束 | 默认值 | 描述 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | string (UUID) | PK | auto | 用户唯一标识 |
| `email` | string (255) | UK, NOT NULL | - | 电子邮箱，用于登录 |
| `password_hash` | string (255) | NOT NULL | - | 密码哈希值（bcrypt） |
| `name` | string (50) | NOT NULL | - | 用户昵称或姓名 |
| `avatar_url` | string (500) | NULL | NULL | 用户头像URL |
| `role` | enum | NOT NULL | 'MEMBER' | 用户角色 |
| `status` | enum | NOT NULL | 'ACTIVE' | 账户状态 |
| `last_login_at` | timestamp | NULL | NULL | 最后登录时间 |
| `created_at` | timestamp | NOT NULL | CURRENT_TIMESTAMP | 创建时间 |
| `updated_at` | timestamp | NOT NULL | CURRENT_TIMESTAMP | 更新时间（自动更新） |

**索引建议：**

| 索引名 | 字段 | 类型 | 用途 |
| :--- | :--- | :--- | :--- |
| `uk_user_email` | email | UNIQUE | 登录查询、唯一性校验 |
| `idx_user_status` | status | INDEX | 按状态筛选用户 |

---

### 2.2 [EntityName]（中文名）

**实体描述：** [描述该实体的用途]

| 字段名 | 类型 | 约束 | 默认值 | 描述 |
| :--- | :--- | :--- | :--- | :--- |
| ... | ... | ... | ... | ... |

**索引建议：**

| 索引名 | 字段 | 类型 | 用途 |
| :--- | :--- | :--- | :--- |
| ... | ... | ... | ... |

**业务约束：**
- [列出复合唯一约束等业务规则]

---

## 3. 枚举值定义

### 3.1 用户角色 (User.role)

| 枚举值 | 显示名 | 描述 |
| :--- | :--- | :--- |
| `ADMIN` | 管理员 | 系统管理员，拥有全部权限 |
| `MEMBER` | 普通成员 | 普通注册用户 |
| `GUEST` | 访客 | 受限访客用户 |

### 3.2 [EnumName] (Entity.field)

| 枚举值 | 显示名 | 描述 | 可流转至 |
| :--- | :--- | :--- | :--- |
| ... | ... | ... | ... |

---

## 4. 关系约束与级联规则

| 主实体 | 从实体 | 关系 | ON DELETE | ON UPDATE | 业务说明 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| User | Project | 1:N | RESTRICT | CASCADE | 用户删除前需先处理其项目 |
| User | ProjectMember | 1:N | CASCADE | CASCADE | 用户删除时自动移除成员关系 |
| Project | Document | 1:N | CASCADE | CASCADE | 项目删除时自动删除文档 |

---

## 5. 设计决策说明

### 5.1 采用软删除的实体
- **[EntityName]:** [原因说明]

### 5.2 反范式化设计
- **[无/有]** - [说明]

### 5.3 扩展字段设计
- **[Entity.field]:** 使用 JSON 类型存储可扩展配置
- **理由:** [说明]

---
```

## 质量检查清单

完成后自检：

- [ ] 所有识别的实体都已在 ER 图中定义
- [ ] 实体间关系和基数正确
- [ ] 每个字段的类型、约束明确
- [ ] 枚举值完整定义
- [ ] 索引建议覆盖主要查询场景
- [ ] 级联规则符合业务逻辑

# API 规范输出模板

```markdown
# [功能名称] API 接口规范

## 文档信息

- **生成日期：** [YYYY-MM-DD]
- **API 基础路径：** `/api/v1`
- **资源总数：** [N] 个
- **接口总数：** [N] 个

---

## 通用定义

### 认证方式

| 方式 | Header | 适用场景 |
| :--- | :--- | :--- |
| Bearer Token | `Authorization: Bearer <token>` | 用户端 API |
| API Key | `X-API-Key: <key>` | 服务间调用 |

### 通用请求头

| Header | 是否必填 | 描述 |
| :--- | :--- | :--- |
| `Content-Type` | 是 | `application/json` |
| `Authorization` | 是（除公开接口） | Bearer Token |
| `Accept-Language` | 否 | 多语言支持，默认 `zh-CN` |

### 通用响应格式

**成功响应（单个资源）**

```json
{
  "data": { ... }
}
```

**成功响应（集合 + 分页）**

```json
{
  "data": [ ... ],
  "meta": {
    "total": 142,
    "page": 1,
    "per_page": 20,
    "total_pages": 8
  }
}
```

**错误响应**

```json
{
  "error": {
    "code": "error_code",
    "message": "人类可读的错误描述",
    "details": [
      { "field": "email", "message": "格式无效", "code": "invalid_format" }
    ]
  }
}
```

### 通用错误码

| HTTP 状态码 | error.code | 描述 |
| :--- | :--- | :--- |
| 400 | `bad_request` | 请求参数格式错误 |
| 401 | `unauthorized` | 未认证或 Token 过期 |
| 403 | `forbidden` | 已认证但无权限 |
| 404 | `not_found` | 资源不存在 |
| 409 | `conflict` | 资源冲突（如重复创建） |
| 422 | `validation_error` | 业务验证失败 |
| 429 | `rate_limit_exceeded` | 请求频率超限 |
| 500 | `internal_error` | 服务器内部错误 |

### 分页参数

| 参数 | 类型 | 默认值 | 描述 |
| :--- | :--- | :--- | :--- |
| `page` | integer | 1 | 页码 |
| `per_page` | integer | 20 | 每页条数（max: 100） |
| `sort` | string | `-created_at` | 排序字段（-前缀降序） |

### 过滤参数约定

| 语法 | 示例 | 描述 |
| :--- | :--- | :--- |
| 相等 | `?status=active` | 精确匹配 |
| 多值 | `?status=active,pending` | OR 匹配 |
| 范围 | `?price[gte]=10&price[lte]=100` | 比较操作 |
| 搜索 | `?q=keyword` | 全文搜索 |

### 字段命名约定

- 请求/响应 body: `snake_case`
- URL 路径: `kebab-case`
- 查询参数: `snake_case`
- 时间字段: ISO 8601 格式 (`2025-01-15T10:30:00Z`)

---

## 接口总览

| 方法 | 路径 | 描述 | 认证 |
| :--- | :--- | :--- | :--- |
| GET | `/api/v1/resources` | 获取资源列表 | Bearer |
| POST | `/api/v1/resources` | 创建资源 | Bearer |
| GET | `/api/v1/resources/:id` | 获取资源详情 | Bearer |
| PUT | `/api/v1/resources/:id` | 更新资源 | Bearer |
| DELETE | `/api/v1/resources/:id` | 删除资源 | Bearer + Admin |
| ... | ... | ... | ... |

---

## [Resource] API

> 资源描述：[一句话描述该资源的业务含义]

### 接口清单

| 方法 | 路径 | 描述 | 认证 |
| :--- | :--- | :--- | :--- |
| GET | `/api/v1/resources` | 获取列表 | Bearer |
| POST | `/api/v1/resources` | 创建资源 | Bearer |
| GET | `/api/v1/resources/:id` | 获取详情 | Bearer |
| PUT | `/api/v1/resources/:id` | 更新资源 | Bearer |
| DELETE | `/api/v1/resources/:id` | 删除资源 | Bearer + Admin |

---

### GET /api/v1/resources

获取资源列表（分页）。

**查询参数：**

| 参数 | 类型 | 必填 | 默认值 | 描述 |
| :--- | :--- | :--- | :--- | :--- |
| `page` | integer | 否 | 1 | 页码 |
| `per_page` | integer | 否 | 20 | 每页条数 |
| `sort` | string | 否 | `-created_at` | 排序字段 |
| `status` | string | 否 | - | 按状态过滤 |
| `q` | string | 否 | - | 关键词搜索 |

**成功响应：** `200 OK`

```json
{
  "data": [
    {
      "id": "abc-123",
      "name": "示例资源",
      "status": "active",
      "created_at": "2025-01-15T10:30:00Z"
    }
  ],
  "meta": {
    "total": 42,
    "page": 1,
    "per_page": 20,
    "total_pages": 3
  }
}
```

---

### POST /api/v1/resources

创建新资源。

**请求体：**

| 字段 | 类型 | 必填 | 约束 | 描述 |
| :--- | :--- | :--- | :--- | :--- |
| `name` | string | 是 | max:100 | 资源名称 |
| `description` | string | 否 | max:500 | 资源描述 |
| `type` | enum | 是 | [TYPE_A, TYPE_B] | 资源类型 |

```json
{
  "name": "示例资源",
  "description": "这是一个示例",
  "type": "TYPE_A"
}
```

**成功响应：** `201 Created`

```json
{
  "data": {
    "id": "abc-123",
    "name": "示例资源",
    "description": "这是一个示例",
    "type": "TYPE_A",
    "status": "active",
    "created_at": "2025-01-15T10:30:00Z"
  }
}
```

**错误响应：**

| 状态码 | error.code | 场景 |
| :--- | :--- | :--- |
| 422 | `validation_error` | 字段验证失败 |
| 409 | `conflict` | 名称已存在 |

---

### GET /api/v1/resources/:id

获取单个资源详情。

**路径参数：**

| 参数 | 类型 | 描述 |
| :--- | :--- | :--- |
| `id` | string (UUID) | 资源 ID |

**成功响应：** `200 OK`

```json
{
  "data": {
    "id": "abc-123",
    "name": "示例资源",
    "description": "这是一个示例",
    "type": "TYPE_A",
    "status": "active",
    "created_at": "2025-01-15T10:30:00Z",
    "updated_at": "2025-01-16T08:00:00Z"
  }
}
```

**错误响应：**

| 状态码 | error.code | 场景 |
| :--- | :--- | :--- |
| 404 | `not_found` | 资源不存在 |

---

### PUT /api/v1/resources/:id

更新资源（全量替换）。

**请求体：**

| 字段 | 类型 | 必填 | 约束 | 描述 |
| :--- | :--- | :--- | :--- | :--- |
| `name` | string | 是 | max:100 | 资源名称 |
| `description` | string | 否 | max:500 | 资源描述 |

**成功响应：** `200 OK`

**错误响应：**

| 状态码 | error.code | 场景 |
| :--- | :--- | :--- |
| 404 | `not_found` | 资源不存在 |
| 422 | `validation_error` | 字段验证失败 |
| 403 | `forbidden` | 非资源所有者 |

---

### DELETE /api/v1/resources/:id

删除资源。

**成功响应：** `204 No Content`

**错误响应：**

| 状态码 | error.code | 场景 |
| :--- | :--- | :--- |
| 404 | `not_found` | 资源不存在 |
| 403 | `forbidden` | 无删除权限 |

---

### 业务规则

- **BR-01:** [描述影响此资源的业务规则]
- **BR-02:** [描述另一条业务规则]

### 子资源

> 如有子资源（如 `/api/v1/resources/:id/items`），在此继续按相同格式定义。

---

<!-- 多个资源时，重复上面的「## [Resource] API」区块 -->
```


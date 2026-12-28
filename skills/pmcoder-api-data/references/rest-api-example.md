# REST API 规范填写示例

以下示例以 REST 类型填写 `api-design` 模板（`api-ipc.md`），展示完整 REST API 接口规约的填写粒度与措辞。

````markdown
# 笔记管理 REST API 接口规约

## 范围

- **目标能力：** note-basic:FEAT-1 笔记的列表、创建与删除
- **不在本规约范围内：** 笔记分享、附件上传
- **基础路径：** `/api/v1`

## 通用约定

### 命名约定

- URL 路径：资源名用复数 kebab-case，如 `/notebooks/:id/notes`
- 请求体与响应体字段：snake_case，与数据模型列名一致
- 查询参数：snake_case
- 时间：ISO 8601 字符串，如 `2026-10-25T10:30:00Z`

### 认证与请求头

| 方式 / 请求头 | 是否必填 | 适用场景 |
| :--- | :--- | :--- |
| `Authorization: Bearer <token>` | 是 | 全部接口 |
| `Content-Type: application/json` | 有请求体时必填 | POST / PUT |

### 结果包装

```json
// 单个资源
{ "data": { } }

// 集合 + 分页
{ "data": [ ], "meta": { "total": 42, "page": 1, "per_page": 20, "total_pages": 3 } }

// 错误
{ "error": { "code": "validation_error", "message": "标题不能为空", "details": [ { "field": "title", "code": "required" } ] } }
```

### 错误码总览

| code | 含义 | HTTP 状态码 | 关联规则 |
| :--- | :--- | :--- | :--- |
| `unauthorized` | 未登录或 Token 过期 | 401 | — |
| `forbidden` | 不是笔记本的成员 | 403 | note-basic:FEAT-1/BR-01 |
| `not_found` | 笔记本或笔记不存在 | 404 | — |
| `title_duplicated` | 同一笔记本下标题重复 | 409 | note-basic:FEAT-1/BR-02 |
| `validation_error` | 字段校验失败 | 422 | — |

### 分页与过滤约定

- 分页：`page` 默认 1，`per_page` 默认 20、最大 100
- 排序：`sort` 指定字段，`-` 前缀表示降序，默认 `-updated_at`
- 过滤：`q` 按标题模糊匹配

## 共享类型

```json
// Note
{ "id": "string (UUID)", "notebook_id": "string (UUID)", "title": "string", "updated_at": "string (ISO 8601)" }
```

## 接口总览

| 编号 | 接口 | 类型 | 用途 | 访问控制 | 调用方 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| API-001 | `GET /api/v1/notebooks/:notebook_id/notes` | Query | 获取笔记列表 | Bearer | note-view-list |
| API-002 | `POST /api/v1/notebooks/:notebook_id/notes` | Command | 创建笔记 | Bearer | note-view-list |
| API-003 | `DELETE /api/v1/notes/:id` | Command | 删除笔记 | Bearer | note-view-list |

## 接口详细定义

### notebooks/:notebook_id/notes

> 某个笔记本下的笔记集合

#### API-001 `GET /api/v1/notebooks/:notebook_id/notes`

- **类型：** Query
- **调用语义：** 页面初始化、翻页或搜索时调用，只读无副作用；note-view-list E-LIST-01，SVC-001
- **幂等性：** 幂等
- **业务规则：** note-basic:FEAT-1/BR-01
- **认证：** Bearer

**路径参数：**

| 参数 | 类型 | 校验规则 | 描述 |
| :--- | :--- | :--- | :--- |
| `notebook_id` | string | UUID | 所属笔记本 |

**查询参数：**

| 参数 | 类型 | 必填 | 默认值 | 校验规则 | 描述 |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `page` | integer | 否 | 1 | ≥ 1 | 页码 |
| `per_page` | integer | 否 | 20 | 1–100 | 每页条数 |
| `q` | string | 否 | — | 长度 ≤ 50 | 按标题模糊匹配 |

**成功响应：** `200 OK`

```json
{
  "data": [
    { "id": "7f3c...", "notebook_id": "a12b...", "title": "周会记录", "updated_at": "2026-10-25T10:30:00Z" }
  ],
  "meta": { "total": 1, "page": 1, "per_page": 20, "total_pages": 1 }
}
```

**错误：**

| code | 触发条件 |
| :--- | :--- |
| `forbidden` | 当前用户不是该笔记本的成员 |
| `not_found` | 笔记本不存在 |

#### API-002 `POST /api/v1/notebooks/:notebook_id/notes`

- **类型：** Command
- **调用语义：** 用户在新建弹窗点击确认时调用；note-view-list E-LIST-02，SVC-002
- **幂等性：** 非幂等
- **业务规则：** note-basic:FEAT-1/BR-01、BR-02
- **认证：** Bearer

**路径参数：**

| 参数 | 类型 | 校验规则 | 描述 |
| :--- | :--- | :--- | :--- |
| `notebook_id` | string | UUID | 所属笔记本 |

**请求体：**

| 字段 | 类型 | 必填 | 校验规则 | 描述 |
| :--- | :--- | :---: | :--- | :--- |
| `title` | string | 是 | 去除首尾空格后 1–100 字 | 笔记标题 |

```json
{ "title": "周会记录" }
```

**成功响应：** `201 Created`

```json
{ "data": { "id": "7f3c...", "notebook_id": "a12b...", "title": "周会记录", "updated_at": "2026-10-25T10:30:00Z" } }
```

**错误：**

| code | 触发条件 |
| :--- | :--- |
| `validation_error` | title 为空或超过 100 字 |
| `title_duplicated` | 同一笔记本下已有相同标题 |

### notes

> 单篇笔记

#### API-003 `DELETE /api/v1/notes/:id`

- **类型：** Command
- **调用语义：** 用户在删除确认后调用，软删除笔记；note-view-list E-LIST-04，SVC-004
- **幂等性：** 幂等，重复删除返回 `204`
- **业务规则：** note-basic:FEAT-1/BR-01
- **认证：** Bearer

**路径参数：**

| 参数 | 类型 | 校验规则 | 描述 |
| :--- | :--- | :--- | :--- |
| `id` | string | UUID | 笔记 ID |

**成功响应：** `204 No Content`

**错误：**

| code | 触发条件 |
| :--- | :--- |
| `forbidden` | 当前用户不是笔记所属笔记本的成员 |

## 安全与校验要求

- 所有接口校验当前用户是否为目标笔记本的成员，不是成员时返回 `forbidden`，不暴露资源是否存在
- 请求体字段按 schema 白名单接收，忽略未定义字段

## 测试关注点

- 重名校验在去除首尾空格后进行
- 重复删除同一笔记仍返回 `204`
- 非成员访问已存在与不存在的笔记，返回结果一致
````

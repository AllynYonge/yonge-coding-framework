# IPC 接口规约填写示例

以下示例以 IPC 类型填写 `api-design` 模板（`api-ipc.md`），展示完整 IPC 接口规约的填写粒度与措辞。

````md
# 笔记管理 IPC 接口规约

## 范围

- **目标能力：** note-basic:FEAT-1 笔记的列表、创建与本地导出
- **不在本规约范围内：** 云端同步、多窗口协同编辑
- **进程边界：** renderer 只负责展示与交互；preload 暴露 `window.noteApi` 白名单方法；main 负责文件读写与导出任务

## 通用约定

### 命名约定

- channel：`capability.action`，action 用 camelCase 动词，如 `note.list`、`note.exportStart`
- Event channel：`capability.事件名`，用过去式或进度名词，如 `note.exportProgress`
- payload 字段：camelCase，与页面规范「页面数据需求」一致；对应数据模型列名为 snake_case（`noteId` ↔ `note_id`）
- 时间：ISO 8601 字符串，如 `2026-10-25T10:30:00Z`

### 结果包装

```ts
type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; details?: unknown } }
```

### 错误码总览

| code | 含义 | retryable | 关联规则 |
| :--- | :--- | :--- | :--- |
| `VALIDATION_FAILED` | 参数未通过 main 进程 schema 校验 | 否 | — |
| `NOTE_TITLE_DUPLICATED` | 同一笔记本下标题重复 | 否 | note-basic:FEAT-1/BR-02 |
| `NOTE_NOT_FOUND` | 笔记不存在或已删除 | 否 | — |
| `EXPORT_WRITE_FAILED` | 导出文件写入失败 | 是 | note-basic:FEAT-1/BR-05 |

### 事件推送约定

- 订阅生命周期：页面挂载时 `onXxx` 订阅，卸载时 `offXxx` 取消
- 顺序：`note.exportStart` 的 invoke 先返回 `taskId`，之后才推送该任务的进度事件
- 限流：进度事件每 200ms 最多推送一次，最后一次进度必为 100
- 不推送：任务启动失败时只通过 invoke 返回错误，不推送进度

## 共享类型

```ts
type NoteSummary = {
  noteId: string
  title: string
  updatedAt: string
}
```

## 接口总览

| 编号 | 接口 | 类型 | 用途 | 访问控制 | 调用方 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| API-001 | `note.list` | Query | 获取笔记列表 | preload 暴露 是 | note-view-list |
| API-002 | `note.create` | Command | 创建笔记 | preload 暴露 是 | note-view-list |
| API-003 | `note.exportStart` | Command | 启动导出任务 | preload 暴露 是 | note-view-list |
| API-004 | `note.exportProgress` | Event | 推送导出进度 | preload 暴露 是 | note-view-list |

## 接口详细定义

### note

> 笔记的查询、创建与导出能力

#### API-001 `note.list`

- **类型：** Query
- **调用语义：** 页面初始化或用户刷新时调用，只读无副作用；note-view-list E-LIST-01，SVC-001
- **幂等性：** 幂等
- **业务规则：** —
- **preload 暴露：** `window.noteApi.list(input)`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
| :--- | :--- | :---: | :--- | :--- |
| notebookId | string | 是 | 非空 UUID | 所属笔记本 |
| keyword | string | 否 | 长度 ≤ 50 | 按标题模糊匹配 |

**输出（`data: NoteSummary[]`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| [] | NoteSummary | 按 `updatedAt` 倒序 |

**错误：**

| code | 触发条件 |
| :--- | :--- |
| `VALIDATION_FAILED` | notebookId 缺失或格式错误 |

#### API-002 `note.create`

- **类型：** Command
- **调用语义：** 用户在新建弹窗点击确认时调用，写入笔记文件；note-view-list E-LIST-02，SVC-002
- **幂等性：** 非幂等
- **业务规则：** note-basic:FEAT-1/BR-02
- **preload 暴露：** `window.noteApi.create(input)`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
| :--- | :--- | :---: | :--- | :--- |
| notebookId | string | 是 | 非空 UUID | 所属笔记本 |
| title | string | 是 | 去除首尾空格后 1–100 字 | 笔记标题 |

**输出（`data: NoteSummary`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| noteId | string | 新笔记 ID |
| title | string | 去除首尾空格后的标题 |
| updatedAt | string | 创建时间 |

**错误：**

| code | 触发条件 |
| :--- | :--- |
| `VALIDATION_FAILED` | title 为空或超过 100 字 |
| `NOTE_TITLE_DUPLICATED` | 同一笔记本下已有相同标题 |

#### API-003 `note.exportStart`

- **类型：** Command
- **调用语义：** 用户点击导出时调用，立即返回任务 ID，导出在 main 进程后台执行；note-view-list E-LIST-03，SVC-003
- **幂等性：** 非幂等
- **业务规则：** note-basic:FEAT-1/BR-05
- **preload 暴露：** `window.noteApi.exportStart(input)`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
| :--- | :--- | :---: | :--- | :--- |
| noteIds | string[] | 是 | 1–200 个 UUID | 要导出的笔记 |
| targetDir | string | 是 | 必须来自 `dialog.openDirectory` 的返回值 | 导出目录 |

**输出（`data: { taskId: string }`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| taskId | string | 导出任务 ID，用于匹配进度事件 |

**错误：**

| code | 触发条件 |
| :--- | :--- |
| `NOTE_NOT_FOUND` | noteIds 中有笔记不存在 |
| `EXPORT_WRITE_FAILED` | 目标目录不可写 |

#### API-004 `note.exportProgress`

- **类型：** Event（main → renderer）
- **触发条件：** 导出任务每完成一篇笔记，或任务结束时
- **preload 订阅：** `window.noteApi.onExportProgress(handler)` / `offExportProgress(handler)`
- **订阅方：** note-view-list

**payload（`ExportProgressEvent`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| taskId | string | 对应 `note.exportStart` 返回的任务 ID |
| percent | number | 0–100 |
| failedNoteIds | string[] | 写入失败的笔记，任务结束时才有值 |

## preload 暴露策略

- 只暴露 `window.noteApi` 一个全局对象，方法与接口总览中「preload 暴露 是」的接口一一对应
- 事件回调只转发 payload，不透传 `IpcRendererEvent`，不暴露原始 `ipcRenderer`

## 安全与校验要求

- main 进程在每个 handler 入口用 schema 校验输入，校验失败返回 `VALIDATION_FAILED`
- `targetDir` 只接受本次会话中 `dialog.openDirectory` 返回过的路径，拒绝 renderer 拼接的路径
- 窗口配置 `contextIsolation: true`、`nodeIntegration: false`

## 测试关注点

- 导出过程中关闭页面后，进度事件不再触发已卸载的回调
- 部分笔记写入失败时，`failedNoteIds` 与实际失败的笔记一致
- 重名校验在去除首尾空格后进行
````

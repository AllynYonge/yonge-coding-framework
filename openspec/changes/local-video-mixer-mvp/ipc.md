# MixCut IPC 接口规约

## 1. 设计目标与范围

- **目标能力：** 覆盖混剪工程管理（Project / Slot / Clip CRUD）、视频导出（启动/取消/进度）、系统文件对话框三个能力域的全部 Renderer ↔ Main 通信契约
- **适用进程边界：** Renderer（React UI）/ Preload（contextBridge 白名单）/ Main（Node.js IPC Handler）
- **不在本规约范围内：**
  - 主进程内部服务逻辑（DB Repository、FFmpeg Runner）→ 见服务实现规范
  - 页面组件内部状态（Zustand Store）→ 见页面实现规范
  - 数据库表结构 → 见数据模型规范

---

## 2. 通用约定

### 2.1 命名约定

| 层级 | 格式 | 示例 |
| :--- | :--- | :--- |
| Capability | 单数领域词（camelCase） | `project`、`export`、`dialog` |
| Channel | `capability.action`（camelCase action） | `project.list`、`export.start` |
| Preload API | `window.<capability>Api.<method>()` | `window.projectApi.list()` |
| Payload 字段 | snake_case，与数据模型字段名一致 | `project_id`、`file_path`、`duration_ms` |
| 事件 channel | `capability.eventName`（过去式或进行时） | `export.progress`、`export.done` |

### 2.2 结果包装

所有 `ipcRenderer.invoke` 调用均返回 `IpcResult<T>`，不使用 throw/catch 跨进程传播：

```ts
type IpcSuccess<T> = {
  ok: true
  data: T
}

type IpcFailure = {
  ok: false
  error: IpcError
}

type IpcResult<T> = IpcSuccess<T> | IpcFailure

type IpcError = {
  code: string        // 业务错误码，见各 channel 错误定义
  message: string     // 开发者可读错误说明（不直接展示给用户）
  details?: unknown   // 补充上下文，如失效 clip_id 列表
  retryable: boolean  // 是否建议 Renderer 提供重试入口
}
```

Main 进程 IPC Handler **不得** throw 异常至 Renderer，所有错误路径均以 `{ ok: false, error }` 形式返回。

### 2.3 错误码总览

| 错误码 | 所属 Capability | 触发条件 | retryable |
| :--- | :--- | :--- | :---: |
| `NAME_EMPTY` | project | 工程名称为空字符串 | false |
| `NAME_DUPLICATE` | project | 工程名称与已有工程重名 | false |
| `NOT_FOUND` | project | 工程/卡槽/片段 ID 不存在 | false |
| `PROJECT_LOCKED` | project | 工程处于 RENDERING 状态，拒绝写操作 | false |
| `BOUNDARY` | project | 卡槽或片段已在边界，不可继续移动 | false |
| `DB_WRITE_FAILED` | project | SQLite 写操作失败 | true |
| `EXPORT_LOCKED` | export | 已有导出任务进行中 | false |
| `EMPTY_SLOT` | export | 存在空卡槽 | false |
| `INVALID_CLIPS` | export | 存在路径失效的片段 | false |
| `INVALID_DURATION` | export | 所有片段总时长 ≤ 0（ffprobe 均失败） | false |
| `OUTPUT_PATH_NOT_WRITABLE` | export | 导出目标路径目录无写权限 | false |
| `NO_ACTIVE_EXPORT` | export | 无进行中的导出任务，取消请求无效 | false |
| `FFMPEG_UNAVAILABLE` | export | FFmpeg 二进制不存在或不可执行 | false |
| `RENDER_FAILED` | export | FFmpeg 渲染过程中途失败 | true |
| `DIALOG_CANCELLED` | dialog | 用户在系统对话框中点击取消 | false |
| `UNSAFE_PATH` | dialog / project | 文件路径未通过安全校验 | false |

### 2.4 事件推送约定

- **推送机制：** `webContents.send(channel, payload)` → `ipcRenderer.on(channel, handler)`
- **订阅生命周期：** Renderer 在组件挂载时订阅，在组件卸载时通过 `ipcRenderer.removeListener` 取消订阅；preload 暴露 `on<Event>` 和 `off<Event>` 配对方法
- **顺序保证：** 同一 channel 的事件由 Main 进程顺序发出，Renderer 按接收顺序处理；不保证跨 channel 顺序
- **去重要求：** `export.progress` 已在 Main 进程侧做 500ms throttle，Renderer 无需二次去重；终态事件（`export.done`、`export.failed`、`export.cancelled`）每次任务仅推送一次
- **事件与 invoke 的时序关系：** `export.start` 的 `invoke` 返回成功后，Main 方可开始推送 `export.progress` 事件

---

## 3. Capability 索引

| Capability | 说明 | 关联实现规范 |
| :--- | :--- | :--- |
| `project` | 工程、卡槽、片段的全生命周期管理 | `specs/mixer-service-project/spec.md` |
| `export` | 视频导出任务管理（启动/取消/进度/结果） | `specs/mixer-service-export/spec.md` |
| `dialog` | 系统文件选择/保存对话框 | 系统 API，无独立服务规范 |

---

## 4. Channel 总览表

| Channel | 类型 | 方向 | Preload 暴露 | 用途 | 输入类型 | 输出类型 |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `project.list` | Query | r→m | ✅ | 获取所有工程（按 updated_at 降序） | — | `Project[]` |
| `project.open` | Query | r→m | ✅ | 打开工程并并发校验所有片段路径 | `{ project_id }` | `OpenProjectResult` |
| `project.create` | Command | r→m | ✅ | 创建新工程 | `{ name }` | `Project` |
| `project.delete` | Command | r→m | ✅ | 删除工程（级联删除卡槽和片段） | `{ project_id }` | `void` |
| `project.addSlot` | Command | r→m | ✅ | 在工程末尾追加新卡槽 | `{ project_id }` | `Slot` |
| `project.deleteSlot` | Command | r→m | ✅ | 删除卡槽及其所有片段 | `{ slot_id }` | `void` |
| `project.moveSlot` | Command | r→m | ✅ | 上移/下移卡槽 | `{ slot_id, direction }` | `Slot[]` |
| `project.addClips` | Command | r→m | ✅ | 向卡槽批量添加片段（含 ffprobe 解析） | `{ slot_id, file_paths }` | `Clip[]` |
| `project.deleteClip` | Command | r→m | ✅ | 删除单个片段 | `{ clip_id }` | `void` |
| `project.moveClip` | Command | r→m | ✅ | 上移/下移片段 | `{ clip_id, direction }` | `Clip[]` |
| `export.start` | Command | r→m | ✅ | 启动导出（含前置校验，异步执行） | `{ project_id, params }` | `void` |
| `export.cancel` | Command | r→m | ✅ | 取消进行中的导出任务 | — | `void` |
| `export.progress` | Event | m→r | ✅ | 推送渲染进度（throttle 500ms） | — | `ExportProgressEvent` |
| `export.done` | Event | m→r | ✅ | 导出成功通知 | — | `ExportDoneEvent` |
| `export.failed` | Event | m→r | ✅ | 导出失败通知 | — | `ExportFailedEvent` |
| `export.cancelled` | Event | m→r | ✅ | 取消确认通知 | — | `ExportCancelledEvent` |
| `dialog.openFiles` | Command | r→m | ✅ | 打开系统多文件选择对话框（视频文件） | `DialogOpenFilesInput` | `string[]` |
| `dialog.saveFile` | Command | r→m | ✅ | 打开系统文件保存对话框 | `DialogSaveFileInput` | `string` |

---

## 5. Capability 详细定义

### 5.1 project

---

#### 5.1.1 `project.list`

- **类型：** Query
- **方向：** renderer → main
- **调用语义：** ProjectListPage 初始化时调用，只读，返回所有工程摘要列表
- **Preload 暴露：** `window.projectApi.list()`
- **幂等性：** 幂等

**输入：** 无

**输出结构（`data: Project[]`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | string | 工程唯一标识 |
| `name` | string | 工程名称 |
| `status` | ProjectStatus | 工程状态枚举 → 见 §3.1 数据模型 |
| `created_at` | number | 创建时间戳（Unix ms） |
| `updated_at` | number | 最后更新时间戳（Unix ms） |

返回结果按 `updated_at` 降序排列。

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `DB_WRITE_FAILED` | SQLite 查询异常 | true |

---

#### 5.1.2 `project.open`

- **类型：** Query
- **方向：** renderer → main
- **调用语义：** 用户点击工程卡片进入编辑页时调用；返回完整工程数据并并发校验所有片段路径
- **Preload 暴露：** `window.projectApi.open(projectId)`
- **幂等性：** 幂等（只读 + fs.access 检测）

**输入结构：**

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `project_id` | string | ✅ | 目标工程 ID |

**输出结构（`data: OpenProjectResult`）：**

```ts
type OpenProjectResult = {
  project: Project
  slots: Slot[]              // 按 order 升序
  clips_map: Record<string, Clip[]>  // key = slot_id，value 按 order 升序
  invalid_count: number      // 路径失效的片段总数
}
```

> `clips_map` 使用普通对象（非 `Map`），确保跨 contextBridge 序列化正常传递。

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `NOT_FOUND` | project_id 不存在 | false |

---

#### 5.1.3 `project.create`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 用户在新建工程弹窗提交时调用
- **Preload 暴露：** `window.projectApi.create(name)`
- **幂等性：** 非幂等

**输入结构：**

| 字段 | 类型 | 必填 | 校验规则 |
| :--- | :--- | :---: | :--- |
| `name` | string | ✅ | trim() 后不可为空；本地唯一 |

**输出结构（`data: Project`）：** 完整的新建 Project 对象

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `NAME_EMPTY` | name.trim() 为空字符串 | false |
| `NAME_DUPLICATE` | 与已有工程名称相同 | false |
| `DB_WRITE_FAILED` | SQLite 写入异常 | true |

---

#### 5.1.4 `project.delete`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 用户在删除确认弹窗点击「确认删除」时调用；级联删除所有卡槽和片段
- **Preload 暴露：** `window.projectApi.delete(projectId)`
- **幂等性：** 幂等（多次删除同一 ID 均返回成功）

**输入结构：**

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `project_id` | string | ✅ | 目标工程 ID |

**输出：** `data: void`

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `NOT_FOUND` | project_id 不存在 | false |
| `DB_WRITE_FAILED` | 事务删除失败 | true |

---

#### 5.1.5 `project.addSlot`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 用户点击「+ 添加卡槽」按钮时调用；追加到末尾
- **Preload 暴露：** `window.projectApi.addSlot(projectId)`
- **幂等性：** 非幂等

**输入结构：**

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `project_id` | string | ✅ | 目标工程 ID |

**输出结构（`data: Slot`）：** 完整的新建 Slot 对象

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `NOT_FOUND` | project_id 不存在 | false |
| `PROJECT_LOCKED` | 工程 status = RENDERING | false |
| `DB_WRITE_FAILED` | 写入失败 | true |

---

#### 5.1.6 `project.deleteSlot`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 用户点击卡槽删除按钮时调用；级联删除该卡槽下所有片段，并重排剩余卡槽 order
- **Preload 暴露：** `window.projectApi.deleteSlot(slotId)`
- **幂等性：** 幂等（slot 不存在时返回 `NOT_FOUND`）

**输入结构：**

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `slot_id` | string | ✅ | 目标卡槽 ID |

**输出：** `data: void`

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `NOT_FOUND` | slot_id 不存在 | false |
| `PROJECT_LOCKED` | 所属工程 status = RENDERING | false |
| `DB_WRITE_FAILED` | 事务删除失败 | true |

---

#### 5.1.7 `project.moveSlot`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 用户点击卡槽「上移」/「下移」按钮时调用；交换目标卡槽与相邻卡槽的 order 值
- **Preload 暴露：** `window.projectApi.moveSlot(slotId, direction)`
- **幂等性：** 非幂等

**输入结构：**

| 字段 | 类型 | 必填 | 校验规则 |
| :--- | :--- | :---: | :--- |
| `slot_id` | string | ✅ | 目标卡槽 ID |
| `direction` | `'up' \| 'down'` | ✅ | 枚举值校验 |

**输出结构（`data: Slot[]`）：** 该工程下**全部**卡槽列表（按 order 升序），供 Renderer 整体刷新

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `NOT_FOUND` | slot_id 不存在 | false |
| `PROJECT_LOCKED` | 所属工程 status = RENDERING | false |
| `BOUNDARY` | 卡槽已在首/尾位置，对应方向不可移动 | false |
| `DB_WRITE_FAILED` | 事务更新失败 | true |

---

#### 5.1.8 `project.addClips`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 用户通过 `dialog.openFiles` 选择文件后调用；并发解析 duration_ms，批量创建 Clip 记录
- **Preload 暴露：** `window.projectApi.addClips(slotId, filePaths)`
- **幂等性：** 非幂等（每次调用均创建新记录，允许同一文件多次添加）

**输入结构：**

| 字段 | 类型 | 必填 | 校验规则 |
| :--- | :--- | :---: | :--- |
| `slot_id` | string | ✅ | 目标卡槽 ID |
| `file_paths` | string[] | ✅ | 长度 ≥ 1；每个路径不得为空字符串 |

> Main 进程对 `file_paths` 中每个路径执行路径安全校验（见 §7），不接受 Renderer 任意拼接的路径。

**输出结构（`data: Clip[]`）：** 本次新创建的 Clip 列表（按 order 升序）

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `NOT_FOUND` | slot_id 不存在 | false |
| `PROJECT_LOCKED` | 所属工程 status = RENDERING | false |
| `UNSAFE_PATH` | file_paths 中存在不安全路径 | false |
| `DB_WRITE_FAILED` | 批量写入失败 | true |

> **注意：** ffprobe 解析失败时 `duration_ms = 0`，不返回错误，Clip 记录仍正常创建。

---

#### 5.1.9 `project.deleteClip`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 用户点击片段删除按钮时调用；重排同卡槽剩余片段的 order
- **Preload 暴露：** `window.projectApi.deleteClip(clipId)`
- **幂等性：** 幂等（clip 不存在时返回 `NOT_FOUND`）

**输入结构：**

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `clip_id` | string | ✅ | 目标片段 ID |

**输出：** `data: void`

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `NOT_FOUND` | clip_id 不存在 | false |
| `PROJECT_LOCKED` | 所属工程 status = RENDERING | false |
| `DB_WRITE_FAILED` | 事务删除失败 | true |

---

#### 5.1.10 `project.moveClip`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 用户点击片段「前移」/「后移」按钮时调用
- **Preload 暴露：** `window.projectApi.moveClip(clipId, direction)`
- **幂等性：** 非幂等

**输入结构：**

| 字段 | 类型 | 必填 | 校验规则 |
| :--- | :--- | :---: | :--- |
| `clip_id` | string | ✅ | 目标片段 ID |
| `direction` | `'up' \| 'down'` | ✅ | 枚举值校验 |

**输出结构（`data: Clip[]`）：** 该卡槽下**全部**片段列表（按 order 升序）

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `NOT_FOUND` | clip_id 不存在 | false |
| `PROJECT_LOCKED` | 所属工程 status = RENDERING | false |
| `BOUNDARY` | 片段已在首/尾位置 | false |
| `DB_WRITE_FAILED` | 事务更新失败 | true |

---

### 5.2 export

---

#### 5.2.1 `export.start`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 用户在导出设置弹窗点击「开始导出」时调用；Main 侧先执行前置校验，通过后异步启动 FFmpeg；`invoke` 在 FFmpeg spawn 完成后立即返回（不等待渲染结束）
- **Preload 暴露：** `window.exportApi.start(projectId, params)`
- **幂等性：** 非幂等；通过 `exportLock` 保证同一时刻只有一个任务

**输入结构：**

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `project_id` | string | ✅ | 目标工程 ID |
| `params.output_path` | string | ✅ | 完整输出文件路径（含文件名，由 Renderer 传入） |
| `params.resolution` | string | ✅ | 导出分辨率，如 `"1920x1080"` |
| `params.bitrate` | string | ✅ | 导出码率，如 `"8000k"` |

**输出：** `data: void`（invoke 返回 ok:true 表示任务已成功启动）

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `EXPORT_LOCKED` | 已有导出任务进行中 | false |
| `NOT_FOUND` | project_id 不存在 | false |
| `PROJECT_LOCKED` | 工程 status = RENDERING（重启恢复前异常状态） | false |
| `EMPTY_SLOT` | 存在空卡槽；details: `{ empty_slot_ids: string[] }` | false |
| `INVALID_CLIPS` | 存在路径失效片段；details: `{ invalid_clip_ids: string[] }` | false |
| `INVALID_DURATION` | 所有片段总时长 ≤ 0 | false |
| `OUTPUT_PATH_NOT_WRITABLE` | 输出目标目录无写权限 | false |
| `FFMPEG_UNAVAILABLE` | FFmpeg 二进制不可用 | false |
| `UNSAFE_PATH` | output_path 未通过安全校验 | false |

---

#### 5.2.2 `export.cancel`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 用户在导出进度弹窗点击「取消导出」时调用；`invoke` 在工程状态更新为 `DRAFT` 后返回
- **Preload 暴露：** `window.exportApi.cancel()`
- **幂等性：** 非幂等（无任务时返回 `NO_ACTIVE_EXPORT`）

**输入：** 无

**输出：** `data: void`

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `NO_ACTIVE_EXPORT` | 当前无进行中的导出任务 | false |

---

#### 5.2.3 `export.progress` — Event

- **类型：** Event
- **方向：** main → renderer
- **触发条件：** FFmpeg 子进程运行期间，每 500ms 最多推送一次（leading throttle）
- **Preload 暴露：** `window.exportApi.onProgress(handler)` / `window.exportApi.offProgress(handler)`

**Payload（`ExportProgressEvent`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `percent` | number | 渲染进度 0–99（整数，100 仅在完成事件中设置） |

---

#### 5.2.4 `export.done` — Event

- **类型：** Event
- **方向：** main → renderer
- **触发条件：** FFmpeg 进程退出码 = 0 且 `cancelRequested = false` 时推送；每次任务仅推送一次
- **Preload 暴露：** `window.exportApi.onDone(handler)` / `window.exportApi.offDone(handler)`

**Payload（`ExportDoneEvent`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `output_path` | string | 成品文件保存路径 |
| `project_id` | string | 工程 ID（供 Renderer 同步状态） |

---

#### 5.2.5 `export.failed` — Event

- **类型：** Event
- **方向：** main → renderer
- **触发条件：** FFmpeg 退出码 ≠ 0 且 `cancelRequested = false` 时推送；每次任务仅推送一次
- **Preload 暴露：** `window.exportApi.onFailed(handler)` / `window.exportApi.offFailed(handler)`

**Payload（`ExportFailedEvent`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `error_message` | string | FFmpeg stderr 最后 20 行摘要 |
| `project_id` | string | 工程 ID（供 Renderer 同步状态） |

---

#### 5.2.6 `export.cancelled` — Event

- **类型：** Event
- **方向：** main → renderer
- **触发条件：** 取消流程完成后（工程状态已更新为 DRAFT）推送；每次任务仅推送一次
- **Preload 暴露：** `window.exportApi.onCancelled(handler)` / `window.exportApi.offCancelled(handler)`

**Payload（`ExportCancelledEvent`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `output_path` | string \| null | 部分生成的输出文件路径（用户可手动清理）；无部分文件时为 `null` |
| `project_id` | string | 工程 ID（供 Renderer 同步状态） |

---

### 5.3 dialog

---

#### 5.3.1 `dialog.openFiles`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 用户点击「+ 添加片段」按钮时由 Renderer 调用，Main 打开系统多文件选择器，返回用户选择的文件路径数组
- **Preload 暴露：** `window.dialogApi.openFiles(options?)`
- **幂等性：** 幂等（每次调用独立弹出对话框）

**输入结构（`DialogOpenFilesInput`，可选）：**

| 字段 | 类型 | 必填 | 默认值 | 说明 |
| :--- | :--- | :---: | :--- | :--- |
| `filters` | `{ name: string; extensions: string[] }[]` | 否 | 视频文件过滤器 | 文件类型过滤器；默认 `[{ name: '视频文件', extensions: ['mp4','mov','avi','mkv'] }]` |
| `title` | string | 否 | `'选择素材文件'` | 对话框标题 |

**输出结构（`data: string[]`）：** 用户选择的文件绝对路径数组；用户取消时返回空数组 `[]`（不返回错误）

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `DB_WRITE_FAILED` | 系统对话框 API 异常（极少见） | true |

---

#### 5.3.2 `dialog.saveFile`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 用户在导出设置弹窗点击「选择路径」时调用，Main 打开系统文件保存对话框
- **Preload 暴露：** `window.dialogApi.saveFile(options?)`
- **幂等性：** 幂等

**输入结构（`DialogSaveFileInput`，可选）：**

| 字段 | 类型 | 必填 | 默认值 | 说明 |
| :--- | :--- | :---: | :--- | :--- |
| `default_path` | string | 否 | `{Desktop}/{name}_{timestamp}.mp4` | 默认保存路径（含文件名） |
| `filters` | `{ name: string; extensions: string[] }[]` | 否 | MP4 过滤器 | 文件类型过滤器 |
| `title` | string | 否 | `'选择导出路径'` | 对话框标题 |

**输出结构（`data: string`）：** 用户选择的完整保存路径（含文件名）；用户取消时返回空字符串 `''`（不返回错误）

**错误定义：** 无业务错误（对话框异常以系统行为处理）

---

## 6. Preload 暴露策略

所有 IPC 能力通过 `contextBridge.exposeInMainWorld` 暴露，Renderer 不持有原始 `ipcRenderer` 引用。

| Preload API | 对应 Channel | 类型 | 安全限制 |
| :--- | :--- | :--- | :--- |
| `window.projectApi.list()` | `project.list` | Query | — |
| `window.projectApi.open(id)` | `project.open` | Query | id 类型校验 |
| `window.projectApi.create(name)` | `project.create` | Command | name 长度限制（≤ 200 字符）|
| `window.projectApi.delete(id)` | `project.delete` | Command | id 类型校验 |
| `window.projectApi.addSlot(id)` | `project.addSlot` | Command | id 类型校验 |
| `window.projectApi.deleteSlot(id)` | `project.deleteSlot` | Command | id 类型校验 |
| `window.projectApi.moveSlot(id, dir)` | `project.moveSlot` | Command | dir 枚举白名单 `['up','down']` |
| `window.projectApi.addClips(id, paths)` | `project.addClips` | Command | paths 数组非空；路径安全校验在 main 侧 |
| `window.projectApi.deleteClip(id)` | `project.deleteClip` | Command | id 类型校验 |
| `window.projectApi.moveClip(id, dir)` | `project.moveClip` | Command | dir 枚举白名单 |
| `window.exportApi.start(id, params)` | `export.start` | Command | params 字段完整性校验在 main 侧 |
| `window.exportApi.cancel()` | `export.cancel` | Command | — |
| `window.exportApi.onProgress(fn)` | `export.progress` | Event订阅 | fn 类型校验 |
| `window.exportApi.offProgress(fn)` | `export.progress` | Event取消 | — |
| `window.exportApi.onDone(fn)` | `export.done` | Event订阅 | fn 类型校验 |
| `window.exportApi.offDone(fn)` | `export.done` | Event取消 | — |
| `window.exportApi.onFailed(fn)` | `export.failed` | Event订阅 | fn 类型校验 |
| `window.exportApi.offFailed(fn)` | `export.failed` | Event取消 | — |
| `window.exportApi.onCancelled(fn)` | `export.cancelled` | Event订阅 | fn 类型校验 |
| `window.exportApi.offCancelled(fn)` | `export.cancelled` | Event取消 | — |
| `window.dialogApi.openFiles(opts?)` | `dialog.openFiles` | Command | — |
| `window.dialogApi.saveFile(opts?)` | `dialog.saveFile` | Command | — |

---

## 7. 安全与校验要求

### 路径安全校验

Main 进程对 `project.addClips` 的 `file_paths` 和 `export.start` 的 `output_path` 执行路径安全校验，防止路径遍历攻击：

- 路径必须是绝对路径（以 `/` 或盘符开头）
- 路径不得包含 `..` 段
- `output_path` 的目标目录必须通过 `fs.access(dir, fs.constants.W_OK)` 验证
- `file_paths` 中每个路径必须通过 `fs.access(path, fs.constants.R_OK)` 可读性验证（此处仅做格式校验，有效性检测在 ffprobe 阶段）

> 不合规路径返回 `UNSAFE_PATH` 错误，不进行任何文件操作。

### 全局安全规则

- Renderer 进程禁用 `nodeIntegration`，无法直接访问 Node.js API
- Preload 不向 Renderer 暴露原始 `ipcRenderer` 对象
- Renderer 不得传入 shell 命令片段、SQL 片段或任意文件路径字符串供 Main 直接执行
- Main 进程所有 IPC Handler 入口均进行参数 schema 校验（类型、必填、枚举范围）

---

## 8. 测试关注点

- **参数校验：** name 为空/过长、direction 非法枚举值、file_paths 为空数组、不安全路径
- **状态保护：** RENDERING 状态下调用所有 project 写操作均返回 `PROJECT_LOCKED`
- **长任务闭环：** `export.start` → `export.progress` 事件流 → `export.done`/`export.failed` 终态仅推送一次
- **取消互斥：** 取消时 `export.failed` 不应被触发；`export.cancelled` 仅在取消完成后推送一次
- **并发锁：** 两次快速调用 `export.start`，第二次应返回 `EXPORT_LOCKED`
- **preload 映射一致性：** 所有 preload API 与对应 channel 的 payload 签名一致
- **事件订阅/取消订阅：** 组件卸载后 `offXxx` 调用后不再收到后续事件
- **重启恢复：** 启动时 RENDERING → RENDER_FAILED 的重置不触发任何 IPC 事件

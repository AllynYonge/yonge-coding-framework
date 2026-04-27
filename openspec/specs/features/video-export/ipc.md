# video-export — IPC 接口规范

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| 2026-04-19 | [local-video-mixer-mvp](../../../changes/local-video-mixer-mvp/ipc.md) | 初始建立：export capability 全部 channel（invoke + 4 个事件） |

## Channel 总览

| Channel | 类型 | 方向 | 用途 |
|---------|------|------|------|
| `export.start` | Command | renderer→main | 启动导出（含前置校验，异步执行） |
| `export.cancel` | Command | renderer→main | 取消进行中的导出任务 |
| `export.progress` | Event | main→renderer | 推送渲染进度（throttle 500ms） |
| `export.done` | Event | main→renderer | 导出成功通知 |
| `export.failed` | Event | main→renderer | 导出失败通知 |
| `export.cancelled` | Event | main→renderer | 取消确认通知 |

## 通用约定

所有 `ipcRenderer.invoke` 调用均返回 `IpcResult<T>`：

```typescript
type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError }
```

**错误码总览（export capability）：**

| 错误码 | 触发条件 | retryable |
|--------|----------|:---------:|
| `EXPORT_LOCKED` | 已有导出任务进行中 | false |
| `EMPTY_SLOT` | 存在空卡槽 | false |
| `INVALID_CLIPS` | 存在路径失效的片段 | false |
| `INVALID_DURATION` | 所有片段总时长 ≤ 0（ffprobe 均失败） | false |
| `OUTPUT_PATH_NOT_WRITABLE` | 导出目标路径目录无写权限 | false |
| `NO_ACTIVE_EXPORT` | 无进行中的导出任务，取消请求无效 | false |
| `FFMPEG_UNAVAILABLE` | FFmpeg 二进制不存在或不可执行 | false |
| `RENDER_FAILED` | FFmpeg 渲染过程中途失败 | true |
| `UNSAFE_PATH` | output_path 未通过安全校验 | false |

## 接口详细定义

### export.start

**类型**：Command

**请求载荷**：
```typescript
{
  project_id: string
  params: {
    output_path: string   // 完整输出文件路径（含文件名，由 Renderer 传入）
    resolution: string    // 导出分辨率，如 "1920x1080"
    bitrate: string       // 导出码率，如 "8000k"
  }
}
```

**响应载荷**：
```typescript
data: void  // invoke 返回 ok:true 表示任务已成功启动（FFmpeg 已 spawn）
```

**错误场景**：
- `EXPORT_LOCKED`：已有导出任务进行中
- `NOT_FOUND`：project_id 不存在
- `PROJECT_LOCKED`：工程 status = RENDERING（重启恢复前异常状态）
- `EMPTY_SLOT`：存在空卡槽；details: `{ empty_slot_ids: string[] }`
- `INVALID_CLIPS`：存在路径失效片段；details: `{ invalid_clip_ids: string[] }`
- `INVALID_DURATION`：所有片段总时长 ≤ 0
- `OUTPUT_PATH_NOT_WRITABLE`：输出目标目录无写权限
- `FFMPEG_UNAVAILABLE`：FFmpeg 二进制不可用
- `UNSAFE_PATH`：output_path 未通过安全校验

> **时序**：`export.start` 的 `invoke` 返回成功后，Main 方可开始推送 `export.progress` 事件

---

### export.cancel

**类型**：Command

**请求载荷**：无

**响应载荷**：
```typescript
data: void  // invoke 在工程状态更新为 DRAFT 后返回
```

**错误场景**：
- `NO_ACTIVE_EXPORT`：当前无进行中的导出任务

---

### export.progress — Event

**类型**：Event（main→renderer）

**触发条件**：FFmpeg 子进程运行期间，每 500ms 最多推送一次（leading throttle）

**Preload 暴露**：`window.exportApi.onProgress(handler)` / `window.exportApi.offProgress(handler)`

**Payload**：
```typescript
type ExportProgressEvent = {
  percent: number  // 渲染进度 0–99（整数，100 仅在完成事件中设置）
}
```

---

### export.done — Event

**类型**：Event（main→renderer）

**触发条件**：FFmpeg 进程退出码 = 0 且 `cancelRequested = false` 时推送；每次任务仅推送一次

**Preload 暴露**：`window.exportApi.onDone(handler)` / `window.exportApi.offDone(handler)`

**Payload**：
```typescript
type ExportDoneEvent = {
  output_path: string   // 成品文件保存路径
  project_id: string    // 工程 ID（供 Renderer 同步状态）
}
```

---

### export.failed — Event

**类型**：Event（main→renderer）

**触发条件**：FFmpeg 退出码 ≠ 0 且 `cancelRequested = false` 时推送；每次任务仅推送一次

**Preload 暴露**：`window.exportApi.onFailed(handler)` / `window.exportApi.offFailed(handler)`

**Payload**：
```typescript
type ExportFailedEvent = {
  error_message: string  // FFmpeg stderr 最后 20 行摘要
  project_id: string     // 工程 ID（供 Renderer 同步状态）
}
```

---

### export.cancelled — Event

**类型**：Event（main→renderer）

**触发条件**：取消流程完成后（工程状态已更新为 DRAFT）推送；每次任务仅推送一次

**Preload 暴露**：`window.exportApi.onCancelled(handler)` / `window.exportApi.offCancelled(handler)`

**Payload**：
```typescript
type ExportCancelledEvent = {
  output_path: string | null  // 部分生成的输出文件路径；无部分文件时为 null
  project_id: string          // 工程 ID（供 Renderer 同步状态）
}
```

## Preload 暴露策略

| Preload API | 对应 Channel | 安全限制 |
|-------------|-------------|----------|
| `window.exportApi.start(id, params)` | `export.start` | params 字段完整性校验在 main 侧 |
| `window.exportApi.cancel()` | `export.cancel` | — |
| `window.exportApi.onProgress(fn)` | `export.progress` | fn 类型校验 |
| `window.exportApi.offProgress(fn)` | `export.progress` | — |
| `window.exportApi.onDone(fn)` | `export.done` | fn 类型校验 |
| `window.exportApi.offDone(fn)` | `export.done` | — |
| `window.exportApi.onFailed(fn)` | `export.failed` | fn 类型校验 |
| `window.exportApi.offFailed(fn)` | `export.failed` | — |
| `window.exportApi.onCancelled(fn)` | `export.cancelled` | fn 类型校验 |
| `window.exportApi.offCancelled(fn)` | `export.cancelled` | — |

## 路径安全校验

Main 进程对 `export.start` 的 `output_path` 执行路径安全校验：
- 路径必须是绝对路径（以 `/` 或盘符开头）
- 路径不得包含 `..` 段
- `output_path` 的目标目录必须通过 `fs.access(dir, fs.constants.W_OK)` 验证
- 不合规路径返回 `UNSAFE_PATH` 错误，不进行任何文件操作

# video-export — 架构规范

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| 2026-04-19 | [local-video-mixer-mvp](../../../changes/local-video-mixer-mvp/arch.md) | 初始建立：视频导出模块完整架构，含 FFmpeg 子进程管理、进度推送、并发锁 |

## 架构定位

本模块完全运行在 Main Process（Node.js）侧，是唯一直接管理 FFmpeg 子进程的模块。Renderer 通过 IPC 触发导出并订阅进度事件，不直接接触 FFmpeg。

- **Main 侧**：`mixer-service-export` 持有 `exportLock`、`cancelRequested`、`activeProcess` 三个内存状态变量，管理 FFmpeg 子进程生命周期
- **Renderer 侧**：`editorStore` 的 `exportState` 字段跟踪导出阶段（`idle / queued / rendering / done / failed`）和进度百分比

## 进程与通信

```
Renderer (editorStore)              Main (mixer-service-export)
──────────────────────              ──────────────────────────────
invoke export.start ──────────────▶ 前置校验 + spawn FFmpeg
                                        │
invoke export.cancel ─────────────▶ SIGTERM → SIGKILL
                                        │
on export.progress ◀──────────────── stderr 解析（throttle 500ms）
on export.done     ◀──────────────── exit code = 0
on export.failed   ◀──────────────── exit code ≠ 0
on export.cancelled◀──────────────── 取消完成
```

**事件推送约定**：
- `webContents.send(channel, payload)` → `ipcRenderer.on(channel, handler)`
- Renderer 在组件挂载时订阅，卸载时通过 `ipcRenderer.removeListener` 取消订阅
- 终态事件（`export.done`、`export.failed`、`export.cancelled`）每次任务仅推送一次

## 数据流

**CAP-4 视频导出（异步）：**

```
用户触发导出 → ipcRenderer.invoke('export.start')
  → IPC Handler → 原子置锁（exportLock = true）
  → 前置校验（空槽 / 失效片段 / 目标路径权限）
  → 校验通过 → FFmpeg Runner.spawn()
  → FFmpeg 子进程运行
  → 解析 stderr progress → webContents.send('export.progress', { percent })
  → Renderer ipcRenderer.on('export.progress') → editorStore 更新进度
  → FFmpeg 退出 → 更新 Project.status → push 完成 / 失败事件
```

```mermaid
flowchart TD
    subgraph Renderer["Renderer Process (React)"]
        ED[mixer-view-editor]
        ZE[editorStore\nexportState]
    end

    subgraph Main["Main Process (Node.js)"]
        IPC_E[IPC: export.*]
        SVC_E[mixer-service-export\nexportLock / cancelRequested / activeProcess]
    end

    DB[(SQLite\nProject.status)]
    FF[FFmpeg 子进程]
    FS[本地文件系统\n素材文件]

    ED <--> ZE
    ZE -- invoke --> IPC_E
    IPC_E <--> SVC_E
    SVC_E -- spawn --> FF
    SVC_E -- fs.access --> FS
    SVC_E <--> DB
    FF -- stderr progress --> SVC_E
    IPC_E -- push progress/done/failed/cancelled --> ZE
```

## 状态管理

**Main Process 内存状态（不持久化）：**

| 变量 | 类型 | 初始值 | 说明 |
|------|------|--------|------|
| `exportLock` | boolean | false | 是否有导出任务进行中；原子置位防 TOCTOU |
| `cancelRequested` | boolean | false | 是否已发出取消请求；区分"用户取消"与"渲染失败" |
| `activeProcess` | ChildProcess \| null | null | 当前 FFmpeg 子进程句柄；任务结束后重置为 null |

**持久化状态（SQLite）：**

- `Project.status`：`RENDERING`（导出开始）→ `EXPORTED`（成功）/ `RENDER_FAILED`（失败）/ `DRAFT`（取消）

**Renderer 侧 exportState（editorStore，不持久化）：**

| 字段 | 类型 | 说明 |
|------|------|------|
| `phase` | `'idle' \| 'queued' \| 'rendering' \| 'done' \| 'failed'` | 导出阶段 |
| `percent` | number | 渲染进度 0–100 |
| `outputPath` | string \| null | 输出路径 |
| `errorMessage` | string \| null | 失败时的错误摘要 |

**应用启动恢复：**

- 服务初始化时将数据库中所有 `status = RENDERING` 的工程重置为 `RENDER_FAILED`（重启意味着 FFmpeg 进程已中断）

## 关键设计决策

- **exportLock 原子置位**：`export.start` 入口即置锁，校验失败时释放锁，防止 TOCTOU 竞态；同一时刻仅允许一个导出任务，不排队
- **cancelRequested 标志位**：区分"用户取消"（→ DRAFT）与"渲染失败"（→ RENDER_FAILED）两条路径，确保三条路径互斥
- **进度 throttle 500ms**：leading-edge throttle，避免 IPC 过载；percent 最大值钳制为 99%，100% 仅在退出码 = 0 时设置
- **临时 concat 文件**：写入 `{userData}/tmp/concat_{timestamp}.txt`，FFmpeg exit 事件触发后再删除（等进程完全退出以释放文件锁）
- **SIGTERM → SIGKILL**：取消时先发 SIGTERM，3s 内未响应则发 SIGKILL；Windows 平台可能产生 EBUSY，记录日志后跳过
- **部分输出文件不自动删除**：取消后已部分生成的输出文件由用户自行处理，`export.cancelled` 事件中附带 `outputPath` 说明残留文件位置
- **FFmpeg 路径**：优先读取 `FFMPEG_PATH` 环境变量，其次使用 `resources/ffmpeg/{platform}/ffmpeg` 内置路径

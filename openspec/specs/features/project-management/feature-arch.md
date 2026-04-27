# project-management — 架构规范

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| 2026-04-19 | [local-video-mixer-mvp](../../../changes/local-video-mixer-mvp/arch.md) | 初始建立：工程管理模块完整架构，含进程通信、数据流、状态管理 |

## 架构定位

本模块横跨 Renderer 和 Main 两个进程：

- **Renderer 侧**：`mixer-view-project-list`（路由 `/`）和 `mixer-view-editor`（路由 `/editor/:id`）两个页面，分别订阅 `projectStore` 和 `editorStore`
- **Main 侧**：`mixer-service-project` 通过 IPC Handler 接收请求，经 DB Repositories 读写 SQLite

本模块是整个应用的数据核心，`mixer-service-export` 的导出前置校验也依赖本模块的工程数据。

## 进程与通信

```
Renderer (React)                    Main (Node.js)
─────────────────                   ──────────────────────────
projectStore ──invoke──▶ IPC project.* ──▶ mixer-service-project
editorStore  ──invoke──▶ IPC project.* ──▶   └── DB Repositories
                                                  └── SQLite (mixer.db)
```

- 所有 Renderer → Main 调用使用 `ipcRenderer.invoke`（请求/响应模式）
- Renderer 不持有原始 `ipcRenderer`，通过 `contextBridge` 白名单 API 调用
- 工程数据写操作使用 `better-sqlite3` 同步 API，整个链路无异步等待，满足即时反馈要求

## 数据流

**CAP-2 工程管理（即时反馈）：**

```
用户操作 → React 组件 → Zustand Action
  → ipcRenderer.invoke('project.*')
  → IPC Handler → DB Repository → SQLite（同步写）
  → 返回结果 → Zustand 更新 → UI 重渲染
```

```mermaid
flowchart TD
    subgraph Renderer["Renderer Process (React)"]
        PL[mixer-view-project-list]
        ED[mixer-view-editor]
        ZP[projectStore]
        ZE[editorStore]
    end

    subgraph Main["Main Process (Node.js)"]
        IPC_P[IPC: project.*]
        SVC_P[mixer-service-project\nDB Repositories]
    end

    DB[(SQLite\nmixer.db)]
    FS[本地文件系统\n素材文件]

    PL <--> ZP
    ED <--> ZE
    ZP -- invoke --> IPC_P
    ZE -- invoke --> IPC_P
    IPC_P <--> SVC_P
    SVC_P <--> DB
    SVC_P -- fs.access --> FS
```

**工程打开时路径校验流程：**

```
project.open → 查询 Project + Slots + Clips
  → 并发 fs.access(clip.file_path) [timeout 2s per file]
  → 返回 { project, slots, clips_map, invalid_count }
  → editorStore 更新（含 is_valid 标记）
```

## 状态管理

**持久化状态（SQLite 为权威来源）：**

- `Project.status`：`DRAFT` / `RENDERING` / `EXPORTED` / `RENDER_FAILED`
- `Slot.order`：同一工程内连续无空洞，增删后自动重排
- `Clip.order`：同一卡槽内连续无空洞，增删后自动重排
- `Clip.duration_ms`：添加时由 ffprobe 解析并缓存，后续不重新解析

**运行时派生状态（不持久化）：**

- `Clip.is_valid`：每次工程打开时通过 `fs.access` 并发检测，不写入数据库
- `SlotStatus`（`EMPTY` / `FILLED` / `PARTIAL_INVALID` / `ALL_INVALID`）：由 editorStore 根据 clips 列表实时计算
- `VALIDATING`（技术扩展状态）：工程打开时路径校验的短暂中间态，仅存 editorStore

**Zustand 作读取缓存：**

- 写操作先更新 SQLite，成功后同步更新 Zustand
- DB 写入失败时事务回滚，不更新 Zustand，UI 显示 Toast 提示

**应用启动恢复：**

- 启动时将所有 `status = RENDERING` 的工程重置为 `RENDER_FAILED`（重启意味着 FFmpeg 进程已中断）

## 关键设计决策

- `better-sqlite3` 同步 API：工程数据读写全链路无异步等待，满足即时反馈要求，避免异步开销
- `is_valid` 不持久化：路径有效性是运行时状态，每次打开重新检测，避免数据库与文件系统状态不一致
- `clips_map` 使用普通对象（非 `Map`）：确保跨 contextBridge 序列化正常传递
- order 字段连续无空洞：增删后自动重排，在同一事务内完成，防止并发竞态（`SELECT MAX(order)` + `INSERT` 在同一事务）
- 卡槽超过 50 个时启用虚拟滚动，避免大量 DOM 节点影响渲染性能

## 1. 需求拆解

| 类型 | 实现单元 ID | 需求来源 | 变更说明 | 拆解说明 |
|------|-----------|----------|----------|----------|
| 新增 | `mixer-view-project-list` | CAP-2 卡槽工程管理 | 工程列表页：<br>1. 展示所有本地工程（名称、状态、更新时间）<br>2. 新建工程<br>3. 删除工程 | 页面级粒度：工程列表是独立入口页，新建/删除为列表页内联操作 |
| 新增 | `mixer-view-editor` | CAP-2 卡槽工程管理 | 工程编辑页：<br>1. 卡槽列表管理（增删、排序）<br>2. 卡槽内片段管理（添加本地文件、排序、删除）<br>3. 导出触发与进度展示 | 页面级粒度：卡槽管理与导出在同一编辑上下文中，合并为单一编辑页；导出为编辑页内的操作面板 |
| 新增 | `mixer-service-project` | CAP-2 卡槽工程管理 | 工程数据服务：<br>1. Project / Slot / Clip 的 CRUD 操作<br>2. 工程打开时批量校验片段路径有效性<br>3. 工程名称唯一性校验 | 服务模块级粒度：所有工程数据持久化操作内聚为一个服务，供 Editor 和 ProjectList 两个视图共用 |
| 新增 | `mixer-service-export` | CAP-4 视频导出 | 导出服务：<br>1. 构建 FFmpeg 拼接命令<br>2. 管理 FFmpeg 子进程生命周期<br>3. 解析进度并推送到 Renderer<br>4. 导出前置校验（空槽 / 失效片段检测） | 服务模块级粒度：导出逻辑与工程数据操作解耦，独立为 FFmpeg 管理服务 |

## 2. 架构概要

### 总览

```mermaid
flowchart TD
    subgraph Renderer["Renderer Process (React)"]
        PL[mixer-view-project-list]
        ED[mixer-view-editor]
        ZP[projectStore]
        ZE[editorStore]
    end

    subgraph Main["Main Process (Node.js)"]
        IPC_P[IPC: project]
        IPC_E[IPC: export]
        SVC_P[mixer-service-project\nDB Repositories]
        SVC_E[mixer-service-export\nFFmpeg Runner]
    end

    DB[(SQLite\nmixer.db)]
    FS[本地文件系统\n素材文件]
    FF[FFmpeg 子进程]

    PL <--> ZP
    ED <--> ZE
    ZP -- invoke --> IPC_P
    ZE -- invoke --> IPC_P
    ZE -- invoke --> IPC_E
    IPC_P <--> SVC_P
    IPC_E <--> SVC_E
    SVC_P <--> DB
    SVC_E -- spawn --> FF
    SVC_E -- fs.access --> FS
    FF -- stderr progress --> SVC_E
    IPC_E -- push progress --> ZE
```

### 核心数据流

**CAP-2 工程管理（即时反馈）：**

```
用户操作 → React 组件 → Zustand Action
  → ipcRenderer.invoke('project:*')
  → IPC Handler → DB Repository → SQLite（同步写）
  → 返回结果 → Zustand 更新 → UI 重渲染
```

使用 better-sqlite3 同步 API，整个链路无异步等待，满足即时反馈要求。

**CAP-4 视频导出（异步）：**

```
用户触发导出 → ipcRenderer.invoke('export:start')
  → IPC Handler → 前置校验（空槽 / 失效片段）
  → 校验通过 → FFmpeg Runner.spawn()
  → FFmpeg 子进程运行
  → 解析 stderr progress → webContents.send('export:progress', { percent })
  → Renderer ipcRenderer.on('export:progress') → editorStore 更新进度
  → FFmpeg 退出 → 更新 Project.status → push 完成 / 失败事件
```

### 数据实体概要

- `Project`（新增）— 混剪工程主体，持有 `id`、`name`、`status`、`created_at`、`updated_at`；`status` 字段映射业务状态枚举
- `Slot`（新增）— 卡槽，持有 `id`、`project_id`、`order`、`name`；`order` 字段支持自由排序
- `Clip`（新增）— 片段，持有 `id`、`slot_id`、`order`、`file_path`、`file_name`、`duration_ms`；`file_path` 为绝对路径引用，`duration_ms` 在添加时从文件元数据解析并缓存

> 详细数据模型由下游数据模型设计规约完成。

### 状态管理

#### 业务状态（继承自需求文档）

**Project 状态：** 草稿 → 渲染中 → 已导出 / 渲染失败

**Slot 状态：** 空 / 已填充 / 部分失效 / 全部失效

完整流转路径见 `proposal.md` §五。

#### 技术状态扩展

- `VALIDATING`（技术扩展）— Project 打开时批量校验所有 Clip 路径的中间态，校验完成后根据结果转为对应业务状态
- `QUEUED`（技术扩展）— `export:start` IPC 已收到但 FFmpeg 子进程尚未启动的短暂中间态

#### 状态管理方案

- **持久化状态**（Project.status、Slot 状态）：SQLite 为权威来源，Zustand 作读取缓存；写操作先更新 SQLite，成功后同步更新 Zustand
- **导出进度**（临时）：仅存 editorStore，不持久化，页面卸载后丢弃
- **选中 / 展开等 UI 状态**：仅存 editorStore，不持久化

### 页面架构设计

#### 页面导航地图

```mermaid
flowchart LR
    PL[工程列表页\nmixer-view-project-list]
    ED[工程编辑页\nmixer-view-editor]

    PL -- 点击工程 --> ED
    PL -- 新建工程 --> ED
    ED -- 返回 --> PL
```

| 序号 | 导航路径 (From → To) | 触发操作 | 所属用户旅程 |
| :---: | :--- | :--- | :--- |
| 1 | 工程列表页 → 工程编辑页 | 点击已有工程 | 旅程 1：从零完成一次混剪出片 |
| 2 | 工程列表页 → 工程编辑页 | 点击「新建工程」 | 旅程 1：从零完成一次混剪出片 |
| 3 | 工程编辑页 → 工程列表页 | 点击「返回」 | 旅程 1：从零完成一次混剪出片 |

> 仅列出核心路径，完整交互流由下游视图实现规范展开。

#### 页面框架设计

```
┌─ 主布局 ──────────────────────────────────────────────┐
│ [顶部栏: 应用名称 + 当前工程名（编辑页时显示）]           │
│                                                       │
│ ┌─ [内容区: 全宽] ─────────────────────────────────┐  │
│ │                                                  │  │
│ │  mixer-view-project-list  (路由: /)              │  │
│ │  mixer-view-editor        (路由: /editor/:id)    │  │
│ │                                                  │  │
│ └──────────────────────────────────────────────────┘  │
└───────────────────────────────────────────────────────┘
```

- 布局模板：单一主布局，顶部栏 + 全宽内容区
- 两个页面共享同一布局模板，通过路由切换内容区

## 3. 非功能性需求

### 错误处理策略

- DB 写入失败 → 事务回滚，向 Renderer 返回错误码，UI 显示 toast 提示，不更新 Zustand 缓存
- FFmpeg 启动失败（二进制缺失 / 权限问题）→ 立即标记 Project 为渲染失败，返回具体错误原因
- FFmpeg 渲染中途退出（非零退出码）→ 解析 stderr 最后几行作为错误摘要，标记渲染失败，提示用户
- 片段路径失效（工程打开时检测）→ 批量收集失效路径，一次性提示，不阻断工程打开
- 导出目标路径无写入权限 → 前置 `fs.access` 检测，在 FFmpeg 启动前拦截，提示用户更换路径

> 完整错误码由下游 API 规约完成。

### 安全决策

- 认证：无（本地单机应用，无用户账号体系）
- 授权：无
- 其他：Renderer 禁用 `nodeIntegration`；所有文件系统操作通过 contextBridge 白名单 IPC 执行；文件路径仅接受用户通过系统对话框主动选择的路径，不接受 Renderer 传入的任意路径字符串（防路径遍历）

### 性能

| 关注点 | 优化策略 |
|--------|----------|
| 工程数据读写延迟 | 使用 better-sqlite3 同步 API，避免异步开销；工程列表查询加 `created_at` 索引 |
| 片段路径批量校验 | 工程打开时并发 `fs.access` 检测，不串行等待 |
| 导出进度推送频率 | 解析 FFmpeg stderr，每 500ms 最多推送一次进度事件，避免 IPC 过载 |
| 大量卡槽渲染性能 | 卡槽列表超过 50 个时启用虚拟滚动 |

### 配置项

| 配置名 | 说明 | 类型 | 默认值 | 环境变量 |
|--------|------|------|--------|----------|
| `export.defaultResolution` | 导出默认分辨率 | string | `"1920x1080"` | — |
| `export.defaultBitrate` | 导出默认码率 | string | `"8000k"` | — |
| `export.defaultOutputDir` | 导出默认保存目录 | string | 用户桌面路径 | — |
| `ffmpeg.binaryPath` | FFmpeg 二进制路径（覆盖内置） | string | 自动检测 | `FFMPEG_PATH` |

配置通过 `electron-store` 持久化到 `{userData}/config.json`。

## 4. 架构影响分析

### 项目架构影响

| 影响类型 | 影响内容 | 对应章节 | 操作 |
|----------|----------|----------|------|
| 新增 | `electron-store` 依赖（应用配置持久化） | §1 技术栈 | 在技术栈表格新增一行：`应用配置 \| electron-store \| ^8` |
| 修改 | `src/main/db/repositories/` 补充三个文件名 | §2 目录结构 | 在目录结构注释中补充 `project.ts`、`slot.ts`、`clip.ts` |

### 系统架构影响

| 影响类型 | 影响内容 | 对应章节 | 操作 |
|----------|----------|----------|------|
| 新增 | SQLite 三张核心表的字段说明 | §3 数据存储 | 在「本地数据库」小节补充 projects / slots / clips 表核心字段 |
| 新增 | 导出任务单例锁机制 | §4 视频处理 | 补充说明：Main Process 维护 `exportLock` 标志位，`export:start` 时检查，已有任务运行则拒绝新请求并返回错误 |

# video-mixer — 架构规范

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| 2026-10-25 | [local-video-mixer-mvp](../../../changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md) | 首次创建：整合架构总览、数据流、状态管理、页面架构与两条设计决策 |
| 2026-10-25 | [project-rename-copy](../../../changes/archive/2026-10-25-project-rename-copy/proposal.md) | 页面架构补充重命名、复制入口；数据流补充 `project-rename-copy:FEAT-1`、`project-rename-copy:FEAT-2`；状态管理补充工程列表页的局部状态与持久化边界 |

## 架构定位

本模块是跨平台本地客户端（Electron，Windows + macOS）的全部业务功能：界面进程（React）承载两个页面，主进程（Node.js）承载工程数据服务与导出服务，数据存储在本地 SQLite，渲染依赖 FFmpeg 子进程。

页面结构为单一主布局（顶部栏 + 全宽内容区），两个页面通过路由切换内容区：

```
顶部栏：应用名称 + 当前工程名（编辑页时显示）
├─ 工程列表页（默认入口，路由 /）(local-video-mixer-mvp:FEAT-1, project-rename-copy:FEAT-1, project-rename-copy:FEAT-2)
│   ├─ 新建工程 → 工程编辑页
│   ├─ 点击已有工程 → 工程编辑页
│   ├─ 工程卡片 → 重命名（弹窗）(project-rename-copy:FEAT-1)
│   └─ 工程卡片 → 复制，副本出现在列表最前 (project-rename-copy:FEAT-2)
└─ 工程编辑页 ★（路由 /editor/:id）(local-video-mixer-mvp:FEAT-1, local-video-mixer-mvp:FEAT-2)
```

- **L0 入口**：工程列表页
- **L1 模块**：单一主布局，两个页面切换内容区
- **L2-L3 页面**：工程编辑页，导出为编辑页内的操作面板
- **★ 核心视图**：工程编辑页，承载搭建卡槽、填入素材、导出的主流程

视图导航拓扑：

| 序号 | 导航路径 (From → To) | 触发操作 | 所属用户旅程 |
|:---:|:---|:---|:---|
| 1 | 工程列表页 → 工程编辑页 | 点击已有工程 | 旅程 1：从零完成一次混剪出片 |
| 2 | 工程列表页 → 工程编辑页 | 点击「新建工程」 | 旅程 1：从零完成一次混剪出片 |
| 3 | 工程编辑页 → 工程列表页 | 点击「返回」 | 旅程 1：从零完成一次混剪出片 |

## 进程与通信

界面进程与主进程之间只通过 IPC 通信，界面进程禁用 `nodeIntegration`，所有文件系统操作经 contextBridge 白名单接口执行。

- **调用方向：** 界面进程的状态层（`projectStore`、`editorStore`）通过 invoke 调用主进程的 `project`、`export`、`dialog`、`config` 四个能力域；工程列表页的重命名、复制通过 `project.rename`、`project.copy` 调用；主进程按能力域分派给工程数据服务（`mixer-service-project`）与导出服务（`mixer-service-export`）。
- **推送方向：** 主进程向界面进程推送 `project.statusChanged`、`export.progress`、`export.done`、`export.failed` 四个事件；`project.rename`、`project.copy` 成功后不推送事件，调用方用返回的工程更新列表。
- **接口契约：** channel、载荷、错误码与 preload 白名单见 [ipc.md](ipc.md)。

## 数据流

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

- **local-video-mixer-mvp:FEAT-1 管理卡槽工程（即时反馈）：** 用户操作经界面状态层调用工程数据服务，服务同步写入本地 SQLite 后返回，界面随即更新。选用 better-sqlite3 同步接口，整条链路无异步等待，满足即时反馈要求。
- **local-video-mixer-mvp:FEAT-2 导出视频（异步）：** 用户触发导出后，导出服务先做前置校验（空卡槽、失效片段、目标路径权限），通过后启动 FFmpeg 子进程，解析其输出的进度推送给编辑页；子进程退出后更新工程状态，并推送完成或失败事件。
- **project-rename-copy:FEAT-1 重命名工程（即时反馈）：** 工程列表页把新名称交给工程数据服务（`project.rename`），服务在写事务内规整名称、校验工程状态与重名后写入本地存储并返回更新后的工程，列表随即按更新时间重新排列。
- **project-rename-copy:FEAT-2 复制工程（即时反馈）：** 工程列表页触发复制（`project.copy`），工程数据服务在单个写事务内读取源工程的卡槽与片段，生成副本名称并整体写入副本，成功后返回副本，列表把副本放在最前；任一步失败整体回滚。

## 状态管理

状态枚举与流转路径见 [data-model.md](data-model.md) 枚举定义，本节说明状态的分布。

- **跨组件/跨服务共享：** 工程状态与卡槽状态在工程列表页、编辑页之间保持一致可见。
- **局部状态：** 导出进度、卡槽的选中与展开状态，只在编辑页内存在；重命名的输入内容与校验提示、复制进行中的标记，只在工程列表页内存在。
- **持久化边界：** 工程、卡槽、片段数据丢失不可接受，必须持久化，重命名结果和副本数据同样如此，复制失败时不残留任何副本数据；导出进度可丢弃，页面关闭后不保留；卡槽的失效状态可在打开工程时从本地文件系统重新检测得出。

## 关键设计决策

- **跨平台统一使用 FFmpeg 编解码：** 产品需在 Windows 与 macOS 上用同一套代码完成视频拼接与编码，系统原生解码器在两个平台上的兼容性存在差异。导出链路统一使用 FFmpeg 作为解码、编码底层，不依赖系统原生解码器。正面：两个平台的导出行为一致；负面：FFmpeg 打包会明显增加安装包体积。
- **文件路径只接受系统对话框选择的结果：** 本地单机应用没有账号体系，界面进程若能传入任意路径字符串，就存在路径遍历风险。界面进程禁用 `nodeIntegration`，所有文件系统操作通过 contextBridge 白名单接口执行；文件路径只接受用户通过系统对话框主动选择的路径。正面：杜绝界面进程传入任意路径；负面：用户只能通过系统对话框添加素材和选择导出位置。

# 项目架构规范

> 版本：V1.0 (2026-04-16)

---

## 1. 技术栈

| 层级 | 技术 | 版本约束 |
|------|------|----------|
| 桌面框架 | Electron | ^28 |
| UI 框架 | React | ^18 |
| 语言 | TypeScript | ^5 |
| 构建工具 | Vite + electron-vite | latest |
| 状态管理 | Zustand | ^4 |
| 本地数据库 | better-sqlite3 | ^9 |
| 视频处理 | fluent-ffmpeg + ffmpeg-static | latest |
| 打包工具 | electron-builder | ^24 |
| 样式方案 | Tailwind CSS | ^3 |
| 应用配置 | electron-store | ^8 |

---

## 2. 目录结构

```
src/
├── main/                    # Electron Main Process (Node.js)
│   ├── index.ts             # 主进程入口，窗口创建
│   ├── ipc/                 # IPC Handler 注册
│   │   ├── project.ts       # 工程相关 IPC
│   │   └── export.ts        # 导出相关 IPC
│   ├── db/                  # SQLite 数据访问层
│   │   ├── client.ts        # DB 连接与初始化
│   │   ├── migrations/      # Schema 迁移脚本
│   │   └── repositories/    # 数据操作
│   │       ├── project.ts   # Project CRUD
│   │       ├── slot.ts      # Slot CRUD
│   │       └── clip.ts      # Clip CRUD
│   └── ffmpeg/              # FFmpeg 封装
│       ├── runner.ts        # 子进程管理与进度解析
│       └── builder.ts       # FFmpeg 命令构建
│
├── preload/                 # Preload Script
│   └── index.ts             # contextBridge API 暴露
│
├── renderer/                # Renderer Process (React)
│   ├── main.tsx             # React 入口
│   ├── pages/               # 页面级组件
│   │   ├── ProjectList/     # 工程列表页
│   │   └── Editor/          # 工程编辑页（卡槽管理 + 导出）
│   ├── components/          # 共享 UI 组件
│   ├── stores/              # Zustand 状态
│   │   ├── projectStore.ts  # 工程列表状态
│   │   └── editorStore.ts   # 编辑器状态（卡槽、片段、导出）
│   └── hooks/               # 自定义 Hook
│
└── shared/                  # 主进程与渲染进程共享
    ├── types/               # 共享类型定义（Project、Slot、Clip 等）
    └── constants/           # 共享常量（IPC channel 名称等）

resources/
└── ffmpeg/                  # 各平台 FFmpeg 静态二进制
    ├── win32-x64/
    ├── darwin-x64/
    └── darwin-arm64/
```

---

## 3. 分层设计

```
┌─────────────────────────────────────┐
│         Renderer (React UI)         │  页面、组件、用户交互
├─────────────────────────────────────┤
│         Zustand Store               │  客户端状态管理
├─────────────────────────────────────┤
│         IPC Bridge (preload)        │  contextBridge 白名单 API
├─────────────────────────────────────┤
│         IPC Handlers (main)         │  业务逻辑协调
├──────────────────┬──────────────────┤
│   DB Layer       │   FFmpeg Layer   │  数据持久化 / 视频处理
│  (better-sqlite3)│  (fluent-ffmpeg) │
└──────────────────┴──────────────────┘
```

| 层 | 职责 | 不应做的事 |
|----|------|-----------|
| Renderer | 渲染 UI、响应用户操作、调用 IPC | 直接访问文件系统或数据库 |
| Zustand Store | 管理 UI 状态、缓存工程数据 | 直接调用 Node.js API |
| IPC Bridge | 暴露白名单 API | 暴露完整 Node.js 能力 |
| IPC Handlers | 协调 DB 和 FFmpeg 操作、返回结果 | 包含 UI 逻辑 |
| DB Layer | CRUD 操作、Schema 管理 | 调用 FFmpeg |
| FFmpeg Layer | 构建命令、管理子进程、解析进度 | 直接操作数据库 |

---

## 4. IPC 通信约定

所有 IPC channel 名称定义在 `shared/constants/ipc-channels.ts`，格式为 `{domain}:{action}`。

```typescript
// 示例
'project:list'       // 获取工程列表
'project:create'     // 创建工程
'project:update'     // 更新工程
'project:delete'     // 删除工程
'export:start'       // 开始导出
'export:cancel'      // 取消导出
'export:progress'    // 导出进度推送（Main → Renderer，单向）
```

- 请求/响应型：使用 `ipcRenderer.invoke` / `ipcMain.handle`
- 单向推送型（如进度）：使用 `webContents.send` / `ipcRenderer.on`

---

## 5. 状态管理约定

- 持久化数据（工程、卡槽、片段）：存储在 SQLite，Zustand 作为读取缓存
- 临时 UI 状态（选中项、展开状态、导出进度）：仅存 Zustand，不持久化
- 导出状态：由 Main Process 维护权威状态，通过 IPC 推送到 Renderer

---

## 6. 构建与打包

```bash
# 开发
npm run dev          # 启动 electron-vite 开发服务器

# 构建
npm run build        # 编译 TypeScript + Vite 打包
npm run package      # electron-builder 生成安装包
```

electron-builder 配置要点：
- `extraResources`：将 `resources/ffmpeg/{platform}/` 打包进安装包
- `mac.target`：`dmg`（x64 + arm64 universal binary）
- `win.target`：`nsis`
- `asar`：启用，保护源码

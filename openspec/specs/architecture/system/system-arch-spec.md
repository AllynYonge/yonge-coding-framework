# 系统架构规范

> 版本：V1.0 (2026-04-16)

---

## 1. 系统概述

本地混剪客户端是一个**单机桌面应用**，无服务端、无网络依赖。所有数据存储、视频处理均在用户本地完成。

- 交付形态：跨平台桌面安装包（Windows `.exe` / macOS `.dmg`），单一代码库
- 运行环境：用户本地机器，离线可用
- 外部依赖：仅依赖本地文件系统和 FFmpeg 二进制（随安装包捆绑）

---

## 2. 进程模型

基于 Electron 双进程架构：

```
┌─────────────────────────────────────────────────────┐
│                   Electron 应用                      │
│                                                     │
│  ┌──────────────────┐        ┌───────────────────┐  │
│  │   Main Process   │◀──IPC──│ Renderer Process  │  │
│  │   (Node.js)      │──IPC──▶│   (React UI)      │  │
│  │                  │        │                   │  │
│  │  · SQLite 读写   │        │  · 工程编辑界面    │  │
│  │  · FFmpeg 调用   │        │  · 卡槽管理界面    │  │
│  │  · 文件系统操作  │        │  · 导出进度展示    │  │
│  │  · IPC Handler   │        │                   │  │
│  └──────────────────┘        └───────────────────┘  │
│           │                                         │
│  ┌────────▼────────┐                                │
│  │ Preload Script  │  (contextBridge IPC 桥接)       │
│  └─────────────────┘                                │
└─────────────────────────────────────────────────────┘
```

| 进程 | 职责 | 技术 |
|------|------|------|
| Main Process | 文件系统访问、SQLite 读写、FFmpeg 进程管理、原生对话框 | Node.js + better-sqlite3 + fluent-ffmpeg |
| Renderer Process | 用户界面渲染、用户交互、状态管理 | React + TypeScript + Zustand |
| Preload Script | 安全暴露 IPC API 给 Renderer，隔离 Node.js 能力 | contextBridge |

**安全原则**：Renderer 进程禁用 `nodeIntegration`，所有 Node.js 能力通过 `contextBridge` 白名单暴露，不直接访问文件系统或数据库。

---

## 3. 数据存储

### 本地数据库

- 方案：**SQLite**（via `better-sqlite3`）
- 存储路径：`{userData}/mixer.db`（由 Electron `app.getPath('userData')` 决定）
- 核心表：

| 表名 | 核心字段 |
|------|---------|
| `projects` | `id` TEXT PK, `name` TEXT UNIQUE, `status` TEXT, `created_at` INTEGER, `updated_at` INTEGER |
| `slots` | `id` TEXT PK, `project_id` TEXT FK, `order` INTEGER, `name` TEXT |
| `clips` | `id` TEXT PK, `slot_id` TEXT FK, `order` INTEGER, `file_path` TEXT, `file_name` TEXT, `duration_ms` INTEGER |

### 素材文件

- 不复制素材文件，仅存储绝对路径引用
- 工程打开时检测路径有效性，失效路径在 UI 层标记警告

### 应用配置

- 方案：Electron `electron-store`（JSON 文件）
- 存储路径：`{userData}/config.json`
- 内容：窗口尺寸、最近打开工程、导出默认参数等

---

## 4. 视频处理

```
Renderer ──IPC──▶ Main Process ──spawn──▶ FFmpeg 子进程
                      │                        │
                      │◀── stdout progress ────┘
                      │
                      └──IPC──▶ Renderer（进度更新）
```

- FFmpeg 二进制随安装包捆绑（`ffmpeg-static` 或手动内置），不依赖系统 FFmpeg
- 导出任务在 FFmpeg 子进程中异步执行，不阻塞 Main Process 事件循环
- 进度通过解析 FFmpeg stderr 输出获取，经 IPC 推送到 Renderer
- 同一时刻只允许一个导出任务运行（单工程单任务）；Main Process 维护 `exportLock` 标志位，`export:start` 收到时若锁已占用则拒绝请求并返回错误，不排队等待

---

## 5. 跨平台策略

| 维度 | 策略 |
|------|------|
| 打包工具 | `electron-builder`，分别构建 Windows（NSIS installer）和 macOS（DMG） |
| FFmpeg 二进制 | 按平台分别捆绑对应架构的 FFmpeg 静态二进制（win32-x64、darwin-x64、darwin-arm64） |
| 文件路径 | 统一使用 `path.join` / `path.resolve`，不硬编码路径分隔符 |
| 原生对话框 | 使用 Electron `dialog` API，自动适配系统风格 |
| 数据目录 | 使用 `app.getPath('userData')` 获取平台标准用户数据目录 |

---

## 6. 扩展性说明

当前版本为单机 MVP，以下扩展方向在架构上预留但不实现：

- 素材库管理：可在 SQLite 中新增 `media_library` 表，无需改变进程模型
- 预览功能：可在 Renderer 中集成 `<video>` 标签或 WebCodecs API
- 模板复用：可在 SQLite 中新增 `templates` 表

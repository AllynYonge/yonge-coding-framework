# 变更记录：local-video-mixer-mvp

> 日期：2026-04-19

## 变更概要

本地混剪客户端 MVP，面向个人视频创作者，核心闭环为「设计卡槽结构 → 填入素材 → 导出成品」。交付最小可用的本地混剪客户端，包含工程管理（CAP-2）和视频导出（CAP-4）两个核心能力，不含素材库、预览和模板复用。

> 来源：[changes/local-video-mixer-mvp/proposal.md](../../../changes/local-video-mixer-mvp/proposal.md)

## 架构变更说明

### 项目架构

| 章节/位置 | 操作 | 变动说明 |
|-----------|------|----------|
| §1 技术栈 | 已包含 | `electron-store ^8` 已在初始版本中列出，无需变更 |
| §2 目录结构 | 已包含 | `repositories/project.ts`、`slot.ts`、`clip.ts` 已在初始版本中列出，无需变更 |

> 来源：[changes/local-video-mixer-mvp/arch.md](../../../changes/local-video-mixer-mvp/arch.md)

### 系统架构

| 章节/位置 | 操作 | 变动说明 |
|-----------|------|----------|
| §3 数据存储 | 已包含 | projects / slots / clips 三张核心表字段已在初始版本中列出，无需变更 |
| §4 视频处理 | 已包含 | `exportLock` 标志位机制已在初始版本中描述，无需变更 |

> 来源：[changes/local-video-mixer-mvp/arch.md](../../../changes/local-video-mixer-mvp/arch.md)

## 功能模块变更说明

### project-management（新建）

**涉及功能实现单元**：

| 实现单元 ID | 类型 | 操作 | 变更说明 |
|-------------|------|------|----------|
| `mixer-view-project-list` | view | 新增 | 工程列表页：展示所有本地工程、新建工程、删除工程 |
| `mixer-view-editor` | view | 新增 | 工程编辑页：卡槽管理、片段管理、导出触发与进度展示 |
| `mixer-service-project` | service | 新增 | 工程数据服务：Project/Slot/Clip CRUD、路径校验、名称唯一性校验 |

> 来源：[changes/local-video-mixer-mvp/specs/mixer-view-project-list/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-view-project-list/spec.md)、[changes/local-video-mixer-mvp/specs/mixer-view-editor/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-view-editor/spec.md)、[changes/local-video-mixer-mvp/specs/mixer-service-project/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-service-project/spec.md)

---

### video-export（新建）

**涉及功能实现单元**：

| 实现单元 ID | 类型 | 操作 | 变更说明 |
|-------------|------|------|----------|
| `mixer-service-export` | service | 新增 | 视频导出服务：前置校验、FFmpeg 子进程管理、进度推送、导出取消 |

> 来源：[changes/local-video-mixer-mvp/specs/mixer-service-export/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-service-export/spec.md)

## 文件变更

| 文件 | 操作 | 内容说明 |
|------|------|----------|
| [changes/local-video-mixer-mvp/ipc.md](../../../changes/local-video-mixer-mvp/ipc.md) | 新建 | 覆盖 project / export / dialog 三个 capability 的全部 IPC channel 定义，含 Preload 暴露策略和路径安全校验规则 |
| [changes/local-video-mixer-mvp/data-model.md](../../../changes/local-video-mixer-mvp/data-model.md) | 新建 | projects / slots / clips 三张核心表的完整字段定义、索引建议、枚举值、级联规则和设计决策 |
| [changes/local-video-mixer-mvp/tasks.md](../../../changes/local-video-mixer-mvp/tasks.md) | 新建 | 9 个阶段共 47 个实现任务清单，覆盖从项目脚手架到 E2E 验证的完整实现路径 |

# 变更记录：local-video-mixer-mvp

> 日期：2026-10-25

## 变更概要

面向个人视频创作者的本地混剪客户端 MVP，跨平台（Windows + macOS）单一代码库，无需联网。核心闭环为「设计卡槽结构 → 填入素材 → 导出成品」：用卡槽把出片结构与素材内容解耦，所有卡槽填满后导出 MP4。

> 来源：[changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md)

## 架构变更说明

### 项目架构

| 章节/位置 | 操作 | 变动说明 | 变更参考 |
|-----------|------|----------|----------|
| §1 技术栈 | 新增 | 技术栈新增 `electron-store ^8`（应用配置持久化） | [changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md#5.6 架构影响分析](../../../changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md#56-架构影响分析) |
| §2 目录结构 | 更新 | `src/main/db/repositories/` 补充 `project.ts`、`slot.ts`、`clip.ts` | [changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md#5.6 架构影响分析](../../../changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md#56-架构影响分析) |

### 系统架构

| 章节/位置 | 操作 | 变动说明 | 变更参考 |
|-----------|------|----------|----------|
| §3 数据存储 | 新增 | 本地数据库补充 projects / slots / clips 三张核心表的核心字段 | [changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md#5.6 架构影响分析](../../../changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md#56-架构影响分析) |
| §4 视频处理 | 新增 | 补充导出任务单例锁：Main Process 维护 `exportLock` 标志位，已有任务运行时拒绝新请求 | [changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md#5.6 架构影响分析](../../../changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md#56-架构影响分析) |

## 功能模块变更说明

### video-mixer（新建）

**涉及功能实现单元**：

| 实现单元 ID | 类型 | 操作 | 变更说明 | 变更参考 |
|-------------|------|------|----------|----------|
| `mixer-view-project-list` | view | 新增 | 工程列表页：展示全部本地工程，新建工程，删除工程 | [changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-project-list/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-project-list/spec.md) |
| `mixer-view-editor` | view | 新增 | 工程编辑页：卡槽列表管理、卡槽内片段管理、导出触发与进度展示 | [changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-editor/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-view-editor/spec.md) |
| `mixer-service-project` | service | 新增 | 工程数据服务：工程、卡槽、片段的增删改查，打开工程时批量校验片段路径有效性，工程名称唯一性校验 | [changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-project/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-project/spec.md) |
| `mixer-service-export` | service | 新增 | 导出服务：构建 FFmpeg 拼接命令，管理 FFmpeg 子进程生命周期，解析进度并推送，导出前置校验 | [changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-export/spec.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/specs/mixer-service-export/spec.md) |

## 文件变更

| 文件 | 操作 | 内容说明 |
|------|------|----------|
| [changes/archive/2026-10-25-local-video-mixer-mvp/ipc.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/ipc.md) | 新建 | 19 个 IPC channel：project、export、dialog、config 四个能力域 |
| [changes/archive/2026-10-25-local-video-mixer-mvp/data-model.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/data-model.md) | 新建 | projects、slots、clips 三个实体与状态枚举 |
| [changes/archive/2026-10-25-local-video-mixer-mvp/tasks.md](../../../changes/archive/2026-10-25-local-video-mixer-mvp/tasks.md) | 新建 | 实现任务清单（43/47 任务已完成） |

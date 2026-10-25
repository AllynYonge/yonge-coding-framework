# 系统架构规范

> 由 2026-10-25-local-video-mixer-mvp 归档首次创建，其余章节待补充。
> 来源：[changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md#5.6 架构影响分析](../../../changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md#56-架构影响分析)

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| 2026-10-25 | [local-video-mixer-mvp](../../../changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md) | 首次创建：数据存储补充 SQLite 三张核心表字段说明；视频处理补充导出任务单例锁机制 |

## §3 数据存储

### 本地数据库

SQLite 三张核心表的核心字段：

| 表 | 核心字段 |
|----|----------|
| projects | `id, name, status, createdAt, updatedAt` |
| slots | `id, projectId, order, name` |
| clips | `id, slotId, order, filePath, fileName, durationMs` |

完整字段、索引与约束见 [video-mixer/data-model.md](../../features/video-mixer/data-model.md)。

## §4 视频处理

### 导出任务单例锁

Main Process 维护 `exportLock` 标志位。开始导出时检查该标志位，已有任务运行则拒绝新请求并返回错误。

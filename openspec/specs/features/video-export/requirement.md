# video-export — 需求与实现规范

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| 2026-04-19 | [local-video-mixer-mvp](../../../changes/local-video-mixer-mvp/proposal.md) | 初始建立：视频导出服务实现单元 |

## 模块概要

本模块负责将混剪工程渲染导出为本地 MP4 视频文件。核心流程为：前置校验（空槽/失效片段检测）→ 构建 FFmpeg concat 命令 → 管理 FFmpeg 子进程生命周期 → 解析渲染进度并推送到 Renderer → 完成后更新工程状态。

导出任务为异步执行，`export.start` 在 FFmpeg spawn 完成后立即返回，进度通过 IPC 事件推送。同一时刻仅允许一个导出任务运行（`exportLock` 单例锁），不排队等待。

---

## mixer-service-export

**概述**：视频导出服务，接收导出请求，构建 FFmpeg 拼接命令，管理 FFmpeg 子进程生命周期，解析渲染进度并推送到 Renderer，完成后更新工程状态。

**核心功能**：

| 变更类型 | 功能名称 | 功能摘要 | 关键业务规则 | 优先级 | 来源 |
|----------|----------|----------|--------------|:------:|------|
| 新增 | 导出前置校验 | 校验空槽/失效片段/目标路径权限，原子置锁 | exportLock 原子置位防 TOCTOU；存在空槽或失效片段时拒绝导出 | P0 | [changes/local-video-mixer-mvp/specs/mixer-service-export/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-service-export/spec.md) |
| 新增 | FFmpeg 导出执行 | 构建 concat 命令，spawn 子进程，解析进度推送 | 进度 throttle 500ms；percent 最大 99%，100% 仅在成功退出时设置 | P0 | [changes/local-video-mixer-mvp/specs/mixer-service-export/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-service-export/spec.md) |
| 新增 | 导出取消 | 终止 FFmpeg 子进程，工程状态回到 DRAFT | SIGTERM → 3s 超时后 SIGKILL；取消后工程回到 DRAFT（非 RENDER_FAILED） | P0 | [changes/local-video-mixer-mvp/specs/mixer-service-export/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-service-export/spec.md) |

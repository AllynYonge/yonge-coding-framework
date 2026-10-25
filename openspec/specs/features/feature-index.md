# 功能模块索引

> 本文件在变更归档时自动维护。新变更创建功能实现单元时应先查阅此索引，避免重复命名。
> 最后更新：2026-10-25

## video-mixer

面向个人视频创作者的本地混剪客户端：用卡槽搭建出片结构，逐槽填入本地素材，填满后导出 MP4 成品。

**目录**：[specs/features/video-mixer/](./video-mixer/)

| 实现单元 ID | 类型 | 说明 | 来源变更 | 状态 | 链接 |
|-------------|------|------|----------|------|------|
| `mixer-view-project-list` | view | 工程列表页：展示全部本地工程，新建、打开、重命名、复制、删除工程 | local-video-mixer-mvp | active | [requirement.md#mixer-view-project-list](./video-mixer/requirement.md#mixer-view-project-list) |
| `mixer-view-editor` | view | 工程编辑页：搭建卡槽结构、管理片段、修复失效片段并导出 MP4 | local-video-mixer-mvp | active | [requirement.md#mixer-view-editor](./video-mixer/requirement.md#mixer-view-editor) |
| `mixer-service-project` | service | 工程数据服务：工程、卡槽、片段的持久化读写，重命名与复制工程，片段可访问性检测 | local-video-mixer-mvp | active | [requirement.md#mixer-service-project](./video-mixer/requirement.md#mixer-service-project) |
| `mixer-service-export` | service | 导出服务：导出前置校验、FFmpeg 渲染、进度推送与工程状态回写 | local-video-mixer-mvp | active | [requirement.md#mixer-service-export](./video-mixer/requirement.md#mixer-service-export) |

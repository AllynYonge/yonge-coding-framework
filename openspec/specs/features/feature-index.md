# 功能模块索引

> 本文件由 `/sync` 自动维护。新变更创建功能实现单元时应先查阅此索引，避免重复命名。
> 最后更新：2026-04-19

## project-management

工程全生命周期管理，包括工程列表展示、工程编辑（卡槽/片段管理）、工程数据持久化服务。覆盖 CAP-2（卡槽工程管理）的全部 UI 和数据服务层。

**目录**：[specs/features/project-management/](./project-management/)

| 实现单元 ID | 类型 | 说明 | 来源变更 | 状态 | 链接 |
|-------------|------|------|----------|------|------|
| `mixer-view-project-list` | view | 工程列表页，展示所有本地工程，支持新建和删除 | local-video-mixer-mvp | active | [requirement.md#mixer-view-project-list](./project-management/requirement.md#mixer-view-project-list) |
| `mixer-view-editor` | view | 工程编辑页，卡槽/片段管理与导出触发 | local-video-mixer-mvp | active | [requirement.md#mixer-view-editor](./project-management/requirement.md#mixer-view-editor) |
| `mixer-service-project` | service | 工程数据服务，Project/Slot/Clip CRUD 及路径校验 | local-video-mixer-mvp | active | [requirement.md#mixer-service-project](./project-management/requirement.md#mixer-service-project) |

---

## video-export

视频导出能力，负责将混剪工程渲染导出为本地 MP4 文件。覆盖 CAP-4（视频导出）的全部服务层逻辑。

**目录**：[specs/features/video-export/](./video-export/)

| 实现单元 ID | 类型 | 说明 | 来源变更 | 状态 | 链接 |
|-------------|------|------|----------|------|------|
| `mixer-service-export` | service | 视频导出服务，FFmpeg 子进程管理、进度推送、导出取消 | local-video-mixer-mvp | active | [requirement.md#mixer-service-export](./video-export/requirement.md#mixer-service-export) |

<!--
字段说明：
- 实现单元 ID：格式 {domain}-{dev-type}-{feature}，用于跨变更去重和命名决策
- 类型：view（页面）或 service（服务）
- 来源变更：首次引入该实现单元的变更名称
- 状态：active（当前有效）/ deprecated（已废弃）/ replaced-by:xxx（被替代）
- 链接：指向 requirement.md 中对应章节的锚点
-->

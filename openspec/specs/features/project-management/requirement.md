# project-management — 需求与实现规范

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| 2026-04-19 | [local-video-mixer-mvp](../../../changes/local-video-mixer-mvp/proposal.md) | 初始建立：工程列表页、工程编辑页、工程数据服务三个实现单元 |

## 模块概要

本模块负责混剪工程的全生命周期管理，包括工程的创建、编辑、保存与删除，以及卡槽结构和素材片段的管理。核心抽象是「卡槽（Slot）」——创作者按节奏设计好卡槽排列，逐槽填入素材片段，工程数据持久化到本地 SQLite。

本模块覆盖两个核心业务能力：CAP-2（卡槽工程管理）的全部 UI 和数据服务层。工程列表页作为应用入口，工程编辑页承载卡槽/片段管理与导出触发，工程数据服务为两个视图提供统一的数据持久化能力。

---

## mixer-view-project-list

**概述**：工程列表页，展示所有本地混剪工程，支持新建和删除工程，作为应用入口页。

**核心功能**：

| 变更类型 | 功能名称 | 功能摘要 | 关键业务规则 | 优先级 | 来源 |
|----------|----------|----------|--------------|:------:|------|
| 新增 | 工程列表展示 | 以卡片网格展示所有本地工程，含名称、状态、更新时间 | 按 `updated_at` 降序排列；RENDERING 状态工程卡片不可点击 | P0 | [changes/local-video-mixer-mvp/specs/mixer-view-project-list/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-view-project-list/spec.md) |
| 新增 | 新建工程 | 输入工程名称后创建新工程并跳转编辑页 | 名称不可为空；本地唯一，重名时提示修改，不自动重命名 | P0 | [changes/local-video-mixer-mvp/specs/mixer-view-project-list/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-view-project-list/spec.md) |
| 新增 | 删除工程 | 二次确认后删除工程数据（不删除素材文件） | RENDERING 状态工程删除按钮禁用；仅删除数据库记录，不操作本地文件 | P0 | [changes/local-video-mixer-mvp/specs/mixer-view-project-list/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-view-project-list/spec.md) |

---

## mixer-view-editor

**概述**：工程编辑页，在单一页面内完成混剪工程的卡槽结构搭建、素材填入，并触发视频导出。

**核心功能**：

| 变更类型 | 功能名称 | 功能摘要 | 关键业务规则 | 优先级 | 来源 |
|----------|----------|----------|--------------|:------:|------|
| 新增 | 卡槽管理 | 自由增删卡槽、上移/下移调整卡槽顺序 | RENDERING/VALIDATING 状态下禁止一切编辑操作；order 字段连续无空洞 | P0 | [changes/local-video-mixer-mvp/specs/mixer-view-editor/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-view-editor/spec.md) |
| 新增 | 片段管理 | 为每个卡槽添加/删除/排序本地视频片段 | 片段使用完整时长，添加时自动解析 duration_ms；同一文件可多次添加 | P0 | [changes/local-video-mixer-mvp/specs/mixer-view-editor/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-view-editor/spec.md) |
| 新增 | 视频导出 | 设置导出参数并触发渲染，实时查看进度 | 存在空卡槽或失效片段时禁止导出；导出中不可编辑；完成后回到 EXPORTED 状态 | P0 | [changes/local-video-mixer-mvp/specs/mixer-view-editor/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-view-editor/spec.md) |

---

## mixer-service-project

**概述**：工程数据服务，负责 Project / Slot / Clip 的全生命周期数据管理及工程打开时的片段路径有效性校验。

**核心功能**：

| 变更类型 | 功能名称 | 功能摘要 | 关键业务规则 | 优先级 | 来源 |
|----------|----------|----------|--------------|:------:|------|
| 新增 | 工程管理 | Project 的 CRUD 操作（列表/创建/删除） | 名称唯一性校验；删除级联删除 Slot+Clip；不操作素材文件 | P0 | [changes/local-video-mixer-mvp/specs/mixer-service-project/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-service-project/spec.md) |
| 新增 | 工程打开与路径校验 | 打开工程时并发校验所有片段路径有效性 | 并发 fs.access，单个超时上限 2s；is_valid 为运行时派生字段，不持久化 | P0 | [changes/local-video-mixer-mvp/specs/mixer-service-project/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-service-project/spec.md) |
| 新增 | 卡槽管理 | Slot 的增删移操作，维护 order 字段 | order 连续无空洞，删除后自动重排；写操作检查 RENDERING 状态锁 | P0 | [changes/local-video-mixer-mvp/specs/mixer-service-project/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-service-project/spec.md) |
| 新增 | 片段管理 | Clip 的批量添加/删除/移操作，含 ffprobe 解析 | ffprobe 失败时 duration_ms=0，不阻止添加；同一文件可多次引用 | P0 | [changes/local-video-mixer-mvp/specs/mixer-service-project/spec.md](../../../changes/local-video-mixer-mvp/specs/mixer-service-project/spec.md) |

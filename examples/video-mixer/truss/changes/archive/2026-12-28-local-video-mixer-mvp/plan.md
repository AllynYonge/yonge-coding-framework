# 本地混剪工程与导出 实现计划

**目标** 用户在本地创建混剪工程、编排卡槽、填入素材并导出 MP4 成品
**范围边界** 工程列表页、工程编辑页、工程数据服务、导出服务与它们之间的 IPC 契约
**输入依据** proposal.md 的能力与业务规则、api.md 的 IPC 契约、data-model.md 的数据字典、四个单元的实现规范与页面原型

## 1. 共享类型与 IPC 基础设施

- [x] 1.1 定义共享类型、错误对象与 IPC channel 常量
  文件：src/shared/types/project.ts, src/shared/constants/ipc-channels.ts
  依赖：无
  引用：api.md :: "Channel 总览表", api.md :: "错误对象约定", data-model.md :: "ProjectStatus（projects.status）"
  验证：运行类型检查，channel 与错误码总览表一致。
- [x] 1.2 实现主进程 IPC 注册、preload 暴露与结果包装
  文件：src/main/ipc/index.ts, src/preload/index.ts
  依赖：1.1
  引用：api.md :: "结果包装", api.md :: "事件推送约定"
  验证：调用 project.list 返回 `{ ok: true }`，非法参数返回 `ERR_INVALID_PARAMS`。

## 2. 工程数据服务 [依赖: 1]

- [x] 2.1 建立 SQLite 表结构与初始化迁移
  文件：src/main/db/schema.ts, src/main/db/migrations/001-init.ts
  依赖：无
  引用：data-model.md :: "projects（混剪工程）", data-model.md :: "slots（卡槽）", data-model.md :: "clips（片段）"
  验证：在内存库执行迁移，三张表与索引按数据字典创建。
- [x] 2.2 实现工程、卡槽、片段的事务操作
  文件：src/main/db/repositories/project.ts, src/main/db/repositories/slot.ts, src/main/db/repositories/clip.ts
  依赖：2.1
  引用：units/mixer-service-project/spec.md :: "SVC-001", units/mixer-service-project/spec.md :: "SVC-003", units/mixer-service-project/spec.md :: "SVC-004"
  验证：运行服务单元测试，覆盖重名校验、渲染中锁定与撤销移除。

## 3. 导出服务 [依赖: 2]

- [x] 3.1 实现导出受理、渲染执行与启动恢复
  文件：src/main/services/export.ts, src/main/services/export-process.ts
  依赖：无
  引用：units/mixer-service-export/spec.md :: "SVC-005", units/mixer-service-export/spec.md :: "SVC-006", units/mixer-service-export/spec.md :: "SVC-007"
  验证：运行导出服务单元测试，覆盖锁占用、失败回退与中断恢复。

## 4. 工程列表页 [依赖: 1]

- [x] 4.1 实现工程列表页组件与交互
  文件：src/renderer/pages/ProjectListPage.tsx, src/renderer/components/ProjectCard/ProjectCard.tsx, src/renderer/components/NewProjectDraft/NewProjectDraft.tsx, src/renderer/components/DeleteConfirmModal/DeleteConfirmModal.tsx
  依赖：无
  引用：units/mixer-view-project-list/spec.md :: "ProjectCard", units/mixer-view-project-list/spec.md :: "E-NPD-02", units/mixer-view-project-list/prototype.html :: "PAGE-001@loaded", units/mixer-view-project-list/prototype.html :: "PAGE-001@empty", units/mixer-view-project-list/prototype.html :: "PAGE-001@creating", units/mixer-view-project-list/prototype.html :: "PAGE-001@name-duplicate", units/mixer-view-project-list/prototype.html :: "PAGE-001@loading", units/mixer-view-project-list/prototype.html :: "PAGE-001@load-failed", units/mixer-view-project-list/prototype.html :: "PAGE-001-001@default"
  验证：运行组件测试，新建、重名提示、删除确认与读取失败按原型画面呈现。

## 5. 工程编辑页 [依赖: 2, 3]

- [x] 5.1 实现工程编辑页组件与导出面板
  文件：src/renderer/pages/EditorPage.tsx, src/renderer/components/ExportPanel/ExportPanel.tsx, src/renderer/components/SlotList/SlotList.tsx, src/renderer/components/ClipList/ClipList.tsx
  依赖：无
  引用：units/mixer-view-editor/spec.md :: "ExportPanel", units/mixer-view-editor/spec.md :: "E-EP-05", units/mixer-view-editor/prototype.html :: "PAGE-001@issues", units/mixer-view-editor/prototype.html :: "PAGE-001@ready", units/mixer-view-editor/prototype.html :: "PAGE-001@reordering", units/mixer-view-editor/prototype.html :: "PAGE-001@empty-slot", units/mixer-view-editor/prototype.html :: "PAGE-001@no-slot", units/mixer-view-editor/prototype.html :: "PAGE-001@rendering", units/mixer-view-editor/prototype.html :: "PAGE-001@exported", units/mixer-view-editor/prototype.html :: "PAGE-001@render-failed", units/mixer-view-editor/prototype.html :: "PAGE-001@loading", units/mixer-view-editor/prototype.html :: "PAGE-001@load-failed", units/mixer-view-editor/prototype.html :: "PAGE-001-001@default"
  验证：运行组件测试，卡槽与片段编辑、导出前检查与渲染进度按原型画面呈现。

## 6. 集成 [依赖: 5]

- [x] 6.1 打通页面与真实 IPC 的完整导出流程
  文件：src/renderer/pages/EditorPage.tsx, src/renderer/pages/ProjectListPage.tsx
  依赖：无
  引用：api.md :: "project.statusChanged — Event", units/mixer-service-export/spec.md :: "状态变化通知"
  验证：在 Electron 中新建工程、编排卡槽、导出 MP4，状态按通知切换。

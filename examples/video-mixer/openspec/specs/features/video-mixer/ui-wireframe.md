# video-mixer — 交互原型索引

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| 2026-10-25 | [local-video-mixer-mvp](../../../changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md) | 首次创建：工程列表页、工程编辑页两个页面单元的原型索引 |
| 2026-10-25 | [project-rename-copy](../../../changes/archive/2026-10-25-project-rename-copy/proposal.md) | 工程列表页新增复制成功、渲染中的工程块、重命名工程、重命名工程重名四个状态画面，更新工程列表、删除工程确认两个画面 |

## 概述

应用包含两个页面：工程列表页（路由 `/`，默认入口）与工程编辑页（路由 `/editor/:id`），共用「顶部栏 + 全宽内容区」的主布局。在列表页打开工程或新建工程成功后进入编辑页，在编辑页点击「全部工程」返回列表页。重命名工程在列表页的弹窗内完成，复制工程在列表页内完成，两者都不跳转页面。导出面板位于编辑页内，随工程状态切换内容。

> 原型为单文件 HTML，用浏览器直接打开。点击数字标注查看说明；「规范文档」标签页内含该单元 `spec.md` 全文。在链接后加 `#画面编号` 可以直接打开指定画面。

---

## mixer-view-project-list

> 原型：[units/mixer-view-project-list/mixer-view-project-list.html](units/mixer-view-project-list/mixer-view-project-list.html) · 来源：`specs/mixer-view-project-list/prototype.html`（local-video-mixer-mvp、project-rename-copy）

| 页面 | 状态画面 |
|------|----------|
| PAGE-001 工程列表页 | [工程列表](units/mixer-view-project-list/mixer-view-project-list.html#PAGE-001@loaded)、[还没有工程](units/mixer-view-project-list/mixer-view-project-list.html#PAGE-001@empty)、[新建工程命名](units/mixer-view-project-list/mixer-view-project-list.html#PAGE-001@creating)、[新建工程重名](units/mixer-view-project-list/mixer-view-project-list.html#PAGE-001@name-duplicate)、[复制工程成功](units/mixer-view-project-list/mixer-view-project-list.html#PAGE-001@copied)、[渲染中的工程块](units/mixer-view-project-list/mixer-view-project-list.html#PAGE-001@rendering-locked)、[正在读取](units/mixer-view-project-list/mixer-view-project-list.html#PAGE-001@loading)、[读取失败](units/mixer-view-project-list/mixer-view-project-list.html#PAGE-001@load-failed) |
| PAGE-001-001 删除工程确认弹窗 | [删除工程确认](units/mixer-view-project-list/mixer-view-project-list.html#PAGE-001-001@default) |
| PAGE-001-002 重命名工程弹窗 | [重命名工程](units/mixer-view-project-list/mixer-view-project-list.html#PAGE-001-002@default)、[重命名工程重名](units/mixer-view-project-list/mixer-view-project-list.html#PAGE-001-002@name-duplicate) |

---

## mixer-view-editor

> 原型：[units/mixer-view-editor/mixer-view-editor.html](units/mixer-view-editor/mixer-view-editor.html) · 来源：`specs/mixer-view-editor/prototype.html`

| 页面 | 状态画面 |
|------|----------|
| PAGE-001 工程编辑页 | [存在问题，不能导出](units/mixer-view-editor/mixer-view-editor.html#PAGE-001@issues)、[可以导出](units/mixer-view-editor/mixer-view-editor.html#PAGE-001@ready)、[拖动卡槽排序](units/mixer-view-editor/mixer-view-editor.html#PAGE-001@reordering)、[卡槽还没有片段](units/mixer-view-editor/mixer-view-editor.html#PAGE-001@empty-slot)、[工程还没有卡槽](units/mixer-view-editor/mixer-view-editor.html#PAGE-001@no-slot)、[渲染中，编辑锁定](units/mixer-view-editor/mixer-view-editor.html#PAGE-001@rendering)、[导出完成](units/mixer-view-editor/mixer-view-editor.html#PAGE-001@exported)、[渲染失败](units/mixer-view-editor/mixer-view-editor.html#PAGE-001@render-failed)、[正在打开工程](units/mixer-view-editor/mixer-view-editor.html#PAGE-001@loading)、[工程打不开](units/mixer-view-editor/mixer-view-editor.html#PAGE-001@load-failed) |
| PAGE-001-001 删除卡槽确认弹窗 | [删除卡槽确认](units/mixer-view-editor/mixer-view-editor.html#PAGE-001-001@default) |

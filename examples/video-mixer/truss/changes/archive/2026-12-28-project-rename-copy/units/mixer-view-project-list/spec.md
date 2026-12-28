# mixer-view-project-list 页面实现规范(mixer-view-project-list)（增量）

## 1. 阅读指引

```diff
-**页面目标：** 以网格展示全部本地混剪工程（`Project`），让用户新建工程、打开工程或删除工程；本页是应用的入口页。
+**页面目标：** 以网格展示全部本地混剪工程（`Project`），让用户新建工程、打开工程、重命名工程、复制工程或删除工程；本页是应用的入口页。
```

| 变更 | 编号 | 名称 | 类型 | 打开条件 | 关闭条件 |
|:---|:---|:---|:---|:---|:---|
| 锚点 | PAGE-001-001 | | | | |
| 新增 | PAGE-001-002 | 重命名工程弹窗 | 弹窗 | 用户点击工程块的重命名按钮（E-CARD-03） | 用户取消（E-RPM-02），或确认重命名结束（E-RPM-03） |

```diff
-**上游依据：** `proposal.md` [local-video-mixer-mvp:FEAT-1](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)「管理卡槽工程」；服务规范 `mixer-service-project` 的 SVC-001「工程管理」、`mixer-service-export` 的 SVC-006「状态变化通知」；风格规范 `design-styles/edit-suite/DESIGN.md` 第 1 章「网格货架」页面框架。
+**上游依据：** `proposal.md` 的 `local-video-mixer-mvp:FEAT-1`「管理卡槽工程」、`project-rename-copy:FEAT-1`「重命名工程」、`project-rename-copy:FEAT-2`「复制工程」；服务规范 `mixer-service-project` 的 SVC-001「工程管理」、SVC-008「重命名工程」、SVC-009「复制工程」，`mixer-service-export` 的 SVC-006「状态变化通知」；风格规范 `design-styles/edit-suite/DESIGN.md` 第 1 章「网格货架」页面框架。
```

## 2. 页面数据需求

| 变更 | 实体 | 字段 | 含义与取值 | 页面用途 |
|:---|:---|:---|:---|:---|
| 修改 | `Project` | `name` | | 工程块标题，删除确认弹窗与重命名弹窗的对象名，重命名弹窗输入框的预填值，生成新工程默认名时排除已用名称 |
| 修改 | `Project` | `status` | | 工程块的状态标记，决定重命名按钮与删除按钮是否可用 |
| 修改 | `Project` | `updatedAt` | | 工程块的更新时间；列表按它倒序排列；重命名成功后据此重新排序 |

## 3. 状态模型

### 3.1 状态取值

#### ProjectStatus — 工程状态

| 变更 | 取值 | 含义 | 可用操作与切换条件 |
|:---|:---|:---|:---|
| 修改 | `DRAFT` | | 可以打开、重命名、复制、删除 |
| 修改 | `RENDERING` | | 可以打开（编辑页处于锁定状态）、复制（`project-rename-copy:FEAT-2/BR-06`）；禁止重命名（`project-rename-copy:FEAT-1/BR-04`）；禁止删除（`local-video-mixer-mvp:FEAT-1/BR-03`）；收到「状态变化通知」后切换为通知中的状态 |
| 修改 | `EXPORTED` | | 可以打开、重命名、复制、删除 |
| 修改 | `RENDER_FAILED` | | 可以打开、重命名、复制、删除 |

#### ListState — 列表读取状态（仅本页）

| 变更 | 取值 | 含义 | 可用操作与切换条件 |
|:---|:---|:---|:---|
| 修改 | `loaded` | | 可以新建、打开、重命名、复制、删除工程 |

### 3.2 状态画面

| 变更 | 画面 | 名称 | 展示的状态 |
|:---|:---|:---|:---|
| 修改 | `PAGE-001@loaded` | | `loaded`；工程块覆盖 `DRAFT`、`RENDERING`、`EXPORTED`、`RENDER_FAILED`；一个工程块处于悬停状态，显示重命名、复制、删除按钮 |
| 锚点 | `PAGE-001@name-duplicate` | | |
| 新增 | `PAGE-001@copied` | 复制工程成功 | `loaded`，`statusMessage` 为成功「已复制工程「{副本名称}」」，副本排在列表最前 |
| 新增 | `PAGE-001@rendering-locked` | 渲染中的工程块 | `loaded`，鼠标悬停在一个 `RENDERING` 工程块的禁用重命名按钮上，显示提示「渲染中的工程不能重命名」；复制按钮可以点击 |
| 修改 | `PAGE-001-001@default` | | `loaded`，`deleteTarget` 为一个 `DRAFT` 工程，弹窗下层该工程块处于悬停状态，显示重命名、复制、删除按钮 |
| 新增 | `PAGE-001-002@default` | 重命名工程 | `loaded`，`renameTarget` 为一个 `DRAFT` 工程，输入框预填该工程当前名称 |
| 新增 | `PAGE-001-002@name-duplicate` | 重命名工程重名 | `loaded`，`renameTarget` 为一个 `DRAFT` 工程，`renameError` 为重名提示 |

## 4. 组件结构与分工

```diff
-  - 局部状态：sessionId（每次进入页面新生成），listState = 'loading'（列表读取状态），isCreating = false（命名块开关），defaultName = ''（打开命名块时计算一次，命名块打开期间不变），nameError = null（命名块的名称出错提示），isSubmitting = false（新建请求进行中），deleteTarget = null（待确认删除的工程），isDeleting = false（删除请求进行中），statusMessage = null（状态栏反馈：kind、text）
+  - 局部状态：sessionId（每次进入页面新生成），listState = 'loading'（列表读取状态），isCreating = false（命名块开关），defaultName = ''（打开命名块时计算一次，命名块打开期间不变），nameError = null（命名块的名称出错提示），isSubmitting = false（新建请求进行中），deleteTarget = null（待确认删除的工程），isDeleting = false（删除请求进行中），renameTarget = null（待重命名的工程），renameError = null（重命名弹窗的名称出错提示），isRenaming = false（重命名请求进行中），isCopying = false（复制请求进行中），statusMessage = null（状态栏反馈：kind、text）
```

```diff
-  │   - 传入属性（Props） ← projects, listState, isCreating, defaultName, nameError, isSubmitting
+  │   - 传入属性（Props） ← projects, listState, isCreating, defaultName, nameError, isSubmitting, isCopying
```

```diff
   │   ├── ProjectCard（key = project.id；仅当 listState = loaded 时显示）
-  │   │   - 传入属性（Props） ← project
-  │   │   - 触发事件（Emits） → open(projectId), requestDelete(project)
+  │   │   - 传入属性（Props） ← project, isSubmitting, isCopying
+  │   │   - 触发事件（Emits） → open(projectId), requestRename(project), copy(projectId), requestDelete(project)
```

```diff
   │   - 触发事件（Emits） → undo()
+  ├── RenameProjectModal（当 renameTarget 不为空时显示）
+  │   - 传入属性（Props） ← project, renameError, isRenaming
+  │   - 触发事件（Emits） → nameInput(), confirm(name), cancel()
+  │   - 局部状态：name = project.name（输入框内容）
   └── DeleteConfirmModal（当 deleteTarget 不为空时显示）
```

```diff
-- 焦点控制：子组件对外提供聚焦方法，`ProjectListPage` 通过 `ProjectGrid` 转发调用：`AppHeader.focusNewProject()`、`NewProjectDraft.focusInput(selectAll)`、`ProjectCard.focus()`、`ProjectCard.focusDelete()`（按 `projectId` 定位工程块）。
+- 焦点控制：子组件对外提供聚焦方法，`ProjectListPage` 通过 `ProjectGrid` 转发调用：`AppHeader.focusNewProject()`、`NewProjectDraft.focusInput(selectAll)`、`ProjectCard.focus()`、`ProjectCard.focusRename()`、`ProjectCard.focusDelete()`（按 `projectId` 定位工程块）；`ProjectListPage` 直接调用 `RenameProjectModal.focusInput(selectAll)`。
```

## 5. 界面元素

| 变更 | 标注 | 元素 | 依赖数据 | 显示规则 | 操作 | 关联规则 |
|:---|:---|:---|:---|:---|:---|:---|
| 修改 | `ProjectCard` | | | ① `listState ≠ loaded` → 网格不显示任何工程块，也不显示占位块<br>② 按 `updatedAt` 倒序从左到右、从上到下排列；每行 4 块，列宽平分<br>③ 工程块是一个按钮，可以用 Tab 聚焦，回车或空格等同点击；重命名、复制、删除按钮与工程块是并列的兄弟元素，不嵌套在工程块按钮内<br>④ `isSubmitting = true` → 禁用；其他情况下任何 `status` 都可以点击 | | |
| 锚点 | `ProjectCard.updatedAt` | | | | | |
| 新增 | `ProjectCard.rename` | 重命名图标按钮 | `project.status` | ① 只在该工程块悬停或内部有焦点时显示<br>② 隐藏时只做视觉隐藏（透明且不响应指针），保持可以用 Tab 聚焦<br>③ `status = RENDERING` → 禁用，悬停提示「渲染中的工程不能重命名」挂在按钮的外层元素上（禁用按钮本身收不到鼠标事件）<br>④ 其他 → 可以点击 | E-CARD-03 | project-rename-copy:FEAT-1/BR-04 |
| 新增 | `ProjectCard.copy` | 复制图标按钮 | `isCopying` | ① 只在该工程块悬停或内部有焦点时显示<br>② 隐藏时只做视觉隐藏（透明且不响应指针），保持可以用 Tab 聚焦<br>③ `isCopying = true` → 禁用<br>④ 其他 → 可以点击；任何 `status` 都可以点击 | E-CARD-04 | project-rename-copy:FEAT-2/BR-06 |
| 锚点 | `DeleteConfirmModal.confirm` | | | | | |
| 新增 | `RenameProjectModal.title` | 弹窗标题 | — | 固定显示「重命名工程」 | — | — |
| 新增 | `RenameProjectModal.nameInput` | 「工程名称」输入框 | `name`、`renameError`、`isRenaming` | ① `renameError` 不为空 → 输入框呈出错状态（`aria-invalid="true"`）<br>② `isRenaming = true` → 禁用<br>③ 其他 → 可以输入；按回车触发确认；输入法正在组字（候选词未上屏）时，回车交给输入法，不触发确认；失去焦点不触发任何操作 | E-RPM-01 · E-RPM-03 | project-rename-copy:FEAT-1/BR-01 · project-rename-copy:FEAT-1/BR-02 |
| 新增 | `RenameProjectModal.nameError` | 名称出错提示 | `renameError` | ① `renameError` 不为空 → 在输入框下方显示该文案<br>② 其他 → 不显示 | — | project-rename-copy:FEAT-1/BR-01 · project-rename-copy:FEAT-1/BR-02 |
| 新增 | `RenameProjectModal.cancel` | 「取消」文字按钮 | `isRenaming` | ① `isRenaming = true` → 禁用<br>② 其他 → 可以点击；弹窗内任意位置按 `Esc` 等同点击，输入法正在组字（候选词未上屏）时 `Esc` 交给输入法 | E-RPM-02 | — |
| 新增 | `RenameProjectModal.confirm` | 「重命名」次要按钮 | `isRenaming` | ① `isRenaming = true` → 禁用，文案改为「重命名中…」<br>② 其他 → 可以点击 | E-RPM-03 | project-rename-copy:FEAT-1/BR-05 |

## 6. 操作与时序

### 6.1 用户操作

| 变更 | 事件 | 操作 | 前置条件 | 后端能力 | 成功后 | 失败后 |
|:---|:---|:---|:---|:---|:---|:---|
| 锚点 | E-CARD-02 | | | | | |
| 新增 | E-CARD-03 | 请求重命名工程 | `project.status ≠ RENDERING`（`project-rename-copy:FEAT-1/BR-04`） | — | 把 `renameTarget` 设为该工程，弹出重命名工程弹窗 | — |
| 新增 | E-CARD-04 | 复制工程 | `isCopying = false` | 复制工程（`SVC-009`），入参 `project.id`；返回副本 `Project` | ① 先把 `isCopying` 设为 `true`，再调用后端<br>② 后端成功：同时执行：把返回的副本插入 `projects` 最前；`statusMessage` 设为成功「已复制工程「{副本名称}」」（`project-rename-copy:FEAT-2/BR-03`、`project-rename-copy:FEAT-2/BR-08`）<br>成功与失败都把 `isCopying` 设为 `false` | 按错误码设置 `statusMessage`（出错）：<br>① `ERR_NOT_FOUND` →「工程已不存在」，从 `projects` 移除该工程，焦点按 E-DCM-02 成功后第 ③ 步移动<br>② 其他错误 →「复制工程失败，请重试」，列表不变（`project-rename-copy:FEAT-2/BR-07`） |
| 锚点 | E-DCM-02 | | | | | |
| 新增 | E-RPM-01 | 输入新名称 | `isRenaming = false` | — | ① `RenameProjectModal` 更新局部 `name`，并触发 `nameInput()`<br>② `ProjectListPage` 在 `renameError` 不为空时清空 | — |
| 新增 | E-RPM-02 | 取消重命名 | `isRenaming = false` | — | 把 `renameTarget` 设为空，关闭弹窗；焦点回到该工程块的重命名按钮 | — |
| 新增 | E-RPM-03 | 确认重命名 | `isRenaming = false` | 重命名工程（`SVC-008`），入参 `renameTarget.id` 与去除首尾空白后的 `name`；返回更新后的 `Project` | ① `RenameProjectModal` 触发 `confirm(name)`<br>② `ProjectListPage` 判断：`name` 去除首尾空白后为空时，`renameError` 设为「工程名称不能为空」，焦点留在输入框，不调用后端（`project-rename-copy:FEAT-1/BR-01`）<br>③ 否则 `ProjectListPage` 先把 `isRenaming` 设为 `true`，再调用后端<br>④ 后端成功：同时执行：用返回的 `Project` 更新 `projects` 中该工程的 `name`、`updatedAt`，并按 `updatedAt` 倒序重新排列；把 `renameTarget` 设为空并关闭弹窗；返回的 `updatedAt` 与 `renameTarget.updatedAt` 相同（名称未修改）时 `statusMessage` 保持原值，否则设为成功「已重命名为「{name}」」（`project-rename-copy:FEAT-1/BR-03`、`project-rename-copy:FEAT-1/BR-06`）<br>⑤ 焦点移到该工程块<br>成功与失败都把 `isRenaming` 设为 `false` | ① `ERR_NAME_DUPLICATE`：`renameError` 设为「工程名称已存在，请换一个名称」，`isRenaming` 设为 `false` 后调用 `RenameProjectModal.focusInput(true)`，焦点移到输入框并全选文字（`project-rename-copy:FEAT-1/BR-02`）<br>② `ERR_NAME_EMPTY`：`renameError` 设为「工程名称不能为空」，焦点处理同 ①<br>③ `ERR_PROJECT_LOCKED`：同时执行：把 `renameTarget` 设为空并关闭弹窗；`statusMessage` 设为出错「工程正在渲染，不能重命名」；焦点回到该工程块的重命名按钮（`project-rename-copy:FEAT-1/BR-04`）<br>④ `ERR_NOT_FOUND`：同时执行：把 `renameTarget` 设为空并关闭弹窗；从 `projects` 移除该工程；`statusMessage` 设为出错「工程已不存在」；焦点按 E-DCM-02 成功后第 ③ 步移动<br>⑤ 其他错误：`renameError` 设为「重命名失败，请重试」，弹窗保持打开，焦点处理同 ① |

### 6.2 页面生命周期与系统事件

| 变更 | 时机 | 页面行为 |
|:---|:---|:---|
| 修改 | 进入页面（含从编辑页返回） | ① 生成新的 `sessionId`；把 `listState` 设为 `loading`，清空 `projectStore.projects`，`isCreating` 设为 `false`，`deleteTarget` 设为空，`renameTarget` 设为空，`isRenaming`、`isCopying` 设为 `false`<br>② 订阅「状态变化通知」（`mixer-service-export` SVC-006）<br>③ 调用获取工程列表（`SVC-001`）；成功后把结果写入 `projectStore.projects`，`listState` 设为 `loaded`，`statusMessage` 设为空<br>④ 失败时 `listState` 设为 `failed`，`statusMessage` 设为出错「读取工程失败：{错误摘要}」<br>每次进入都重新读取，保证排序反映最新的 `updatedAt` |
| 锚点 | 命名块打开时 | |
| 新增 | 重命名工程弹窗打开时 | 把 `isRenaming` 设为 `false`、`renameError` 设为空；`RenameProjectModal` 的 `name` 设为 `renameTarget.name`；焦点移到输入框并全选文字 |

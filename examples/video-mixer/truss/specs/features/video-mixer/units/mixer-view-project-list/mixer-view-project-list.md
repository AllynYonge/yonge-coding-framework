# mixer-view-project-list 页面实现规范

## 1. 阅读指引

**页面目标：** 以网格展示全部本地混剪工程（`Project`），让用户新建工程、打开工程、重命名工程、复制工程或删除工程；本页是应用的入口页。

| 编号 | 名称 | 类型 | 打开条件 | 关闭条件 |
|:---|:---|:---|:---|:---|
| PAGE-001 | 工程列表页 | 页面 | 应用启动后默认进入，路由 `/`；用户在工程编辑页点击「全部工程」返回 | 用户打开工程（E-CARD-01）或新建工程成功（E-NPD-02）后跳转到工程编辑页 |
| PAGE-001-001 | 删除工程确认弹窗 | 弹窗 | 用户点击工程块的删除按钮（E-CARD-02） | 用户取消（E-DCM-01），或确认删除结束（E-DCM-02） |
| PAGE-001-002 | 重命名工程弹窗 | 弹窗 | 用户点击工程块的重命名按钮（E-CARD-03） | 用户取消（E-RPM-02），或确认重命名结束（E-RPM-03） |

**上游依据：** `proposal.md` 的 [`local-video-mixer-mvp:FEAT-1`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)「管理卡槽工程」、[`project-rename-copy:FEAT-1`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)「重命名工程」、[`project-rename-copy:FEAT-2`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)「复制工程」；服务规范 `mixer-service-project` 的 SVC-001「工程管理」、SVC-008「重命名工程」、SVC-009「复制工程」，`mixer-service-export` 的 SVC-006「状态变化通知」；风格规范 `design-styles/edit-suite/DESIGN.md` 第 1 章「网格货架」页面框架。

## 2. 页面数据需求

| 实体 | 字段 | 含义与取值 | 页面用途 |
|:---|:---|:---|:---|
| `Project` | `id` | 工程唯一标识 | 列表渲染的 key，打开、删除工程的入参 |
| `Project` | `name` | 工程名称，本地唯一 | 工程块标题，删除确认弹窗与重命名弹窗的对象名，重命名弹窗输入框的预填值，生成新工程默认名时排除已用名称 |
| `Project` | `status` | 工程状态（`ProjectStatus`，取值见第 3 章） | 工程块的状态标记，决定重命名按钮与删除按钮是否可用 |
| `Project` | `updatedAt` | 最后更新时间（毫秒时间戳） | 工程块的更新时间；列表按它倒序排列；重命名成功后据此重新排序 |
| `Project` | `slotDurationsMs` | 运行时字段，由 SVC-001「获取工程列表」汇总：按卡槽 `order` 升序，每项为该卡槽全部片段时长之和（毫秒），没有片段的卡槽为 0 | 工程块的迷你时长标尺、总时长与卡槽数 |

## 3. 状态模型

### 3.1 状态取值

#### ProjectStatus — 工程状态

状态流转见 `proposal.md` 第三章 3.1「混剪工程状态与规则」。

| 取值 | 含义 | 可用操作与切换条件 |
|:---|:---|:---|
| `DRAFT` | 草稿 | 可以打开、重命名、复制、删除 |
| `RENDERING` | 渲染中 | 可以打开（编辑页处于锁定状态）、复制（[`project-rename-copy:FEAT-2/BR-06`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)）；禁止重命名（[`project-rename-copy:FEAT-1/BR-04`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)）；禁止删除（[`local-video-mixer-mvp:FEAT-1/BR-03`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）；收到「状态变化通知」后切换为通知中的状态 |
| `EXPORTED` | 已导出 | 可以打开、重命名、复制、删除 |
| `RENDER_FAILED` | 渲染失败 | 可以打开、重命名、复制、删除 |

#### ListState — 列表读取状态（仅本页）

| 取值 | 含义 | 可用操作与切换条件 |
|:---|:---|:---|
| `loading` | 正在读取工程列表 | 进入页面或点击「重试」时进入；读取成功切换为 `loaded`，失败切换为 `failed` |
| `loaded` | 列表已读取 | 可以新建、打开、重命名、复制、删除工程 |
| `failed` | 读取失败 | 只能点击「重试」 |

### 3.2 状态画面

| 画面 | 名称 | 展示的状态 |
|:---|:---|:---|
| `PAGE-001@loaded` | 工程列表 | `loaded`；工程块覆盖 `DRAFT`、`RENDERING`、`EXPORTED`、`RENDER_FAILED`；一个工程块处于悬停状态，显示重命名、复制、删除按钮 |
| `PAGE-001@empty` | 还没有工程 | `loaded`，工程列表为空 |
| `PAGE-001@creating` | 新建工程命名 | `loaded`，`isCreating = true`，命名块预填默认名 |
| `PAGE-001@name-duplicate` | 新建工程重名 | `loaded`，`isCreating = true`，`nameError` 为重名提示 |
| `PAGE-001@copied` | 复制工程成功 | `loaded`，`statusMessage` 为成功「已复制工程「{副本名称}」」，副本排在列表最前 |
| `PAGE-001@rendering-locked` | 渲染中的工程块 | `loaded`，鼠标悬停在一个 `RENDERING` 工程块的禁用重命名按钮上，显示提示「渲染中的工程不能重命名」；复制按钮可以点击 |
| `PAGE-001@loading` | 正在读取 | `loading` |
| `PAGE-001@load-failed` | 读取失败 | `failed` |
| `PAGE-001-001@default` | 删除工程确认 | `loaded`，`deleteTarget` 为一个 `DRAFT` 工程，弹窗下层该工程块处于悬停状态，显示重命名、复制、删除按钮 |
| `PAGE-001-002@default` | 重命名工程 | `loaded`，`renameTarget` 为一个 `DRAFT` 工程，输入框预填该工程当前名称 |
| `PAGE-001-002@name-duplicate` | 重命名工程重名 | `loaded`，`renameTarget` 为一个 `DRAFT` 工程，`renameError` 为重名提示 |

## 4. 组件结构与分工

```text
ProjectListPage
  - 局部状态：sessionId（每次进入页面新生成），listState = 'loading'（列表读取状态），isCreating = false（命名块开关），defaultName = ''（打开命名块时计算一次，命名块打开期间不变），nameError = null（命名块的名称出错提示），isSubmitting = false（新建请求进行中），deleteTarget = null（待确认删除的工程），isDeleting = false（删除请求进行中），renameTarget = null（待重命名的工程），renameError = null（重命名弹窗的名称出错提示），isRenaming = false（重命名请求进行中），isCopying = false（复制请求进行中），statusMessage = null（状态栏反馈：kind、text）
  - 订阅全局状态（store）：projectStore（projects）
  ├── AppHeader
  │   - 传入属性（Props） ← listState
  │   - 触发事件（Emits） → newProject()
  ├── ShelfInfoBar
  │   - 传入属性（Props） ← listState, projectCount
  ├── ProjectGrid
  │   - 传入属性（Props） ← projects, listState, isCreating, defaultName, nameError, isSubmitting, isCopying
  │   - 触发事件（Emits） → 透传子组件的全部事件
  │   ├── NewProjectDraft（当 isCreating = true 时显示，固定在网格第一格）
  │   │   - 传入属性（Props） ← defaultName, nameError, isSubmitting
  │   │   - 触发事件（Emits） → nameInput(), submit(name), cancel()
  │   │   - 局部状态：name = defaultName（输入框内容）
  │   ├── ProjectCard（key = project.id；仅当 listState = loaded 时显示）
  │   │   - 传入属性（Props） ← project, isSubmitting, isCopying
  │   │   - 触发事件（Emits） → open(projectId), requestRename(project), copy(projectId), requestDelete(project)
  │   ├── EmptyState（当 listState = loaded、projects 为空且 isCreating = false 时显示）
  │   │   - 触发事件（Emits） → newProject()
  │   └── LoadError（当 listState = failed 时显示）
  │       - 触发事件（Emits） → retry()
  ├── StatusBar（共用组件，与 mixer-view-editor 共用）
  │   - 传入属性（Props） ← message（{ kind: ok | bad | 空, text } 或空）, facts（页面拼好的文字，可为空）, canUndo
  │   - 触发事件（Emits） → undo()
  ├── RenameProjectModal（当 renameTarget 不为空时显示）
  │   - 传入属性（Props） ← project, renameError, isRenaming
  │   - 触发事件（Emits） → nameInput(), confirm(name), cancel()
  │   - 局部状态：name = project.name（输入框内容）
  └── DeleteConfirmModal（当 deleteTarget 不为空时显示）
      - 传入属性（Props） ← project, isDeleting
      - 触发事件（Emits） → confirm(), cancel()

projectStore
  - 字段：projects（按 updatedAt 倒序）
```

- 全部后端调用与调用结果的处理都由 `ProjectListPage` 执行；子组件只显示数据并触发事件。
- 焦点控制：子组件对外提供聚焦方法，`ProjectListPage` 通过 `ProjectGrid` 转发调用：`AppHeader.focusNewProject()`、`NewProjectDraft.focusInput(selectAll)`、`ProjectCard.focus()`、`ProjectCard.focusRename()`、`ProjectCard.focusDelete()`（按 `projectId` 定位工程块）；`ProjectListPage` 直接调用 `RenameProjectModal.focusInput(selectAll)`。
- 过期结果：每次调用后端都记下发起时的 `sessionId`；返回时 `sessionId` 已变化（已离开页面），丢弃该返回结果，不更新任何状态，也不跳转。
- `defaultName` 由 `ProjectListPage` 在打开命名块时计算：「未命名工程 N」，N 取使该名称不与 `projects` 中任何 `name` 相同的最小正整数。
- `StatusBar` 的 `message` 传入 `statusMessage`；`statusMessage` 为空时本页传入 `{ kind: 空, text: 「工程保存在本机，不联网」 }`。本页没有可撤销的操作，`canUndo` 恒为 `false`。
- 时长合计：先把毫秒数相加，最后再四舍五入到秒。
- 「{错误摘要}」指后端错误返回中的说明文字。

## 5. 界面元素

| 标注 | 元素 | 依赖数据 | 显示规则 | 操作 | 关联规则 |
|:---|:---|:---|:---|:---|:---|
| `AppHeader.title` | 页面标题 | — | 固定显示「全部工程」 | — | — |
| `AppHeader.newProject` | 「新建工程」主要按钮 | `listState` | ① `listState ≠ loaded` → 禁用<br>② 其他 → 可以点击；页面上唯一的主要按钮 | E-HDR-01 | — |
| `ShelfInfoBar` | 排序说明条 | `listState`、`projects` | ① `listState = loading` → 左侧显示「正在读取工程…」，右侧不显示<br>② `listState = failed` → 左侧显示「按最近更新时间排列」，右侧不显示<br>③ 其他 → 左侧显示「按最近更新时间排列」，右侧显示「{工程数} 个工程」 | — | [local-video-mixer-mvp:FEAT-1/BR-08](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `NewProjectDraft` | 新建工程命名块 | `isCreating` | ① 打开时出现在网格第一格，其余工程块顺延；块高与工程块相同<br>② 块内从上到下：标签「工程名称」、名称输入框、出错提示（有时显示）、右对齐的「取消」「创建」按钮<br>③ 打开后焦点在名称输入框，预填的默认名全部选中 | — | — |
| `NewProjectDraft.nameInput` | 「工程名称」输入框 | `name`、`nameError`、`isSubmitting` | ① `nameError` 不为空 → 输入框呈出错状态（`aria-invalid="true"`）<br>② `isSubmitting = true` → 禁用<br>③ 其他 → 可以输入；按回车触发创建，按 `Esc` 触发取消；输入法正在组字（候选词未上屏）时，回车与 `Esc` 交给输入法，不触发创建或取消；失去焦点不触发任何操作 | E-NPD-01 · E-NPD-02 · E-NPD-03 | [local-video-mixer-mvp:FEAT-1/BR-02](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `NewProjectDraft.nameError` | 名称出错提示 | `nameError` | ① `nameError` 不为空 → 在输入框下方显示该文案<br>② 其他 → 不显示 | — | [local-video-mixer-mvp:FEAT-1/BR-02](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `NewProjectDraft.cancel` | 「取消」文字按钮 | `isSubmitting` | ① `isSubmitting = true` → 禁用<br>② 其他 → 可以点击 | E-NPD-03 | — |
| `NewProjectDraft.create` | 「创建」次要按钮 | `isSubmitting` | ① `isSubmitting = true` → 禁用，文案改为「创建中…」<br>② 其他 → 可以点击 | E-NPD-02 | — |
| `ProjectCard` | 工程块 | `project`、`projects`、`listState` | ① `listState ≠ loaded` → 网格不显示任何工程块，也不显示占位块<br>② 按 `updatedAt` 倒序从左到右、从上到下排列；每行 4 块，列宽平分<br>③ 工程块是一个按钮，可以用 Tab 聚焦，回车或空格等同点击；重命名、复制、删除按钮与工程块是并列的兄弟元素，不嵌套在工程块按钮内<br>④ `isSubmitting = true` → 禁用；其他情况下任何 `status` 都可以点击 | E-CARD-01 | [local-video-mixer-mvp:FEAT-1/BR-08](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `ProjectCard.name` | 工程名称 | `project.name` | ① 单行显示，超出块宽时末尾截断<br>② 悬停时显示完整名称提示 | — | — |
| `ProjectCard.miniRuler` | 迷你时长标尺 | `project.slotDurationsMs` | 每个卡槽一段，按卡槽顺序从左到右排列；时长为 0 的段画成虚线框。设段数为 n、标尺宽为 W，按顺序判断：<br>① n = 0 → 整条画成一个虚线框<br>② 全部段时长都为 0 → 段间留 1px 缝，各段等宽<br>③ n × 4px + (n − 1) × 1px ≤ W → 段间留 1px 缝，可分配宽度为 W − (n − 1) × 1px；按时长比例算出的宽度不足 4px 的段取 4px，其余段按时长比例分配剩下的宽度<br>④ 其他 → 不留缝、不设最小宽度，各段严格按时长比例分配 W，时长为 0 的段不画出 | — | — |
| `ProjectCard.status` | 状态标记 | `project.status` | 图标与文字同时显示：<br>① `DRAFT` → 胶片图标 +「草稿」<br>② `RENDERING` → 实心圆点 +「渲染中」<br>③ `EXPORTED` → 对勾 +「已导出」<br>④ `RENDER_FAILED` → 圆形感叹号 +「渲染失败」 | — | — |
| `ProjectCard.duration` | 工程总时长 | `project.slotDurationsMs` | 显示各项之和，格式 `HH:MM:SS`（四舍五入到秒）；为空时显示「00:00:00」 | — | [local-video-mixer-mvp:FEAT-1/BR-06](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `ProjectCard.slotCount` | 卡槽数 | `project.slotDurationsMs` | ① 长度大于 0 → 「{长度} 个卡槽」<br>② 长度为 0 → 「还没有卡槽」 | — | — |
| `ProjectCard.updatedAt` | 更新时间 | `project.updatedAt` | ① 今天 → 「今天 HH:mm」<br>② 昨天 → 「昨天 HH:mm」<br>③ 今年更早 → 「M 月 D 日」<br>④ 其他 → 「YYYY 年 M 月 D 日」 | — | — |
| `ProjectCard.rename` | 重命名图标按钮 | `project.status` | ① 只在该工程块悬停或内部有焦点时显示<br>② 隐藏时只做视觉隐藏（透明且不响应指针），保持可以用 Tab 聚焦<br>③ `status = RENDERING` → 禁用，悬停提示「渲染中的工程不能重命名」挂在按钮的外层元素上（禁用按钮本身收不到鼠标事件）<br>④ 其他 → 可以点击 | E-CARD-03 | [project-rename-copy:FEAT-1/BR-04](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程) |
| `ProjectCard.copy` | 复制图标按钮 | `isCopying` | ① 只在该工程块悬停或内部有焦点时显示<br>② 隐藏时只做视觉隐藏（透明且不响应指针），保持可以用 Tab 聚焦<br>③ `isCopying = true` → 禁用<br>④ 其他 → 可以点击；任何 `status` 都可以点击 | E-CARD-04 | [project-rename-copy:FEAT-2/BR-06](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程) |
| `ProjectCard.delete` | 删除图标按钮 | `project.status` | ① 只在该工程块悬停或内部有焦点时显示<br>② 隐藏时只做视觉隐藏（透明且不响应指针），保持可以用 Tab 聚焦<br>③ `status = RENDERING` → 禁用，悬停提示「渲染中的工程不能删除」挂在按钮的外层元素上（禁用按钮本身收不到鼠标事件）<br>④ 其他 → 可以点击 | E-CARD-02 | [local-video-mixer-mvp:FEAT-1/BR-03](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `EmptyState` | 空状态 | `listState`、`projects`、`isCreating` | 虚线框内依次显示：标题「还没有工程」、说明「点击「新建工程」开始创作」、次要按钮「新建工程」 | E-EMPTY-01 | — |
| `LoadError` | 读取失败提示 | `listState` | 显示出错提示条：「读取工程失败」，下方次要按钮「重试」 | E-LE-01 | — |
| `StatusBar.message` | 状态栏反馈 | `statusMessage` | ① `statusMessage` 为空 → 显示页面传入的「工程保存在本机，不联网」<br>② `kind = ok` → 对勾 + 文案<br>③ `kind = bad` → 圆形感叹号 + 文案，出错样式<br>④ 新反馈替换旧反馈，不自动消失 | — | — |
| `StatusBar.facts` | 状态栏统计 | `listState`、`projects` | ① `listState = loaded` → 「{工程数} 个工程 · 合计 {全部工程总时长 HH:MM:SS}」<br>② 其他 → 不显示 | — | — |
| `DeleteConfirmModal.title` | 弹窗标题 | `project.name` | 显示「删除工程「{name}」？」；最多两行，超出时末尾截断 | — | — |
| `DeleteConfirmModal.message` | 后果说明 | — | 固定显示「工程数据将被永久删除，本地素材文件和已导出的视频不受影响。删除后无法恢复。」 | — | [local-video-mixer-mvp:FEAT-1/BR-04](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) · [local-video-mixer-mvp:FEAT-1/BR-09](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `DeleteConfirmModal.cancel` | 「取消」次要按钮 | `isDeleting` | ① 弹窗打开时焦点在此按钮<br>② `isDeleting = true` → 禁用<br>③ 其他 → 可以点击；按 `Esc` 等同点击 | E-DCM-01 | — |
| `DeleteConfirmModal.confirm` | 「删除工程」危险按钮 | `isDeleting` | ① `isDeleting = true` → 禁用，文案改为「删除中…」<br>② 其他 → 可以点击 | E-DCM-02 | [local-video-mixer-mvp:FEAT-1/BR-04](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `RenameProjectModal.title` | 弹窗标题 | — | 固定显示「重命名工程」 | — | — |
| `RenameProjectModal.nameInput` | 「工程名称」输入框 | `name`、`renameError`、`isRenaming` | ① `renameError` 不为空 → 输入框呈出错状态（`aria-invalid="true"`）<br>② `isRenaming = true` → 禁用<br>③ 其他 → 可以输入；按回车触发确认；输入法正在组字（候选词未上屏）时，回车交给输入法，不触发确认；失去焦点不触发任何操作 | E-RPM-01 · E-RPM-03 | [project-rename-copy:FEAT-1/BR-01](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程) · [project-rename-copy:FEAT-1/BR-02](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程) |
| `RenameProjectModal.nameError` | 名称出错提示 | `renameError` | ① `renameError` 不为空 → 在输入框下方显示该文案<br>② 其他 → 不显示 | — | [project-rename-copy:FEAT-1/BR-01](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程) · [project-rename-copy:FEAT-1/BR-02](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程) |
| `RenameProjectModal.cancel` | 「取消」文字按钮 | `isRenaming` | ① `isRenaming = true` → 禁用<br>② 其他 → 可以点击；弹窗内任意位置按 `Esc` 等同点击，输入法正在组字（候选词未上屏）时 `Esc` 交给输入法 | E-RPM-02 | — |
| `RenameProjectModal.confirm` | 「重命名」次要按钮 | `isRenaming` | ① `isRenaming = true` → 禁用，文案改为「重命名中…」<br>② 其他 → 可以点击 | E-RPM-03 | [project-rename-copy:FEAT-1/BR-05](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程) |

## 6. 操作与时序

### 6.1 用户操作

| 事件 | 操作 | 前置条件 | 后端能力 | 成功后 | 失败后 |
|:---|:---|:---|:---|:---|:---|
| E-HDR-01 · E-EMPTY-01 | 打开新建工程命名块 | `listState = loaded` | — | ① `isCreating = false` 时：`ProjectListPage` 计算 `defaultName`，把 `isCreating` 设为 `true`<br>② `isCreating = true` 时：焦点移到命名块的输入框 | — |
| E-NPD-01 | 输入工程名称 | `isSubmitting = false` | — | ① `NewProjectDraft` 更新局部 `name`，并触发 `nameInput()`<br>② `ProjectListPage` 在 `nameError` 不为空时清空 | — |
| E-NPD-02 | 创建工程 | `isSubmitting = false` | 新建工程（`SVC-001`），入参为去除首尾空白后的 `name`；返回新建的 `Project` | ① `NewProjectDraft` 触发 `submit(name)`<br>② `ProjectListPage` 判断：`name` 去除首尾空白后为空时，`nameError` 设为「工程名称不能为空」，焦点留在输入框，不调用后端<br>③ 否则 `ProjectListPage` 先把 `isSubmitting` 设为 `true`，再调用后端<br>④ 后端成功：跳转到工程编辑页 `/editor/{新工程 id}` | ① `ERR_NAME_DUPLICATE`：`nameError` 设为「工程名称已存在，请换一个名称」，焦点留在输入框并全选文字（[`local-video-mixer-mvp:FEAT-1/BR-02`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）<br>② `ERR_NAME_EMPTY`：`nameError` 设为「工程名称不能为空」<br>③ 其他错误：`statusMessage` 设为出错「新建工程失败，请重试」<br>以上情况都把 `isSubmitting` 设为 `false`，命名块保持打开 |
| E-NPD-03 | 取消新建 | `isSubmitting = false` | — | 把 `isCreating` 设为 `false`；焦点回到「新建工程」按钮 | — |
| E-CARD-01 | 打开工程 | `isSubmitting = false` | — | 跳转到工程编辑页 `/editor/{project.id}` | — |
| E-CARD-02 | 请求删除工程 | `project.status ≠ RENDERING`（[`local-video-mixer-mvp:FEAT-1/BR-03`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)） | — | 把 `deleteTarget` 设为该工程，弹出删除工程确认弹窗 | — |
| E-CARD-03 | 请求重命名工程 | `project.status ≠ RENDERING`（[`project-rename-copy:FEAT-1/BR-04`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)） | — | 把 `renameTarget` 设为该工程，弹出重命名工程弹窗 | — |
| E-CARD-04 | 复制工程 | `isCopying = false` | 复制工程（`SVC-009`），入参 `project.id`；返回副本 `Project` | ① 先把 `isCopying` 设为 `true`，再调用后端<br>② 后端成功：同时执行：把返回的副本插入 `projects` 最前；`statusMessage` 设为成功「已复制工程「{副本名称}」」（[`project-rename-copy:FEAT-2/BR-03`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)、[`project-rename-copy:FEAT-2/BR-08`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)）<br>成功与失败都把 `isCopying` 设为 `false` | 按错误码设置 `statusMessage`（出错）：<br>① `ERR_NOT_FOUND` →「工程已不存在」，从 `projects` 移除该工程，焦点按 E-DCM-02 成功后第 ③ 步移动<br>② 其他错误 →「复制工程失败，请重试」，列表不变（[`project-rename-copy:FEAT-2/BR-07`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)） |
| E-DCM-01 | 取消删除 | `isDeleting = false` | — | 把 `deleteTarget` 设为空，关闭弹窗；焦点回到该工程块的删除按钮 | — |
| E-DCM-02 | 确认删除工程 | `isDeleting = false` | 删除工程（`SVC-001`），入参 `deleteTarget.id` | ① 先把 `isDeleting` 设为 `true`，再调用后端<br>② 后端成功：同时执行：从 `projects` 移除该工程；把 `deleteTarget` 设为空并关闭弹窗；`statusMessage` 设为成功「已删除工程「{name}」」<br>③ 焦点移到原位置上的工程块；原位置已没有工程块时移到上一个工程块；一个工程块都没有时移到「新建工程」按钮<br>成功与失败都把 `isDeleting` 设为 `false` | 同时执行：把 `deleteTarget` 设为空并关闭弹窗；按错误码设置 `statusMessage`（出错）：<br>① `ERR_PROJECT_LOCKED` →「工程正在渲染，不能删除」，焦点回到该工程块的删除按钮<br>② `ERR_NOT_FOUND` →「工程已不存在」，从 `projects` 移除该工程，焦点按成功后第 ③ 步移动<br>③ 其他错误 →「删除工程失败，请重试」，焦点回到该工程块的删除按钮 |
| E-RPM-01 | 输入新名称 | `isRenaming = false` | — | ① `RenameProjectModal` 更新局部 `name`，并触发 `nameInput()`<br>② `ProjectListPage` 在 `renameError` 不为空时清空 | — |
| E-RPM-02 | 取消重命名 | `isRenaming = false` | — | 把 `renameTarget` 设为空，关闭弹窗；焦点回到该工程块的重命名按钮 | — |
| E-RPM-03 | 确认重命名 | `isRenaming = false` | 重命名工程（`SVC-008`），入参 `renameTarget.id` 与去除首尾空白后的 `name`；返回更新后的 `Project` | ① `RenameProjectModal` 触发 `confirm(name)`<br>② `ProjectListPage` 判断：`name` 去除首尾空白后为空时，`renameError` 设为「工程名称不能为空」，焦点留在输入框，不调用后端（[`project-rename-copy:FEAT-1/BR-01`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)）<br>③ 否则 `ProjectListPage` 先把 `isRenaming` 设为 `true`，再调用后端<br>④ 后端成功：同时执行：用返回的 `Project` 更新 `projects` 中该工程的 `name`、`updatedAt`，并按 `updatedAt` 倒序重新排列；把 `renameTarget` 设为空并关闭弹窗；返回的 `updatedAt` 与 `renameTarget.updatedAt` 相同（名称未修改）时 `statusMessage` 保持原值，否则设为成功「已重命名为「{name}」」（[`project-rename-copy:FEAT-1/BR-03`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)、[`project-rename-copy:FEAT-1/BR-06`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)）<br>⑤ 焦点移到该工程块<br>成功与失败都把 `isRenaming` 设为 `false` | ① `ERR_NAME_DUPLICATE`：`renameError` 设为「工程名称已存在，请换一个名称」，`isRenaming` 设为 `false` 后调用 `RenameProjectModal.focusInput(true)`，焦点移到输入框并全选文字（[`project-rename-copy:FEAT-1/BR-02`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)）<br>② `ERR_NAME_EMPTY`：`renameError` 设为「工程名称不能为空」，焦点处理同 ①<br>③ `ERR_PROJECT_LOCKED`：同时执行：把 `renameTarget` 设为空并关闭弹窗；`statusMessage` 设为出错「工程正在渲染，不能重命名」；焦点回到该工程块的重命名按钮（[`project-rename-copy:FEAT-1/BR-04`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)）<br>④ `ERR_NOT_FOUND`：同时执行：把 `renameTarget` 设为空并关闭弹窗；从 `projects` 移除该工程；`statusMessage` 设为出错「工程已不存在」；焦点按 E-DCM-02 成功后第 ③ 步移动<br>⑤ 其他错误：`renameError` 设为「重命名失败，请重试」，弹窗保持打开，焦点处理同 ① |
| E-LE-01 | 重新读取工程列表 | `listState = failed` | 获取工程列表（`SVC-001`） | 同 6.2「进入页面」第 ③ 步 | 同 6.2「进入页面」第 ④ 步 |

### 6.2 页面生命周期与系统事件

| 时机 | 页面行为 |
|:---|:---|
| 进入页面（含从编辑页返回） | ① 生成新的 `sessionId`；把 `listState` 设为 `loading`，清空 `projectStore.projects`，`isCreating` 设为 `false`，`deleteTarget` 设为空，`renameTarget` 设为空，`isRenaming`、`isCopying` 设为 `false`<br>② 订阅「状态变化通知」（`mixer-service-export` SVC-006）<br>③ 调用获取工程列表（`SVC-001`）；成功后把结果写入 `projectStore.projects`，`listState` 设为 `loaded`，`statusMessage` 设为空<br>④ 失败时 `listState` 设为 `failed`，`statusMessage` 设为出错「读取工程失败：{错误摘要}」<br>每次进入都重新读取，保证排序反映最新的 `updatedAt` |
| 离开页面 | ① 取消订阅「状态变化通知」<br>② 丢弃命名块中未创建的名称，`isCreating` 设为 `false`；`statusMessage` 设为空 |
| 收到「状态变化通知」（`projectId`、`status`） | ① 在 `projects` 中按 `projectId` 查找工程；找不到时忽略本条通知<br>② 把该工程的 `status` 更新为通知中的 `status`，排列顺序不变 |
| 删除工程确认弹窗打开时 | 把 `isDeleting` 设为 `false`，焦点移到「取消」 |
| 命名块打开时 | `NewProjectDraft` 的 `name` 设为 `defaultName`；`ProjectListPage` 把 `nameError` 设为空、`isSubmitting` 设为 `false` |
| 重命名工程弹窗打开时 | 把 `isRenaming` 设为 `false`、`renameError` 设为空；`RenameProjectModal` 的 `name` 设为 `renameTarget.name`；焦点移到输入框并全选文字 |

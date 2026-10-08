# mixer-view-editor 页面实现规范

## 1. 阅读指引

**页面目标：** 在单一编辑页内完成工程（`Project`）的卡槽（`Slot`）结构搭建、片段（`Clip`）填入，并触发视频导出。

| 编号 | 名称 | 类型 | 打开条件 | 关闭条件 |
|:---|:---|:---|:---|:---|
| PAGE-001 | 工程编辑页 | 页面 | 从工程列表页点击卡片进入（携带 `project_id` 路由参数） | 用户点击「← 返回」返回工程列表页 |
| PAGE-001-001 | 导出设置弹窗 | 弹窗 | 用户点击「导出视频」（E-HDR-02）或导出失败后点击「重新导出」（E-EPM-04） | 用户点击「取消」（E-ESM-04）或开始导出成功（E-ESM-05） |
| PAGE-001-002 | 导出进度弹窗 | 弹窗 | `exportState.phase` 变为 `queued` 时自动打开 | 用户取消导出（E-EPM-01）或在完成/失败后点击「关闭」（E-EPM-03） |
| PAGE-001-003 | 删除卡槽确认弹窗 | 弹窗 | 用户点击卡槽「删除」按钮（E-SI-03） | 用户点击「取消」（E-DSC-01）或删除成功（E-DSC-02） |

**两个文件的分工：**
- `spec.md`（本文件）：数据、状态、规则、组件契约、界面元素规则、操作。所有规则只在这里定义一次。
- `prototype.html`：布局和各状态画面。其中的标注说明和「规范文档」标签页由脚本从本文件生成，禁止手工编辑。

**视觉依据：** `design-styles/night-studio/build/tailwind-theme.css`、`https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700&family=Noto+Sans+SC:wght@400;600;700&family=JetBrains+Mono:wght@400;500&display=swap`

**上游依据：** `local-video-mixer-mvp` 提案 CAP-002（卡槽编排）、CAP-003（片段填充）、CAP-004（视频导出）；后端服务规范 `mixer-service-project` 与 `mixer-service-export`；IPC 规约 `ipc.md`。

---

## 2. 页面数据需求

### 2.1 读取的数据

| 实体 | 字段 | 含义与取值 | 页面用途 |
|:---|:---|:---|:---|
| `Project` | `id` | 工程唯一标识（UUID 字符串） | 页面路由标识与全部 IPC 调用入参 |
| `Project` | `name` | 工程名称（非空字符串，最大 30 字符） | 顶栏标题展示与导出默认文件名生成 |
| `Project` | `status` | 工程生命周期状态（`ProjectStatus` 枚举） | 全局控制页面是否处于只读禁用态（BR-01、BR-06） |
| `Project` | `updated_at` | 最后更新时间戳（毫秒数） | 数据新鲜度比对 |
| `Slot` | `id` | 卡槽唯一标识（UUID 字符串） | 卡槽列表渲染 Key 与卡槽级操作入参 |
| `Slot` | `project_id` | 所属工程唯一标识 | 关联校验 |
| `Slot` | `order` | 卡槽排序序号（非负整数，升序） | 卡槽列表排序与边界移动按钮禁用判定 |
| `Slot` | `name` | 卡槽名称（默认「卡槽 N」字符串） | 卡槽头部标题展示 |
| `Clip` | `id` | 片段唯一标识（UUID 字符串） | 片段列表渲染 Key 与片段级操作入参 |
| `Clip` | `slot_id` | 所属卡槽唯一标识 | 归属卡槽关联 |
| `Clip` | `order` | 片段在卡槽内的排序序号（非负整数，升序） | 片段列表排序与边界移动按钮禁用判定 |
| `Clip` | `file_path` | 本地素材绝对路径字符串 | 文件悬浮气泡提示与导出入参 |
| `Clip` | `file_name` | 本地文件名（含扩展名） | 片段卡片主文本展示（超长截断） |
| `Clip` | `duration_ms` | 素材时长（毫秒数） | 片段时长格式化展示（`HH:mm:ss`） |
| `Clip` | `is_valid` | 素材路径有效性标志（布尔值） | 决定卡片是否展示失效告警覆盖层 |

### 2.2 只在页面运行时存在的数据

| 数据名 | 类型 | 说明 |
|:---|:---|:---|
| `isExportSettingsOpen` | 布尔值 | `EditorPage` 局部状态，控制导出设置弹窗（PAGE-001-001）显隐 |
| `slotStatus` | `SlotStatus` 枚举 | 派生状态，`editorStore` 根据卡槽内片段实时推导，不持久化保存 |
| `exportParams` | 结构体 | 导出配置：`resolution`（分辨率）、`bitrate`（码率）、`output_path`（保存路径） |
| `exportState` | 结构体 | 导出运行时状态：`phase`（阶段）、`percent`（进度 0~99）、`outputPath`（成功路径）、`errorMessage`（错误摘要） |
| `isStarting` | 布尔值 | `ExportSettingsModal` 局部状态，防止用户重复点击「开始导出」 |
| `slotPendingDelete` | `Slot` 或空 | `EditorPage` 局部状态，记录等待确认删除的卡槽；不为空时显示删除卡槽确认弹窗（PAGE-001-003） |
| `isDeleting` | 布尔值 | `DeleteSlotConfirmModal` 局部状态，防止用户重复点击「删除卡槽」 |

---

## 3. 状态模型

### 3.1 状态取值

#### ProjectStatus — 工程状态

| 枚举值 | 含义 | 页面表现与操作限制 |
|:---|:---|:---|
| `DRAFT` | 草稿状态 | 允许自由添加、删除、排序卡槽与片段，满足条件时可以导出 |
| `RENDERING` | 渲染进行中 | 页面进入只读保护态，禁止所有卡槽与片段编辑操作，顶栏展示渲染进度（BR-01、BR-06） |
| `EXPORTED` | 导出已完成 | 允许再次发起导出；任何成功的编辑操作将使工程状态转回草稿（BR-08） |
| `RENDER_FAILED` | 渲染失败 | 允许自由编辑卡槽与片段，允许再次发起导出 |
| `VALIDATING` | 路径校验中 | 工程打开时的短暂过渡态，界面所有编辑控件与导出按钮暂时禁用，不持久化 |

#### SlotStatus — 卡槽状态（派生状态，不保存）

| 枚举值 | 含义 | 推导条件 |
|:---|:---|:---|
| `EMPTY` | 卡槽为空 | `clips.length === 0` |
| `FILLED` | 卡槽正常已填充 | `clips.length > 0` 且所有片段的 `is_valid === true` |
| `PARTIAL_INVALID` | 部分片段失效 | 至少 1 个片段的 `is_valid === false`，且至少 1 个片段的 `is_valid === true` |
| `ALL_INVALID` | 全部片段失效 | `clips.length > 0` 且所有片段的 `is_valid === false` |

#### ExportPhase — 导出运行阶段（仅存在于 editorStore，不保存）

| 枚举值 | 含义 | 弹窗表现 |
|:---|:---|:---|
| `idle` | 无导出任务 | 导出进度弹窗关闭 |
| `queued` | 任务已启动排队中 | 导出进度弹窗打开，标题显示「正在导出...」，禁用关闭按钮 |
| `rendering` | 渲染执行中 | 进度弹窗展示进度条与实时百分比，允许取消导出 |
| `done` | 导出成功 | 进度弹窗展示绿色完成图标与保存路径，提供「关闭」按钮 |
| `failed` | 导出失败 | 进度弹窗展示红色错误图标与错误摘要，提供「关闭」与「重新导出」按钮 |

### 3.2 状态流转

| 状态 | 从 | 到 | 触发条件 |
|:---|:---|:---|:---|
| `ProjectStatus` | `VALIDATING` | `DRAFT` · `EXPORTED` · `RENDER_FAILED` | 页面挂载完成 `project.open` 路径校验返回（§7.2） |
| `ProjectStatus` | `DRAFT` · `EXPORTED` · `RENDER_FAILED` | `RENDERING` | 用户确认导出且 IPC `export.start` 返回成功（E-ESM-05） |
| `ProjectStatus` | `RENDERING` | `EXPORTED` | 接收到后台 `export.done` 推送事件（§7.2） |
| `ProjectStatus` | `RENDERING` | `RENDER_FAILED` | 接收到后台 `export.failed` 推送事件（§7.2） |
| `ProjectStatus` | `RENDERING` | `DRAFT` | 用户取消导出且 IPC `export.cancel` 返回成功（E-EPM-01） |
| `ProjectStatus` | `EXPORTED` | `DRAFT` | 任一边辑类 IPC 返回成功（BR-08） |
| `SlotStatus` | `EMPTY` | `FILLED` | 用户向空卡槽添加有效片段（E-CL-01） |
| `SlotStatus` | `FILLED` | `EMPTY` | 用户删除卡槽内所有片段（E-CI-03） |
| `SlotStatus` | `FILLED` | `PARTIAL_INVALID` · `ALL_INVALID` | 重新打开工程时经路径校验发现文件缺失（§7.2） |
| `SlotStatus` | `PARTIAL_INVALID` · `ALL_INVALID` | `FILLED` | 用户删除全部失效片段，或补充新片段覆盖（E-CI-03、E-CL-01） |
| `ExportPhase` | `idle` | `queued` | IPC `export.start` 调用成功（E-ESM-05） |
| `ExportPhase` | `queued` | `rendering` | 首次接收到后台 `export.progress` 推送事件（§7.2） |
| `ExportPhase` | `queued` · `rendering` | `done` | 接收到后台 `export.done` 推送事件（§7.2） |
| `ExportPhase` | `queued` · `rendering` | `failed` | 接收到后台 `export.failed` 推送事件（§7.2） |
| `ExportPhase` | `queued` · `rendering` | `idle` | IPC `export.cancel` 调用成功（E-EPM-01） |
| `ExportPhase` | `done` · `failed` | `idle` | 用户点击弹窗「关闭」或「重新导出」（E-EPM-03、E-EPM-04） |

### 3.3 状态画面

| 画面 | 名称 | 展示的状态 |
|:---|:---|:---|
| `PAGE-001@draft-normal` | 草稿编辑正常状态 | `DRAFT`、`FILLED`、`idle` |
| `PAGE-001@draft-empty` | 新建工程无卡槽 | `DRAFT`、`idle` |
| `PAGE-001@draft-invalid` | 存在失效片段与空卡槽 | `DRAFT`、`EMPTY`、`PARTIAL_INVALID`、`ALL_INVALID`、`idle` |
| `PAGE-001@exported` | 已导出状态 | `EXPORTED`、`FILLED`、`idle` |
| `PAGE-001@render-failed` | 渲染失败状态 | `RENDER_FAILED`、`FILLED`、`idle` |
| `PAGE-001@validating` | 路径校验加载中 | `VALIDATING`、`idle` |
| `PAGE-001@rendering` | 渲染进行中只读态 | `RENDERING`、`FILLED`、`rendering` |
| `PAGE-001-001@default` | 导出参数设置弹窗 | `DRAFT`、`FILLED`、`idle` |
| `PAGE-001-002@queued` | 导出任务排队中 | `RENDERING`、`queued` |
| `PAGE-001-002@rendering` | 导出渲染进行中 | `RENDERING`、`rendering` |
| `PAGE-001-002@done` | 导出渲染完成 | `EXPORTED`、`done` |
| `PAGE-001-002@failed` | 导出渲染失败 | `RENDER_FAILED`、`failed` |
| `PAGE-001-003@default` | 删除卡槽确认 | `DRAFT`、`FILLED`、`idle` |

---

## 4. 业务规则

| 编号 | 规则 |
|:---|:---|
| BR-01 | 当工程处于 `RENDERING` 或 `VALIDATING` 状态时，**严禁执行任何工程结构或内容修改操作**（包括添加卡槽、删除卡槽、移动卡槽、添加片段、删除片段、移动片段）。 |
| BR-02 | 导出前置校验条件：**工程必须包含至少 1 个卡槽，且所有卡槽的状态必须为 `FILLED`**。若存在 `EMPTY` 卡槽，禁止启动导出。 |
| BR-03 | 导出素材有效性约束：**当存在状态为 `PARTIAL_INVALID` 或 `ALL_INVALID` 的卡槽时，禁止触发导出**。用户必须删除失效片段或重新关联有效路径后方可导出。 |
| BR-04 | 素材时长计算规则：**片段直接采用本地视频完整时长**；在向卡槽添加片段时，由后台主进程解析并填充 `duration_ms`。 |
| BR-05 | 导出产物独立性规则：**同一工程可以进行多次导出，每次导出必须生成独立的文件路径，禁止静默覆盖历史导出成品**。 |
| BR-06 | 导出保护与生命周期驱动：**导出期间工程状态必须锁定为 `RENDERING` 且禁止编辑**；收到 `export.done` 时工程状态设为 `EXPORTED`；收到 `export.failed` 时设为 `RENDER_FAILED`；`export.cancel` 成功时设为 `DRAFT`。 |
| BR-07 | 素材物理安全约束：**删除工程或卡槽片段时，严禁删除磁盘上的本地原始素材文件**。 |
| BR-08 | 导出状态重置规则：**当工程状态为 `EXPORTED` 时，任何编辑类操作成功执行后，工程状态必须自动重置为 `DRAFT`**。 |
| BR-09 | 容错保持规则：**当任何编辑类后台接口返回失败时，页面端数据与工程状态必须完全保持原样不变**，禁止发生未经验证的乐观更新。 |

---

## 5. 组件契约

```
EditorPage
  Props ← 无
  Emits → 无
  局部状态：isExportSettingsOpen, slotPendingDelete
  订阅 store：editorStore（project, slots, exportState）
├── EditorHeader
  Props ← project, slots, slotStatuses, exportState
  Emits → onBack, onExport
├── SlotList
  Props ← slots, projectStatus
  Emits → onAddSlot, onDeleteSlot, onMoveSlot, onAddClips, onDeleteClip, onMoveClip
  └── SlotItem
      Props ← slot, clips, slotStatus, index, totalSlots, projectStatus
      Emits → onDelete, onMoveUp, onMoveDown, onAddClips, onDeleteClip, onMoveClip
      ├── SlotHeader
          Props ← slot, slotStatus, index, totalSlots, projectStatus
          Emits → onDelete, onMoveUp, onMoveDown
      └── ClipList
          Props ← clips, projectStatus
          Emits → onAddClips, onDeleteClip, onMoveClip
          ├── ClipItem
              Props ← clip, index, totalClips, projectStatus
              Emits → onDelete, onMoveUp, onMoveDown
          └── AddClipButton
              Props ← projectStatus
              Emits → onAddClips
├── AddSlotButton
  Props ← projectStatus
  Emits → onAddSlot
├── ExportSettingsModal
  Props ← isOpen, project
  Emits → onClose, onStartExport
  局部状态：params, isStarting
├── ExportProgressModal
    Props ← isOpen, exportState
    Emits → onCancel, onClose, onRetry
└── DeleteSlotConfirmModal
    Props ← slot, clipCount
    Emits → onCancel, onConfirm
    局部状态：isDeleting
```

**全局状态存储（editorStore）：**
- `project`：当前打开的工程主体对象（`Project`）
- `slots`：卡槽列表数组，每个元素包含其下的 `clips` 列表与派生的 `slotStatus`
- `exportState`：当前导出的运行期状态对象（`ExportState`）

---

## 6. 界面元素

| 标注 | 元素 | 依赖数据 | 显示规则 | 操作 | 规则 |
|:---|:---|:---|:---|:---|:---|
| `EditorHeader.backBtn` | 顶栏「← 返回」按钮 | 无 | ① 始终可以点击（包括渲染中状态） | E-HDR-01 | — |
| `EditorHeader.projectName` | 工程名称文本 | `project.name` | ① 展示 `project.name`<br>② 超过 30 字符截断并显示气泡提示 | — | — |
| `EditorHeader.exportBtn` | 「导出视频」按钮 | `project.status`、`slots`、`slotStatuses` | ① `project.status === 'RENDERING'` → 隐藏，替换为渲染进度文本<br>② `project.status === 'VALIDATING'` → 禁用<br>③ `slots.length === 0` → 禁用，悬浮提示「请先添加卡槽」<br>④ 存在卡槽 `slotStatus === 'EMPTY'` → 禁用，悬浮提示「存在空卡槽，请填入片段」<br>⑤ 存在卡槽 `slotStatus ∈ {'PARTIAL_INVALID', 'ALL_INVALID'}` → 禁用，悬浮提示「存在失效片段，请删除或重新关联」<br>⑥ 其他 → 按钮可用高亮 | E-HDR-02 | BR-02、BR-03 |
| `EditorHeader.renderProgress` | 顶栏渲染进度指示 | `project.status`、`exportState.percent` | ① `project.status === 'RENDERING'` → 显示「渲染中... {percent}%」<br>② 其他 → 隐藏 | — | BR-06 |
| `SlotList.emptyHint` | 卡槽列表空状态提示 | `slots` | ① `slots.length === 0` → 显示「点击下方「+ 添加卡槽」开始搭建出片结构」<br>② `slots.length > 0` → 隐藏 | — | — |
| `SlotList.addSlotBtn` | 「+ 添加卡槽」主按钮 | `project.status` | ① BR-01 成立时禁用<br>② 其他 → 可以点击 | E-SL-01 | BR-01 |
| `SlotItem.title` | 卡槽标题 | `slot.name`、`index` | ① 显示 `slot.name`（默认显示为「卡槽 {index + 1}」） | — | — |
| `SlotItem.invalidBanner` | 卡槽失效告警横幅 | `slotStatus`、`clips` | ① `slotStatus === 'PARTIAL_INVALID'` → 显示黄色告警「⚠ 存在路径失效片段」<br>② `slotStatus === 'ALL_INVALID'` → 显示红色告警「⚠ 所有片段路径均已失效」<br>③ 其他 → 隐藏 | — | BR-03 |
| `SlotItem.moveUpBtn` | 卡槽「上移」按钮 | `index`、`project.status` | ① `index === 0` 或 BR-01 成立时禁用<br>② 其他 → 可以点击 | E-SI-01 | BR-01 |
| `SlotItem.moveDownBtn` | 卡槽「下移」按钮 | `index`、`totalSlots`、`project.status` | ① `index === totalSlots - 1` 或 BR-01 成立时禁用<br>② 其他 → 可以点击 | E-SI-02 | BR-01 |
| `SlotItem.deleteBtn` | 卡槽「删除」按钮 | `project.status` | ① BR-01 成立时禁用<br>② 其他 → 可以点击 | E-SI-03 | BR-01 |
| `ClipList.addClipBtn` | 卡槽内「+ 添加片段」按钮 | `project.status` | ① BR-01 成立时禁用<br>② 其他 → 可以点击 | E-CL-01 | BR-01、BR-04 |
| `ClipItem.card` | 片段卡片容器 | `clip.is_valid` | ① `clip.is_valid === false` → 卡片呈现红色告警边框与失效覆盖层<br>② 其他 → 正常卡片样式 | — | BR-03 |
| `ClipItem.fileName` | 片段文件名 | `clip.file_name` | ① 超过 16 字符截断，悬浮气泡显示完整本地文件路径 | — | — |
| `ClipItem.duration` | 片段时长 | `clip.duration_ms`、`clip.is_valid` | ① `clip.is_valid === true` → 格式化显示 `HH:mm:ss`<br>② `clip.is_valid === false` → 显示「—」 | — | BR-04 |
| `ClipItem.moveUpBtn` | 片段「前移」按钮 | `index`、`project.status` | ① `index === 0` 或 BR-01 成立时禁用<br>② 其他 → 可以点击 | E-CI-01 | BR-01 |
| `ClipItem.moveDownBtn` | 片段「后移」按钮 | `index`、`totalClips`、`project.status` | ① `index === totalClips - 1` 或 BR-01 成立时禁用<br>② 其他 → 可以点击 | E-CI-02 | BR-01 |
| `ClipItem.deleteBtn` | 片段「删除」按钮 | `project.status` | ① BR-01 成立时禁用<br>② 其他 → 可以点击 | E-CI-03 | BR-01 |
| `ExportSettingsModal.resolutionSelect` | 分辨率下拉选择器 | `params.resolution` | ① 提供 `1920x1080`、`1280x720`、`3840x2160` 三项供单选 | E-ESM-01 | — |
| `ExportSettingsModal.bitrateSelect` | 码率下拉选择器 | `params.bitrate` | ① 提供 `4000k`、`8000k`、`16000k` 三项供单选 | E-ESM-02 | — |
| `ExportSettingsModal.outputPathInput` | 保存路径展示框 | `params.output_path` | ① 只读显示选定的完整保存路径 | — | BR-05 |
| `ExportSettingsModal.browseBtn` | 「选择路径」按钮 | 无 | ① 始终可以点击 | E-ESM-03 | — |
| `ExportSettingsModal.cancelBtn` | 导出设置「取消」按钮 | `isStarting` | ① `isStarting === true` 时禁用<br>② 其他 → 可以点击 | E-ESM-04 | — |
| `ExportSettingsModal.submitBtn` | 「开始导出」确认按钮 | `params.output_path`、`isStarting` | ① `params.output_path` 为空或 `isStarting === true` 时禁用<br>② 其他 → 可以点击 | E-ESM-05 | BR-06 |
| `ExportProgressModal.title` | 进度弹窗主标题 | `exportState.phase` | ① `queued` 或 `rendering` → 显示「正在导出...」<br>② `done` → 显示「导出完成」<br>③ `failed` → 显示「导出失败」 | — | — |
| `ExportProgressModal.closeBtn` | 弹窗右上角「✕」按钮 | `exportState.phase` | ① `queued` 或 `rendering` 时禁用<br>② `done` 或 `failed` 时可以点击 | E-EPM-03 | BR-06 |
| `ExportProgressModal.progressBar` | 渲染进度条组件 | `exportState.phase`、`percent` | ① `queued` 或 `rendering` → 显示进度条及 `{percent}%`<br>② 其他 → 隐藏 | — | — |
| `ExportProgressModal.successTip` | 导出成功结果说明 | `exportState.phase`、`outputPath` | ① `exportState.phase === 'done'` → 显示「✓ 已保存至 {outputPath}」<br>② 其他 → 隐藏 | — | BR-06 |
| `ExportProgressModal.errorTip` | 导出失败错误提示 | `exportState.phase`、`errorMessage` | ① `exportState.phase === 'failed'` → 显示「✗ 渲染失败：{errorMessage}」<br>② 其他 → 隐藏 | — | BR-06 |
| `ExportProgressModal.cancelBtn` | 「取消导出」按钮 | `exportState.phase` | ① `queued` 或 `rendering` → 显示且可以点击<br>② 其他 → 隐藏 | E-EPM-01 | BR-06 |
| `ExportProgressModal.doneCloseBtn` | 成功后「关闭」按钮 | `exportState.phase` | ① `exportState.phase === 'done'` → 显示且可以点击<br>② 其他 → 隐藏 | E-EPM-03 | — |
| `ExportProgressModal.retryBtn` | 失败后「重新导出」按钮 | `exportState.phase` | ① `exportState.phase === 'failed'` → 显示且可以点击<br>② 其他 → 隐藏 | E-EPM-04 | — |
| `DeleteSlotConfirmModal.message` | 删除确认标题与说明 | `slot.name`、`clipCount` | ① 标题显示「删除卡槽」<br>② `clipCount > 0` → 说明显示「删除「{slot.name}」及其中的 {clipCount} 个片段？本地素材文件不会被删除。」<br>③ `clipCount === 0` → 说明显示「删除「{slot.name}」？」 | — | BR-07 |
| `DeleteSlotConfirmModal.cancelBtn` | 删除确认「取消」按钮 | `isDeleting` | ① `isDeleting === true` 时禁用<br>② 其他 → 可以点击 | E-DSC-01 | — |
| `DeleteSlotConfirmModal.confirmBtn` | 「删除卡槽」确认按钮 | `isDeleting` | ① `isDeleting === true` 时禁用，文案改为「删除中...」<br>② 其他 → 可以点击 | E-DSC-02 | BR-01、BR-09 |

---

## 7. 操作与时序

### 7.1 用户操作

| 事件 | 操作 | 前置条件 | 后端能力 | 成功后 | 失败后 |
|:---|:---|:---|:---|:---|:---|
| E-HDR-01 | 返回工程列表 | 无 | — | 前端路由跳转至 `/` 工程列表页 | — |
| E-HDR-02 | 打开导出设置弹窗 | 满足 BR-02 与 BR-03，且工程不处于 `RENDERING` 或 `VALIDATING` | — | 将 `isExportSettingsOpen` 设为 `true`，弹窗打开 | — |
| E-SL-01 | 添加新卡槽 | BR-01 不成立 | 调用 `project.addSlot`（传入 `project.id`） | 将返回的新卡槽对象追加至 `slots` 数组末尾；执行 BR-08 | 执行 BR-09；弹出错误提示 Toast |
| E-SI-01 · E-SI-02 | 调整卡槽排序（上移/下移） | BR-01 不成立，且未处于边界序号 | 调用 `project.moveSlot`（传入 `slot.id` 与移动方向） | 用返回的完整卡槽列表替换当前 `slots` 数据；执行 BR-08 | 执行 BR-09；弹出错误提示 Toast |
| E-SI-03 | 请求删除指定卡槽 | BR-01 不成立 | — | 将 `slotPendingDelete` 设为该卡槽，删除卡槽确认弹窗打开 | — |
| E-CL-01 | 添加视频素材片段 | BR-01 不成立 | 先调用系统对话框 `dialog.openFiles` 获取本地文件，再调用 `project.addClips` | 后台解析 `duration_ms` 并创建记录（BR-04）；前端追加片段对象至该卡槽末尾；执行 BR-08 | 用户取消时无动作；调用失败时执行 BR-09 并弹出错误 Toast |
| E-CI-01 · E-CI-02 | 调整片段排序（前移/后移） | BR-01 不成立，且未处于边界序号 | 调用 `project.moveClip`（传入 `clip.id` 与移动方向） | 用返回的卡槽内片段列表更新对应卡槽的数据；执行 BR-08 | 执行 BR-09；弹出错误提示 Toast |
| E-CI-03 | 删除指定片段 | BR-01 不成立 | 调用 `project.deleteClip`（传入 `clip.id`） | 从对应卡槽中移除该片段对象；执行 BR-08 | 执行 BR-09；弹出错误提示 Toast |
| E-ESM-01 | 切换导出分辨率 | 无 | — | 更新本地 `params.resolution` 字段值 | — |
| E-ESM-02 | 切换导出码率 | 无 | — | 更新本地 `params.bitrate` 字段值 | — |
| E-ESM-03 | 浏览选择输出路径 | 无 | 调用系统保存对话框 `dialog.saveFile` | 用户选定路径后更新本地 `params.output_path` 字段值（BR-05） | 用户取消选择时保持原有路径不变 |
| E-ESM-04 | 关闭导出设置弹窗 | `isStarting === false` | — | 将 `isExportSettingsOpen` 设为 `false`，弹窗关闭 | — |
| E-ESM-05 | 确认启动导出任务 | `params.output_path` 非空且 `isStarting === false` | 调用 `export.start`（传入 `project.id` 与 `params`） | ① 先将 `isStarting` 设为 `true`<br>② 接口成功后将 `exportState.phase` 设为 `queued`，`project.status` 设为 `RENDERING`（BR-06）<br>③ 将 `isExportSettingsOpen` 设为 `false`，进度弹窗自动展示 | 弹出错误 Toast；将 `isStarting` 重置为 `false` |
| E-EPM-01 | 取消当前导出任务 | `exportState.phase ∈ {'queued', 'rendering'}` | 调用 `export.cancel`（传入 `project.id`） | 后台终止转码进程；前端将 `project.status` 设为 `DRAFT`，`exportState.phase` 设为 `idle`（BR-06），弹窗关闭 | 弹出错误 Toast；保持当前进度展示不变 |
| E-EPM-03 | 关闭导出结果弹窗 | `exportState.phase ∈ {'done', 'failed'}` | — | 将 `exportState.phase` 设为 `idle`，进度弹窗关闭 | — |
| E-DSC-01 | 取消删除卡槽 | `isDeleting === false` | — | 将 `slotPendingDelete` 设为空，弹窗关闭 | — |
| E-DSC-02 | 确认删除卡槽 | BR-01 不成立，且 `isDeleting === false` | 调用 `project.deleteSlot`（传入 `slot.id`） | ① 先将 `isDeleting` 设为 `true`<br>② 接口成功后从当前 `slots` 中移除该卡槽及其关联片段；执行 BR-08<br>③ 将 `slotPendingDelete` 设为空，弹窗关闭 | 执行 BR-09；将 `isDeleting` 重置为 `false`；弹窗保持打开；弹出错误提示 Toast |
| E-EPM-04 | 失败后重试导出 | `exportState.phase === 'failed'` | — | ① 先将 `exportState.phase` 设为 `idle`<br>② 再将 `isExportSettingsOpen` 设为 `true`，重新打开导出设置弹窗 | — |

### 7.2 页面生命周期与系统事件

| 时机 | 页面行为 |
|:---|:---|
| 页面挂载（进入编辑页） | ① 获取路由参数中的 `project_id`<br>② 将 `project.status` 设为 `VALIDATING`<br>③ 订阅全局导出事件监听器（`onProgress`、`onDone`、`onFailed`、`onCancelled`）<br>④ 调用 IPC `project.open` 进行工程加载与全量本地素材路径有效性校验<br>⑤ 校验成功后将工程与卡槽数据写入 `editorStore`，`project.status` 恢复为返回的实际状态 |
| 页面卸载（离开编辑页） | ① 注销并清理全局导出事件监听器，避免内存泄漏与跨页面误触发<br>② 重置编辑页局部状态 |
| 接收到 `export.progress` 事件 | ① 校验事件中的 `project_id` 是否为当前工程<br>② 将 `exportState.phase` 设为 `rendering`<br>③ 将 `exportState.percent` 更新为事件推送的进度数值 |
| 接收到 `export.done` 事件 | ① 校验事件所属工程<br>② 将 `exportState.phase` 设为 `done`，`exportState.outputPath` 记录输出产物绝对路径<br>③ 将 `project.status` 更新为 `EXPORTED`（BR-06） |
| 接收到 `export.failed` 事件 | ① 校验事件所属工程<br>② 将 `exportState.phase` 设为 `failed`，`exportState.errorMessage` 记录错误摘要信息<br>③ 将 `project.status` 更新为 `RENDER_FAILED`（BR-06） |
| 接收到 `export.cancelled` 事件 | ① 校验事件所属工程<br>② 将 `exportState.phase` 设为 `idle`<br>③ 将 `project.status` 恢复为 `DRAFT`（BR-06） |
| 导出设置弹窗打开时 | 从全局配置读取默认分辨率、默认码率及默认输出目录，结合工程名称与时间戳自动拼装初始 `output_path`；将 `isStarting` 重置为 `false` |
| 删除卡槽确认弹窗打开时 | 将 `isDeleting` 重置为 `false` |

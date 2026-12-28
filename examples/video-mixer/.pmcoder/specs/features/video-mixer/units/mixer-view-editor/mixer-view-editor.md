# mixer-view-editor 页面实现规范

## 1. 阅读指引

**页面目标：** 在一个编辑页内搭建工程（`Project`）的卡槽（`Slot`）结构、向卡槽填入片段（`Clip`）、修复失效片段，并导出 MP4。

| 编号 | 名称 | 类型 | 打开条件 | 关闭条件 |
|:---|:---|:---|:---|:---|
| PAGE-001 | 工程编辑页 | 页面 | 用户在工程列表页（`mixer-view-project-list`）打开工程（E-CARD-01）或新建工程成功（E-NPD-02），路由 `/editor/:id` | 用户点击「全部工程」（E-HDR-01、E-ELE-01）返回工程列表页 |
| PAGE-001-001 | 删除卡槽确认弹窗 | 弹窗 | 用户删除含片段的卡槽（E-SI-03） | 用户取消（E-DSC-01），或确认删除结束（E-DSC-02） |

**上游依据：** `proposal.md` [local-video-mixer-mvp:FEAT-1](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)「管理卡槽工程」、[local-video-mixer-mvp:FEAT-2](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)「导出视频」；服务规范 `mixer-service-project` 的 SVC-002～SVC-004、`mixer-service-export` 的 SVC-005～SVC-006；风格规范 `design-styles/edit-suite/DESIGN.md` 第 1 章「多窗格并列工作台」页面框架与第 3 章「关键流程」。系统文件对话框由主进程提供，接口在 `ipc.md` 定义，不属于服务规范。

## 2. 页面数据需求

| 实体 | 字段 | 含义与取值 | 页面用途 |
|:---|:---|:---|:---|
| `Project` | `id` | 工程唯一标识 | 路由参数，全部后端调用的入参，判断推送通知是否属于本工程 |
| `Project` | `name` | 工程名称 | 顶栏标题，导出文件的默认名 |
| `Project` | `status` | 工程状态（`ProjectStatus`，取值见第 3 章） | 决定编辑是否锁定、导出面板显示哪种内容 |
| `Slot` | `id` | 卡槽唯一标识 | 卡槽列表与时长标尺的 key，卡槽操作的入参 |
| `Slot` | `order` | 卡槽在工程中的位置，从 0 连续编号 | 卡槽排列顺序与两位序号（`order + 1`），移动按钮的边界判断 |
| `Slot` | `name` | 卡槽名称，默认「卡槽 N」 | 卡槽行、时长标尺、卡槽明细标题，撤销删除时按原名称恢复 |
| `Clip` | `id` | 片段唯一标识 | 片段表格的 key，片段操作的入参 |
| `Clip` | `slotId` | 所属卡槽 | 按卡槽归组片段 |
| `Clip` | `order` | 片段在卡槽内的位置，从 0 连续编号 | 片段排列顺序与序号，移动按钮的边界判断 |
| `Clip` | `filePath` | 素材文件的本地绝对路径 | 片段的「位置」列（所在目录），撤销移除时按原路径恢复 |
| `Clip` | `fileName` | 素材文件名（含扩展名） | 片段的「文件」列 |
| `Clip` | `durationMs` | 素材完整时长（毫秒），添加时解析并保存 | 片段、卡槽、工程时长，时长标尺与比例条的宽度 |
| `Clip` | `isValid` | 运行时字段，由 SVC-002 打开工程时检测：文件可访问为 `true` | 推导卡槽状态，标出失效片段 |

## 3. 状态模型

### 3.1 状态取值

#### ProjectStatus — 工程状态

状态流转见 `proposal.md` 第三章 3.1「混剪工程状态与规则」。

| 取值 | 含义 | 可用操作与切换条件 |
|:---|:---|:---|
| `DRAFT` | 草稿 | 可以编辑；导出前检查全部通过时可以导出 |
| `RENDERING` | 渲染中 | 禁止一切改变工程内容的操作，可以查看卡槽、返回列表（[`local-video-mixer-mvp:FEAT-1/BR-03`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)、[`local-video-mixer-mvp:FEAT-2/BR-03`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)）；导出面板显示进度；收到「状态变化通知」后切换为 `EXPORTED` 或 `RENDER_FAILED` |
| `EXPORTED` | 已导出 | 可以编辑、再次导出；任一编辑操作成功后，页面把它改为 `DRAFT`（`proposal.md` 3.1「已导出 → 草稿：继续编辑」） |
| `RENDER_FAILED` | 渲染失败 | 可以编辑；导出前检查全部通过时可以重新导出；编辑后保持 `RENDER_FAILED` |

#### SlotStatus — 卡槽状态

状态定义见 `proposal.md` 第三章 3.2「卡槽状态与规则」。页面按卡槽内片段的 `isValid` 推导，不保存。

| 取值 | 含义 | 可用操作与切换条件 |
|:---|:---|:---|
| `EMPTY` | 没有片段 | 阻止导出（[`local-video-mixer-mvp:FEAT-2/BR-01`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)）；添加片段成功后变为 `FILLED` |
| `FILLED` | 有片段且全部有效 | 不阻止导出 |
| `PARTIAL_INVALID` | 部分片段失效 | 阻止导出（[`local-video-mixer-mvp:FEAT-2/BR-02`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)）；重新定位或移除全部失效片段后变为 `FILLED` |
| `ALL_INVALID` | 全部片段失效 | 阻止导出（[`local-video-mixer-mvp:FEAT-2/BR-02`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)）；重新定位全部片段后变为 `FILLED`，移除全部片段后变为 `EMPTY` |

#### LoadState — 工程读取状态（仅本页）

| 取值 | 含义 | 可用操作与切换条件 |
|:---|:---|:---|
| `loading` | 正在读取工程并检测素材文件 | 只能返回列表；SVC-002 成功切换为 `ready`，失败切换为 `failed` |
| `ready` | 工程已读取 | 按 `ProjectStatus` 决定可用操作 |
| `failed` | 读取失败或工程不存在 | 只能返回列表 |

### 3.2 状态画面

| 画面 | 名称 | 展示的状态 |
|:---|:---|:---|
| `PAGE-001@issues` | 存在问题，不能导出 | `ready`、`DRAFT`；卡槽覆盖 `FILLED`、`PARTIAL_INVALID`、`ALL_INVALID`、`EMPTY`；选中 `PARTIAL_INVALID` 卡槽，一行片段处于悬停状态 |
| `PAGE-001@ready` | 可以导出 | `ready`、`DRAFT`，全部卡槽 `FILLED`；刚移除一个片段，状态栏提供「撤销」 |
| `PAGE-001@reordering` | 拖动卡槽排序 | `ready`、`DRAFT`、`FILLED`；一个卡槽正被拖到新位置，目标位置显示插入线 |
| `PAGE-001@empty-slot` | 卡槽还没有片段 | `ready`、`DRAFT`；选中 `EMPTY` 卡槽 |
| `PAGE-001@no-slot` | 工程还没有卡槽 | `ready`、`DRAFT`，没有卡槽 |
| `PAGE-001@rendering` | 渲染中，编辑锁定 | `ready`、`RENDERING`、`FILLED` |
| `PAGE-001@exported` | 导出完成 | `ready`、`EXPORTED`、`FILLED`；`exportResult` 为成功 |
| `PAGE-001@render-failed` | 渲染失败 | `ready`、`RENDER_FAILED`；`exportResult` 为失败，渲染中被移走的片段已标为 `PARTIAL_INVALID` |
| `PAGE-001@loading` | 正在打开工程 | `loading` |
| `PAGE-001@load-failed` | 工程打不开 | `failed` |
| `PAGE-001-001@default` | 删除卡槽确认 | `ready`、`DRAFT`、`FILLED`；`slotPendingDelete` 为含 2 个片段的卡槽 |

## 4. 组件结构与分工

```text
EditorPage
  - 局部状态：sessionId（每次进入页面新生成），loadState = 'loading'，selectedSlotId = null（当前卡槽），isSaving = false（编辑请求进行中），addingSlotId = null（正在读取新素材的卡槽），slotPendingDelete = null（待确认删除的卡槽），isDeleting = false，undoEntry = null（可撤销的最近一次移除），exportForm（fileName, fileNameEdited = false, fileNameError = null, resolution, outputDir），isStarting = false，statusMessage = null（状态栏反馈：kind、text）
  - 订阅全局状态（store）：editorStore（project, slots, clipsBySlot, exportProgress, lastExportResult）
  ├── EditorHeader
  │   - 传入属性（Props） ← loadState, projectName, projectStatus
  │   - 触发事件（Emits） → back()
  ├── EditorLoadError（当 loadState = failed 时显示，替代三个窗格）
  │   - 传入属性（Props） ← errorText
  │   - 触发事件（Emits） → back()
  ├── SlotList
  │   - 传入属性（Props） ← slots, clipsBySlot, selectedSlotId, isLocked
  │   - 触发事件（Emits） → selectSlot(slotId), addSlot(), moveSlot(slotId, toIndex), deleteSlot(slotId)
  │   └── SlotItem（key = slot.id）
  │       - 传入属性（Props） ← slot, index, totalSlots, clips, slotStatus, isSelected, isLocked
  │       - 触发事件（Emits） → select(), move(toIndex), delete()
  ├── SlotWorkspace
  │   - 传入属性（Props） ← loadState, projectStatus, slots, clipsBySlot, selectedSlotId, addingSlotId, isLocked
  │   - 触发事件（Emits） → 透传子组件的全部事件
  │   ├── DurationRuler
  │   │   - 传入属性（Props） ← slots, clipsBySlot, selectedSlotId
  │   │   - 触发事件（Emits） → selectSlot(slotId)
  │   ├── SlotDetail（当选中了卡槽时显示）
  │   │   - 传入属性（Props） ← slot, index, clips, slotStatus
  │   ├── ClipList（当选中了卡槽时显示）
  │   │   - 传入属性（Props） ← clips, isLocked, isAdding, isAddingHere
  │   │   - 触发事件（Emits） → addClips(), moveClip(clipId, toIndex), removeClip(clipId), relinkClip(clipId)
  │   │   └── ClipItem（key = clip.id）
  │   │       - 传入属性（Props） ← clip, index, totalClips, isLocked
  │   │       - 触发事件（Emits） → move(toIndex), remove(), relink()
  │   └── NoSlotState（当 slots 为空时显示）
  │       - 触发事件（Emits） → addSlot()
  ├── ExportPanel
  │   - 传入属性（Props） ← projectStatus, checks, issueCount, exportForm, isStarting, exportProgress, exportResult, isLocked
  │   - checks 每项为 { level: bad | warn | ok, text, slotId（可为空） }；exportResult 为 lastExportResult 属于本工程时的值，否则为空
  │   - 触发事件（Emits） → fileNameInput(value), resolutionChange(value), pickOutputDir(), locateSlot(slotId), startExport()
  ├── StatusBar（共用组件，与 mixer-view-project-list 共用）
  │   - 传入属性（Props） ← message（{ kind: ok | bad | 空, text } 或空）, facts（页面拼好的文字，可为空）, canUndo
  │   - 触发事件（Emits） → undo()
  └── DeleteSlotConfirmModal（当 slotPendingDelete 不为空时显示）
      - 传入属性（Props） ← slot, clipCount, isDeleting
      - 触发事件（Emits） → cancel(), confirm()

editorStore
  - 字段：project, slots（按 order 升序）, clipsBySlot（以 Slot.id 为键，按 order 升序；每个卡槽都有一项，没有片段时为空数组）, exportProgress（projectId, percent, startedAt）, lastExportResult（projectId, kind: done | failed, outputPath 或 errorMessage）
  - 应用启动时订阅一次「渲染进度通知」「导出完成通知」「导出失败通知」（mixer-service-export SVC-006），应用运行期间不取消，离开编辑页后仍持续更新：
    - 渲染进度通知：exportProgress 不属于通知中的工程时先设为 { projectId, percent: 0, startedAt: 空 }，再更新 percent
    - 导出完成通知：先按 startedAt 算出用时，再同时执行：lastExportResult 设为 { projectId, kind: done, outputPath, 用时 }；exportProgress 设为空
    - 导出失败通知：同时执行：lastExportResult 设为 { projectId, kind: failed, errorMessage }；exportProgress 设为空
```

- 全部后端调用、对话框调用与调用结果的处理都由 `EditorPage` 执行；子组件只显示数据并触发事件。
- `isLocked`：`loadState ≠ ready`、`project.status = RENDERING`、`isStarting = true` 或 `isSaving = true` 时为 `true`。编辑请求逐个执行，一个返回之前不发起下一个。
- `isAdding = addingSlotId 不为空`；`isAddingHere = addingSlotId = selectedSlotId`。读取素材期间（最长约 10 秒）不锁定整页，只禁用全部「添加片段」按钮与 `addingSlotId` 卡槽的「删除卡槽」按钮。
- `slotStatus` 按 `proposal.md` 第三章 3.2 由卡槽内片段的 `isValid` 推导，见第 3 章「SlotStatus」。
- `checks` 与 `issueCount`：由 `EditorPage` 按第 5 章「导出前检查」清单的规则计算；`issueCount` 为清单中出错与警告的条数。
- 时长格式：卡槽、片段、标尺段写作 `MM:SS.d`（分:秒.十分之一秒，四舍五入到 0.1 秒；超过 99 分钟时分钟位数随之增加）；工程总时长、已用时间、剩余时间与导出用时写作 `HH:MM:SS`（四舍五入到秒）。合计时先把毫秒数相加，最后再取整。
- 默认文件名：「{净化后的 project.name}_{YYYYMMDD-HHmmss}」，时间取生成默认名的时刻（[`local-video-mixer-mvp:FEAT-2/BR-06`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)）；净化指把 `/ \ : * ? " < > |` 与控制字符替换为「_」，去掉末尾的点与空格，再截取前 100 个字符。
- 状态栏提示中的位置从 1 开始计数。
- 「{错误摘要}」指后端错误返回中的说明文字。
- `StatusBar` 的 `message` 传入 `statusMessage`；为空时状态栏左侧不显示内容。
- 读取期间（`loadState ≠ ready`）不显示时长标尺、`NoSlotState`、导出前检查清单与导出按钮说明。
- 卡槽数超过 50 时，卡槽列表启用虚拟滚动（`proposal.md` 附录 B）：拖动到列表上下边缘时列表自动滚动；「定位」与 `↑` / `↓` 先把目标行滚入可见区域，再移动焦点。

## 5. 界面元素

| 标注 | 元素 | 依赖数据 | 显示规则 | 操作 | 关联规则 |
|:---|:---|:---|:---|:---|:---|
| `EditorHeader.back` | 「全部工程」文字按钮 | — | 始终可以点击，`RENDERING` 时也可以；渲染在后台继续 | E-HDR-01 | — |
| `EditorHeader.projectName` | 工程名称 | `loadState`、`project.name` | ① `loadState = loading` → 显示「正在打开…」<br>② `loadState = failed` → 不显示<br>③ 其他 → 单行显示，超出宽度时末尾截断，悬停显示完整名称 | — | — |
| `EditorHeader.status` | 工程状态标记 | `loadState`、`project.status` | ① `loadState ≠ ready` → 不显示<br>② 图标与文字同时显示：`DRAFT` → 胶片图标 +「草稿」；`RENDERING` → 实心圆点 +「渲染中」；`EXPORTED` → 对勾 +「已导出」；`RENDER_FAILED` → 圆形感叹号 +「渲染失败」 | — | — |
| `EditorHeader.hints` | 快捷键提示 | 运行平台 | 显示「{修饰键}+↑↓ 移动卡槽」；修饰键在 macOS 显示「⌥」，在 Windows 显示「Alt」 | — | — |
| `EditorLoadError` | 工程打不开提示 | `loadState`、错误码 | ① `ERR_NOT_FOUND` → 出错提示条「工程不存在或已被删除」<br>② 其他 → 出错提示条「读取工程失败：{错误摘要}」<br>下方次要按钮「返回全部工程」 | E-ELE-01 | — |
| `SlotList.count` | 卡槽窗格头 | `slots` | 左侧「卡槽」，右侧卡槽数 | — | — |
| `SlotItem` | 卡槽行 | `slot`、`isSelected`、`isLocked` | ① 依次显示拖动手柄、两位序号、名称（截断，悬停显示完整名称）、片段信息、卡槽时长<br>② `isSelected = true` → 选中样式<br>③ `isLocked = true` → 可以点击选中，不能拖动，手柄隐藏<br>④ 拖动时：指针在某行上半部 → 该行上方显示插入线；在某行下半部 → 下一行上方显示插入线，该行是最后一行时在它下方显示；指针离开列表区域 → 不显示插入线，此时松手取消拖动 | E-SI-05 · E-SI-01 · E-SI-02 · E-SI-04 | [local-video-mixer-mvp:FEAT-1/BR-03](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `SlotItem.meta` | 片段信息 | `clips`、`slotStatus` | ① `EMPTY` → 「空 · 还没有片段」<br>② `FILLED` → 「{片段数} 个片段」<br>③ `PARTIAL_INVALID` → 「{片段数} 个片段」+ 圆形感叹号「{失效数} 个失效」<br>④ `ALL_INVALID` → 「{片段数} 个片段」+ 圆形感叹号「全部失效」 | — | — |
| `SlotItem.duration` | 卡槽时长 | `clips` | 显示全部片段 `durationMs` 之和（含失效片段） | — | — |
| `SlotItem.moveUp` | 「上移卡槽」图标按钮 | `index`、`isLocked` | ① `isLocked = true` → 不显示<br>② 其他 → 只在该行悬停或内部有焦点时显示，此时卡槽时长隐藏<br>③ `index = 0` → 禁用 | E-SI-01 | [local-video-mixer-mvp:FEAT-1/BR-03](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `SlotItem.moveDown` | 「下移卡槽」图标按钮 | `index`、`totalSlots`、`isLocked` | ① 是否显示与「上移卡槽」规则 ① ② 相同<br>② `index = totalSlots - 1` → 禁用 | E-SI-02 | [local-video-mixer-mvp:FEAT-1/BR-03](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `SlotItem.delete` | 「删除卡槽」图标按钮 | `isLocked`、`addingSlotId` | ① 是否显示与「上移卡槽」规则 ① ② 相同<br>② `slot.id = addingSlotId` → 禁用，悬停提示「正在读取素材，完成后才能删除」<br>③ 其他 → 可以点击 | E-SI-03 | [local-video-mixer-mvp:FEAT-1/BR-03](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) · [local-video-mixer-mvp:FEAT-1/BR-09](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `SlotList.total` | 工程总时长 | `clipsBySlot` | 卡槽列表末尾显示「总时长」与全部片段时长之和 | — | — |
| `SlotList.addSlot` | 「添加卡槽」次要按钮 | `isLocked` | ① 固定在卡槽窗格底部，占满窗格宽度<br>② `isLocked = true` → 禁用 | E-SL-01 | [local-video-mixer-mvp:FEAT-1/BR-03](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `DurationRuler` | 时长标尺 | `slots`、`clipsBySlot` | ① 标题行：左侧「结构」与说明「按时长比例排列，空卡槽以虚框占位」，右侧工程总时长<br>② 刻度按时间比例画在标尺全宽上：主刻度间隔取 5、10、15、30、60、120、300、600、900、1800、3600 秒中使主刻度不超过 12 个的最小值，超过 12 小时取 3600 秒；主刻度带 `M:SS` 标签（满 1 小时写 `H:MM:SS`），两个主刻度中间画一条无标签的次刻度<br>③ 工程总时长为 0 → 只画「0:00」一个主刻度 | — | — |
| `DurationRuler.segment` | 标尺段 | `slots`、`clipsBySlot`、`selectedSlotId`、`slotStatus` | ① 每个卡槽一段，宽度按卡槽时长占工程总时长的比例计算；比例宽度不足 32px 的段取 32px，其余段等比缩小保持标尺总宽，此时段边界与刻度可以不对齐；卡槽数 × 32px 超过标尺宽度时取消最小宽度，各段严格按比例，时长为 0 的段宽度为 0；工程总时长为 0 时各段等宽；相邻段交替两种底色<br>② 段内两行：「{两位序号} {名称}」与时长；`EMPTY` 只显示序号与「空」，有失效片段时时长后加「· 有失效」<br>③ `EMPTY` → 虚线框；`PARTIAL_INVALID` 或 `ALL_INVALID` → 段底部失效标线<br>④ 当前卡槽 → 段顶部强调色线<br>⑤ 名称或时长放不下时截断，悬停显示「{两位序号} {名称} · {时长或状态}」 | E-DR-01 | — |
| `SlotDetail` | 卡槽明细标题 | `slot`、`index` | 显示两位序号与卡槽名称，名称只读 | — | — |
| `SlotDetail.meta` | 卡槽明细统计 | `clips`、`slotStatus` | ① 显示「{片段数} 个片段」与卡槽时长<br>② `PARTIAL_INVALID` 或 `ALL_INVALID` → 追加出错文字「{失效数} 个片段失效，修复或移除后才能导出」 | — | [local-video-mixer-mvp:FEAT-2/BR-02](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) |
| `SlotWorkspace.lockBanner` | 编辑锁定提示条 | `projectStatus` | ① `RENDERING` → 在卡槽明细下方显示锁定提示条「正在渲染，编辑已锁定；渲染结束后自动解锁」<br>② 其他 → 不显示 | — | [local-video-mixer-mvp:FEAT-1/BR-03](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) · [local-video-mixer-mvp:FEAT-2/BR-03](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) |
| `SlotWorkspace.loading` | 打开中提示 | `loadState` | ① `loading` → 工作区显示「正在打开工程，检测素材文件…」，卡槽窗格为空，导出面板的控件全部禁用<br>② 其他 → 不显示 | — | — |
| `ClipList.addClips` | 「添加片段」次要按钮 | `isLocked`、`isAdding`、`isAddingHere` | ① `isAddingHere = true` → 禁用，文案改为「正在读取素材…」<br>② `isLocked = true` 或 `isAdding = true` → 禁用<br>③ 其他 → 可以点击 | E-CL-01 | [local-video-mixer-mvp:FEAT-1/BR-03](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) · [local-video-mixer-mvp:FEAT-1/BR-06](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `ClipList.clipBar` | 片段比例条 | `clips` | ① 每个片段一段，宽度与 `durationMs` 成比例，相邻段交替两种底色<br>② `isValid = false` 的片段段用失效色 | — | — |
| `ClipItem` | 片段行 | `clip`、`isLocked` | ① 列依次为：序号、文件、位置、时长、操作；表头「#」「文件」「位置」「时长」「操作」<br>② `isValid = false` → 文件图标换成圆形感叹号，文件名加删除线<br>③ `isLocked = false` 时整行可以拖动，只能在当前卡槽内调整位置；插入线规则同「卡槽行」④ | E-CI-05 | [local-video-mixer-mvp:FEAT-1/BR-05](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `ClipItem.fileName` | 文件名 | `clip.fileName` | 单行截断，悬停显示完整文件名 | — | — |
| `ClipItem.location` | 位置 | `clip.filePath` | 显示 `filePath` 去掉文件名后的目录；单行截断，悬停显示完整路径 | — | — |
| `ClipItem.duration` | 片段时长 | `clip.durationMs` | 右对齐显示；`isValid = false` 时仍显示添加时保存的时长 | — | [local-video-mixer-mvp:FEAT-1/BR-06](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `ClipItem.relink` | 失效原因与「重新定位…」 | `clip.isValid`、`isLocked` | ① `isValid = false` → 操作列显示出错文字「文件已移动或删除」与文字链接「重新定位…」；`isLocked = true` 时链接禁用<br>② `isValid = true` → 不显示 | E-CI-04 | — |
| `ClipItem.moveUp` | 「上移片段」图标按钮 | `index`、`isLocked` | ① 只在该行悬停或内部有焦点时显示<br>② `index = 0` 或 `isLocked = true` → 禁用 | E-CI-01 | [local-video-mixer-mvp:FEAT-1/BR-03](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) · [local-video-mixer-mvp:FEAT-1/BR-05](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `ClipItem.moveDown` | 「下移片段」图标按钮 | `index`、`totalClips`、`isLocked` | ① 显示时机同「上移片段」<br>② `index = totalClips - 1` 或 `isLocked = true` → 禁用 | E-CI-02 | [local-video-mixer-mvp:FEAT-1/BR-03](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) · [local-video-mixer-mvp:FEAT-1/BR-05](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `ClipItem.remove` | 「移除片段」图标按钮 | `isLocked` | ① 显示时机同「上移片段」<br>② `isLocked = true` → 禁用 | E-CI-03 | [local-video-mixer-mvp:FEAT-1/BR-04](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) · [local-video-mixer-mvp:FEAT-1/BR-09](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `ClipList.empty` | 卡槽空状态 | `clips` | 选中卡槽没有片段时，替代表格显示虚线框：标题「这个卡槽还没有片段」、说明「添加一个或多个本地视频，片段按添加顺序排列，并使用素材的完整时长。工程只记录文件位置，不复制素材。」、次要按钮「添加片段」（规则同「添加片段」按钮） | E-CL-01 | [local-video-mixer-mvp:FEAT-1/BR-05](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) · [local-video-mixer-mvp:FEAT-1/BR-06](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `NoSlotState` | 工程空状态 | `slots` | 工程没有卡槽时，标尺下方显示虚线框：标题「工程里还没有卡槽」、说明「先添加一个卡槽，再往里面放素材片段。」、次要按钮「添加卡槽」（`isLocked = true` 时禁用） | E-NSS-01 | — |
| `ExportPanel.fileName` | 「文件名」输入框 | `exportForm.fileName`、`exportForm.fileNameError`、`isLocked` | ① 输入框右侧固定显示「.mp4」<br>② `fileNameError` 不为空 → 出错状态，下方显示该文案<br>③ `isLocked = true` → 禁用 | E-EP-01 | [local-video-mixer-mvp:FEAT-2/BR-05](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) · [local-video-mixer-mvp:FEAT-2/BR-06](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) |
| `ExportPanel.resolution` | 「分辨率」下拉选择 | `exportForm.resolution`、`isLocked` | ① 选项依次为「1920×1080」「1280×720」「3840×2160」，对应取值 `1920x1080`、`1280x720`、`3840x2160`<br>② `isLocked = true` → 禁用 | E-EP-02 | [local-video-mixer-mvp:FEAT-2/BR-07](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) |
| `ExportPanel.format` | 「格式」只读值 | — | 固定显示「MP4 · H.264」，与「分辨率」并排；码率由系统按分辨率确定，界面不显示 | — | [local-video-mixer-mvp:FEAT-2/BR-07](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) |
| `ExportPanel.outputDir` | 「保存位置」只读值与「选择…」次要按钮 | `exportForm.outputDir`、`isLocked` | ① 只读值显示 `outputDir`，用户主目录写作「~」；单行截断，悬停显示完整路径<br>② `outputDir` 为空 → 只读值显示「请选择保存位置」<br>③ `isLocked = true` → 「选择…」禁用 | E-EP-03 | — |
| `ExportPanel.checks` | 「导出前检查」清单 | `checks` | `RENDERING` 时清单与导出表单继续显示，表单控件禁用，「定位」可以点击。每条一行：图标、说明、右侧链接。按顺序列出：<br>① 没有卡槽 → 出错「工程里还没有卡槽」<br>② 每个 `PARTIAL_INVALID` 卡槽 → 出错「卡槽 {序号}「{名称}」有 {失效数} 个片段失效」；每个 `ALL_INVALID` 卡槽 → 出错「卡槽 {序号}「{名称}」的片段全部失效」<br>③ 每个 `EMPTY` 卡槽 → 警告「卡槽 {序号}「{名称}」还没有片段」<br>④ 以上都没有 → 只显示一条成功「{卡槽数} 个卡槽都已填好有效片段」 | — | [local-video-mixer-mvp:FEAT-1/BR-01](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) · [local-video-mixer-mvp:FEAT-2/BR-01](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) · [local-video-mixer-mvp:FEAT-2/BR-02](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) |
| `ExportPanel.locate` | 「定位」文字链接 | 检查项所属卡槽 | 只在第 ② ③ 类检查项右侧显示 | E-EP-04 | — |
| `ExportPanel.export` | 导出主要按钮 | `projectStatus`、`exportResult`、`issueCount`、`exportForm.fileNameError`、`isStarting`、`isLocked` | ① `RENDERING` → 不显示，改为显示「渲染进度」<br>② 文案：`isStarting = true` →「正在提交…」；`exportResult` 为成功或 `status = EXPORTED` →「再次导出」；`status = RENDER_FAILED` →「重新导出」；其他 →「导出 MP4」<br>③ `issueCount > 0`、`fileNameError` 不为空、`exportForm.outputDir` 为空或 `isLocked = true` → 禁用<br>④ 其他 → 可以点击；页面上唯一的主要按钮 | E-EP-05 | [local-video-mixer-mvp:FEAT-2/BR-01](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) · [local-video-mixer-mvp:FEAT-2/BR-02](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) · [local-video-mixer-mvp:FEAT-2/BR-05](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) |
| `ExportPanel.note` | 导出按钮说明 | `issueCount`、`projectStatus` | ① `RENDERING` → 不显示<br>② `issueCount > 0` → 「还有 {issueCount} 个问题，处理后才能导出」<br>③ 其他 → 「每次导出都生成新文件，不覆盖之前的结果」 | — | [local-video-mixer-mvp:FEAT-2/BR-05](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) |
| `ExportPanel.progress` | 渲染进度 | `projectStatus`、`exportProgress` | ① `RENDERING` → 显示：左上「渲染中」、右上百分比、进度条、下方「已用 {HH:MM:SS} · 剩余约 {HH:MM:SS}」<br>② 百分比取 `exportProgress.percent`<br>③ 已用 = 当前时间 − `startedAt`；渲染进度显示时启动每秒一次的刷新计时器，不显示或离开页面时停止；剩余约 = 已用 × (100 − 百分比) ÷ 百分比；百分比为 0 或 `startedAt` 为空时对应值显示「—」 | — | [local-video-mixer-mvp:FEAT-2/BR-03](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) |
| `ExportPanel.result` | 导出结果 | `exportResult`、`projectStatus` | ① `exportResult` 为成功 → 成功结果块：标题「已导出」，下方显示 `outputPath` 完整路径<br>② `exportResult` 为失败 → 失败结果块：标题「渲染失败」，下方显示 `errorMessage` 与「处理后可以重新导出。」<br>③ `exportResult` 为空且 `status = RENDER_FAILED` → 失败结果块：标题「渲染失败」，下方显示「上次导出没有完成，处理后可以重新导出。」<br>④ 其他 → 不显示 | — | [local-video-mixer-mvp:FEAT-2/BR-04](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) |
| `StatusBar.message` | 状态栏反馈 | `statusMessage`、`undoEntry` | ① `kind = ok` → 对勾 + 文案；`kind = bad` → 圆形感叹号 + 文案，出错样式；`kind` 为空 → 只显示文案<br>② `undoEntry` 不为空 → 文案后显示文字链接「撤销」<br>③ 新反馈替换旧反馈，不自动消失 | E-SB-01 | [local-video-mixer-mvp:FEAT-1/BR-09](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `StatusBar.facts` | 状态栏统计 | `slots`、`clipsBySlot`、`exportForm.resolution` | ① `loadState = ready` → 「{卡槽数} 卡槽 · {片段数} 片段 · {工程总时长} · {分辨率显示值}」<br>② 其他 → 不显示 | — | — |
| `DeleteSlotConfirmModal.title` | 弹窗标题 | `slot.name` | 显示「删除卡槽「{name}」？」 | — | — |
| `DeleteSlotConfirmModal.message` | 后果说明 | `clipCount` | 显示「卡槽内 {clipCount} 个片段的引用会一起移除，本地素材文件不受影响。删除后无法恢复。」 | — | [local-video-mixer-mvp:FEAT-1/BR-04](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) · [local-video-mixer-mvp:FEAT-1/BR-09](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |
| `DeleteSlotConfirmModal.cancel` | 「取消」次要按钮 | `isDeleting` | ① 弹窗打开时焦点在此按钮<br>② `isDeleting = true` → 禁用<br>③ 其他 → 可以点击；按 `Esc` 等同点击 | E-DSC-01 | — |
| `DeleteSlotConfirmModal.confirm` | 「删除卡槽」危险按钮 | `isDeleting` | ① `isDeleting = true` → 禁用，文案改为「删除中…」<br>② 其他 → 可以点击 | E-DSC-02 | [local-video-mixer-mvp:FEAT-1/BR-03](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程) |

## 6. 操作与时序

下表中的通用处理：

- **编辑成功后同步**：同时执行：本地 `slots` 或该卡槽的片段按当前数组顺序把 `order` 从 0 重新连续编号（删除、移除、插回只返回单个对象或成功确认时，由页面完成编号，与服务端结果一致）；`project.status = EXPORTED` 时改为 `DRAFT`（与 SVC-003、SVC-004 末步一致）；`lastExportResult` 属于本工程且为成功时设为空。
- **编辑请求**：除 E-CL-01 外，带后端能力的编辑操作调用后端前把 `isSaving` 设为 `true`，返回后（成功或失败）设为 `false`。
- **编辑失败处理**：页面数据保持操作前的样子，按错误码设置 `statusMessage`（出错）：① `ERR_PROJECT_LOCKED` →「工程正在渲染，编辑已锁定」；② `ERR_NOT_FOUND` 或 `ERR_BOUNDARY` →「卡槽或片段已变化，已重新读取工程」，并按 6.2「重新读取工程」执行；③ `ERR_PATH_NOT_ALLOWED` →「请通过系统对话框重新选择文件」；④ 其他 →「保存失败，工程内容未改动」。
- **撤销失效**：以下事件调用后端之前，先把 `undoEntry` 设为空（[`local-video-mixer-mvp:FEAT-1/BR-09`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）：E-SI-01、E-SI-02、E-SI-03、E-SI-04、E-SL-01、E-NSS-01、E-CL-01、E-CI-01～E-CI-05、E-DSC-02、E-EP-05。用户在对话框中取消、拖动松手在原位置等没有调用后端的情况，`undoEntry` 保持不变。
- **拖动目标位置**：插入线在第 k 行（从 0 计）上方时，插入位置为 k；在最后一行下方时为行数。被拖对象原位置为 from 时，`toIndex` 在插入位置 > from 时取插入位置减 1，否则取插入位置；`toIndex = from` 时不调用后端，不动作。
- **过期结果**：每次调用后端都记下发起时的 `sessionId`；返回时 `sessionId` 已变化（离开或重新进入页面），丢弃该返回结果，不更新任何状态。同一会话内有多次打开工程（`SVC-002`）请求在途时，只采用最后发起的那一次。

### 6.1 用户操作

| 事件 | 操作 | 前置条件 | 后端能力 | 成功后 | 失败后 |
|:---|:---|:---|:---|:---|:---|
| E-HDR-01 · E-ELE-01 | 返回工程列表 | 无 | — | 跳转到工程列表页 `/` | — |
| E-SI-05 · E-DR-01 · E-EP-04 | 选中卡槽（点击卡槽行、标尺段或「定位」；焦点在卡槽行时按 `↑` / `↓`） | `loadState = ready` | — | ① `selectedSlotId` 设为目标卡槽<br>② 按 `↑` / `↓` 时目标为相邻卡槽，焦点移到目标行；没有相邻卡槽时不动作<br>③ E-EP-04：焦点移到目标卡槽行 | — |
| E-SI-01 · E-SI-02 | 上移、下移卡槽（点击按钮；焦点在卡槽行时按 `⌥`/`Alt` + `↑` / `↓`） | `isLocked = false`，且不在边界位置 | 移动卡槽（`SVC-003`），入参 `slotId`、`toIndex`（当前位置减 1 或加 1）；返回全部 `Slot` | ① 用返回的卡槽列表替换 `slots`，执行「编辑成功后同步」<br>② `statusMessage` 设为成功「「{名称}」移到第 {新位置} 位」<br>③ 用快捷键触发时焦点留在被移动的行上 | 编辑失败处理 |
| E-SI-04 | 拖动卡槽到新位置 | `isLocked = false` | 移动卡槽（`SVC-003`），`toIndex` 按「拖动目标位置」计算 | 同 E-SI-01 · E-SI-02 的 ① ②；`selectedSlotId` 设为被拖动的卡槽 | 编辑失败处理 |
| E-SI-03 | 删除卡槽 | `isLocked = false` | ① 卡槽没有片段：删除卡槽（`SVC-003`），入参 `slotId`<br>② 卡槽有片段：— | ① 没有片段：后端成功后从 `slots` 移除该卡槽；`undoEntry` 设为 `{ kind: slot, name, index }`；被删的是当前卡槽时，当前卡槽顺延到同位置的下一个卡槽，没有时取上一个，都没有时为空，被删的不是当前卡槽时当前卡槽不变；`clipsBySlot` 删除该卡槽的项；执行「编辑成功后同步」；`statusMessage` 设为成功「已删除卡槽「{名称}」」（[`local-video-mixer-mvp:FEAT-1/BR-09`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）<br>② 有片段：`slotPendingDelete` 设为该卡槽，弹出删除卡槽确认弹窗 | 编辑失败处理 |
| E-SL-01 · E-NSS-01 | 添加卡槽 | `isLocked = false` | 添加卡槽（`SVC-003`），入参 `projectId`；返回新建的 `Slot` | ① 把返回的卡槽追加到 `slots` 末尾，在 `clipsBySlot` 为它建立空数组，`selectedSlotId` 设为它<br>② 执行「编辑成功后同步」；`statusMessage` 设为成功「已添加「{名称}」」 | 编辑失败处理 |
| E-CL-01 | 添加片段 | `isLocked = false` 且 `isAdding = false` | ① 主进程打开系统文件选择对话框：可多选，筛选扩展名 `mp4`、`mov`、`m4v`、`mkv`、`avi`、`webm`<br>② 添加片段（`SVC-004`），入参 `slotId`（当前卡槽）与所选路径；返回新建的 `Clip[]` 与 `unsupported[]` | ① 用户关闭对话框未选文件：不动作<br>② 先把 `addingSlotId` 设为当前卡槽，`statusMessage` 设为「正在读取 {文件数} 个素材…」，再调用后端<br>③ 后端成功：该卡槽在本地已不存在时按 6.2「重新读取工程」执行，不做下面的处理；否则把返回的片段追加到该卡槽末尾，执行「编辑成功后同步」；`unsupported` 为空时 `statusMessage` 设为成功「已向「{卡槽名}」添加 {片段数} 个片段」，否则设为成功「已添加 {片段数} 个片段；{不支持数} 个文件无法读取为视频，未添加：{文件名列表}」，文件名列表最多列 3 个，超过时在末尾加「另有 {剩余数} 个」 | ① `ERR_UNSUPPORTED_MEDIA`：`statusMessage` 设为出错「所选文件都无法读取为视频，未添加」<br>② 其他：编辑失败处理<br>成功与失败都把 `addingSlotId` 设为空 |
| E-CI-01 · E-CI-02 · E-CI-05 | 移动片段（点击上移、下移按钮，或拖动片段行） | `isLocked = false`；按钮移动时不在边界位置 | 移动片段（`SVC-004`），入参 `clipId`、`toIndex`（当前位置减 1、加 1，或按「拖动目标位置」计算）；返回该卡槽全部 `Clip` | ① 用返回的片段列表替换该卡槽的片段，执行「编辑成功后同步」<br>② `statusMessage` 设为成功「「{文件名}」移到第 {新位置} 位」 | 编辑失败处理 |
| E-CI-03 | 移除片段 | `isLocked = false` | 移除片段（`SVC-004`），入参 `clipId` | ① 从该卡槽移除该片段；`undoEntry` 设为 `{ kind: clip, slotId, index, filePath, fileName }`<br>② 执行「编辑成功后同步」；`statusMessage` 设为成功「已从「{卡槽名}」移除「{文件名}」，素材文件未改动」（[`local-video-mixer-mvp:FEAT-1/BR-09`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)） | 编辑失败处理 |
| E-CI-04 | 重新定位失效片段 | `isLocked = false` 且 `clip.isValid = false` | ① 主进程打开系统文件选择对话框：单选，扩展名筛选同 E-CL-01<br>② 重新定位片段（`SVC-004`），入参 `clipId` 与所选路径；返回更新后的 `Clip` | ① 用户关闭对话框未选文件：不动作<br>② 后端成功：用返回的片段替换原片段；执行「编辑成功后同步」<br>③ `statusMessage` 设为成功：该卡槽变为 `FILLED` 时「已重新定位「{文件名}」· 卡槽「{卡槽名}」已恢复」，否则「已重新定位「{文件名}」· 卡槽「{卡槽名}」还有 {失效数} 个失效片段」 | ① `ERR_FILE_NOT_ACCESSIBLE`：`statusMessage` 设为出错「所选文件无法读取」<br>② `ERR_UNSUPPORTED_MEDIA`：`statusMessage` 设为出错「所选文件无法读取为视频」<br>③ 其他：编辑失败处理 |
| E-SB-01 | 撤销最近一次移除 | `undoEntry` 不为空且 `isLocked = false` | ① `kind = slot`：添加卡槽（`SVC-003`），入参 `projectId`、`name`、`index`<br>② `kind = clip`：添加片段（`SVC-004`），入参 `slotId`、`[filePath]`、`index` | ① 先记下 `undoEntry` 的内容，再把 `undoEntry` 设为空，然后调用后端（防止重复点击恢复两次）<br>② 后端成功：把返回的对象插回 `index` 位置；`kind = slot` 时在 `clipsBySlot` 为它建立空数组，`selectedSlotId` 设为恢复的卡槽<br>③ 执行「编辑成功后同步」；`statusMessage` 设为成功「已恢复卡槽「{名称}」」或「已恢复片段「{文件名}」」 | ① `kind = clip` 且返回 `ERR_UNSUPPORTED_MEDIA`：`statusMessage` 设为出错「无法恢复：素材文件已找不到」<br>② 其他：编辑失败处理 |
| E-DSC-01 | 取消删除卡槽 | `isDeleting = false` | — | `slotPendingDelete` 设为空，关闭弹窗；焦点回到该卡槽的删除按钮 | — |
| E-DSC-02 | 确认删除含片段的卡槽 | `isDeleting = false` 且 `isLocked = false` | 删除卡槽（`SVC-003`），入参 `slotId` | ① 先把 `isDeleting` 设为 `true`，再调用后端<br>② 后端成功：同时执行：从 `slots` 移除该卡槽；当前卡槽按 E-SI-03 的顺延规则更新；`slotPendingDelete` 设为空并关闭弹窗；执行「编辑成功后同步」；`statusMessage` 设为成功「已删除卡槽「{名称}」」，不提供撤销（[`local-video-mixer-mvp:FEAT-1/BR-09`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）<br>③ 焦点移到新的当前卡槽行；没有卡槽时移到「添加卡槽」<br>成功与失败都把 `isDeleting` 设为 `false` | 同时执行：`slotPendingDelete` 设为空并关闭弹窗；编辑失败处理；焦点回到该卡槽行，该卡槽重新读取后已不存在时移到当前卡槽行，没有卡槽时移到「添加卡槽」 |
| E-EP-01 | 输入导出文件名 | `isLocked = false` | — | ① 更新 `exportForm.fileName`，`fileNameEdited` 设为 `true`<br>② 按「文件名校验」设置 `fileNameError`，按顺序判断：去除首尾空白后为空 →「文件名不能为空」；含 `/ \ : * ? " < > \|` 中任一字符或控制字符 →「文件名不能包含 / \ : * ? " < > \|」；以点或空格结尾 →「文件名不能以点或空格结尾」；不区分大小写等于 `CON`、`PRN`、`AUX`、`NUL`、`COM1`～`COM9`、`LPT1`～`LPT9` →「这个文件名是系统保留名称，请换一个」；超过 200 个字符 →「文件名不能超过 200 个字符」；其他 → 空 | — |
| E-EP-02 | 选择分辨率 | `isLocked = false` | — | 更新 `exportForm.resolution` | — |
| E-EP-03 | 选择保存位置 | `isLocked = false` | 主进程打开系统文件夹选择对话框 | ① 用户选定后把 `exportForm.outputDir` 设为所选目录，并对当前 `fileName` 重新执行「文件名校验」（清除上一次的同名文件提示）<br>② 用户关闭对话框未选择时保持不变 | — |
| E-EP-05 | 导出 | `issueCount = 0`、`fileNameError` 为空、`outputDir` 不为空、`isLocked = false` | 开始导出（`SVC-005`），入参 `projectId`、`resolution`、`outputPath`（`outputDir` 与「去除首尾空白的 `fileName` + `.mp4`」按运行平台的路径分隔符拼接）；返回「已受理」或错误码 | ① 同时执行：`isStarting` 设为 `true`；`lastExportResult` 属于本工程时设为空<br>② 调用后端<br>③ 返回「已受理」：同时执行：`project.status` 设为 `RENDERING`；`exportProgress` 设为 `{ projectId, percent: 0, startedAt: 当前时间 }`；`statusMessage` 设为「开始渲染 · 编辑已锁定」<br>成功与失败都把 `isStarting` 设为 `false` | 按错误码处理：<br>① `ERR_OUTPUT_EXISTS` → `fileNameError` 设为「这个位置已有同名文件，请换一个文件名」（[`local-video-mixer-mvp:FEAT-2/BR-05`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)）<br>② `ERR_INVALID_CLIPS` → 把返回列表中的片段 `isValid` 设为 `false`；`statusMessage` 设为出错「导出前检查发现失效片段，已在卡槽中标出」<br>③ `ERR_NO_SLOT`、`ERR_EMPTY_SLOT` → 按 6.2「重新读取工程」执行；`statusMessage` 设为出错「工程内容已变化，请检查后再导出」<br>④ `ERR_EXPORT_LOCKED` → 出错「已有其他工程正在导出，请等它完成后再试」<br>⑤ `ERR_PATH_NOT_ALLOWED` → 出错「请用「选择…」重新选择保存位置」<br>⑥ `ERR_OUTPUT_PATH_NOT_WRITABLE` → 不另行提示，失败结果由「导出失败通知」送达<br>⑦ 其他 → 出错「导出没有开始：{错误摘要}」 |

### 6.2 页面生命周期与系统事件

| 时机 | 页面行为 |
|:---|:---|
| 进入页面（含重新进入） | ① 生成新的 `sessionId`；`loadState` 设为 `loading`；清空 `editorStore` 的 `project`、`slots`、`clipsBySlot`；从路由读取 `id`<br>② 订阅「状态变化通知」（`mixer-service-export` SVC-006）；渲染进度与导出结果由 `editorStore` 的全局订阅维护（见第 4 章）<br>③ 读取应用配置 `export.defaultResolution`、`export.defaultOutputDir`（`proposal.md` 附录 C；主进程配置读取，接口见 `ipc.md`），作为 `exportForm.resolution`、`exportForm.outputDir` 的初始值；分辨率不在三个选项内时取 `1920x1080`；读取失败时分辨率取 `1920x1080`、`outputDir` 为空<br>④ 第 ③ 步完成后调用打开工程（`SVC-002`）；成功后写入 `editorStore`（无片段的卡槽在 `clipsBySlot` 中为空数组）；`selectedSlotId` 设为第一个卡槽（没有卡槽时为空）；生成默认 `fileName` 并执行「文件名校验」，`fileNameEdited` 设为 `false`；`loadState` 设为 `ready`；`invalidCount > 0` 时 `statusMessage` 设为「工程已打开 · 检测到 {invalidCount} 个失效片段，所在卡槽已标出」，否则设为「工程已打开」<br>⑤ `exportProgress` 属于本工程而 `project.status ≠ RENDERING` 时，把 `exportProgress` 设为空<br>⑥ SVC-002 失败时 `loadState` 设为 `failed`，由 `EditorLoadError` 按错误码显示 |
| 离开页面 | ① 取消订阅「状态变化通知」，停止已用时间的刷新计时器<br>② `undoEntry`、`slotPendingDelete`、`statusMessage` 设为空<br>③ `editorStore` 的 `exportProgress`、`lastExportResult` 保留，渲染在后台继续，重新进入时导出面板照常显示进度或最近一次结果 |
| 重新读取工程 | 调用打开工程（`SVC-002`），用结果替换 `editorStore` 中的工程、卡槽与片段；原 `selectedSlotId` 仍存在时保持，否则设为第一个卡槽；失败时 `statusMessage` 设为出错「读取工程失败：{错误摘要}」，页面数据保持不变 |
| 收到「状态变化通知」 | ① 通知中的 `projectId` 与路由中的 `id` 不同时忽略<br>② `loadState = loading` 时只记下该状态，在「进入页面」第 ④ 步写入后用它覆盖 `project.status`<br>③ 否则把 `project.status` 更新为通知中的 `status`；新状态为 `RENDERING` 且 `exportProgress` 不属于本工程时，`exportProgress` 设为 `{ projectId, percent: 0, startedAt: 当前时间 }` |
| `lastExportResult` 变为本工程的成功结果 | 同时执行：`fileNameEdited = false` 时按当前时间重新生成默认 `fileName` 并执行「文件名校验」；`statusMessage` 设为成功「导出完成 · 用时 {用时}」，用时为空时设为「导出完成」 |
| `lastExportResult` 变为本工程的失败结果 | ① `statusMessage` 设为出错「渲染失败，原因见右侧导出面板」<br>② 按「重新读取工程」执行，标出渲染中被移走的素材 |
| 删除卡槽确认弹窗打开时 | `isDeleting` 设为 `false`，焦点移到「取消」 |

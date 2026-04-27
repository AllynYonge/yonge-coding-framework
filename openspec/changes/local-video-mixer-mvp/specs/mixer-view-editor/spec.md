# mixer-view-editor 页面实现规范

## 1. 页面功能概述

* **页面目标:** 在单一编辑页内完成混剪工程的卡槽结构搭建、素材填入，并触发视频导出。

* **核心功能说明:**

| 变更类型 | 功能名称 | 功能摘要 | 解决的核心问题 | 优先级 |
|:---|:---|:---|:---|:---:|
| 新增 | 卡槽管理 | 自由增删卡槽、拖拽调整卡槽顺序 | 定义出片结构 | P0 |
| 新增 | 片段管理 | 为每个卡槽添加/删除/排序本地视频片段 | 向卡槽内填入素材 | P0 |
| 新增 | 视频导出 | 设置导出参数并触发渲染，实时查看进度 | 快速获得可发布的成品视频 | P0 |

* **变更日志:**

| 版本 | 日期 | 变更类型 | 变更摘要 | 影响范围 | 变更人 |
|:---|:---|:---|:---|:---|:---|
| v1.0.0 | 2026-04-16 | 初始发布 | 完成页面详细设计 | 全量 | — |

---

## 2. 状态枚举与业务实体索引

### 2.1 枚举定义

#### ProjectStatus — 混剪工程状态

| 枚举值 | 语义 | 合法流转目标 | 备注 |
|:---|:---|:---|:---|
| `DRAFT` | 草稿，可自由编辑 | → `RENDERING` | |
| `RENDERING` | 渲染中，不可编辑 | → `EXPORTED` · `RENDER_FAILED` | |
| `EXPORTED` | 已导出，可继续编辑 | → `DRAFT` | 继续编辑后自动回到 DRAFT |
| `RENDER_FAILED` | 渲染失败，可重新导出 | → `RENDERING` | |
| `VALIDATING` | 路径校验中（技术扩展） | → `DRAFT` · `EXPORTED` · `RENDER_FAILED` | 工程打开时短暂中间态 |

#### SlotStatus — 卡槽状态（派生值，由片段列表实时计算，不持久化）

| 枚举值 | 语义 | 说明 |
|:---|:---|:---|
| `EMPTY` | 空，无任何片段 | 卡槽刚创建或所有片段已删除 |
| `FILLED` | 已填充，所有片段路径有效 | 至少 1 个片段且无失效路径 |
| `PARTIAL_INVALID` | 部分失效，存在路径失效片段 | 仍有有效片段 |
| `ALL_INVALID` | 全部失效，所有片段路径均失效 | — |

### 2.2 业务实体结构

#### Project

> 编辑页加载的工程主体

| 字段名 | 类型 | 说明 |
|:---|:---|:---|
| `id` | String | 工程唯一标识 |
| `name` | String | 工程名称 |
| `status` | ProjectStatus | → 枚举定义见 §2.1 |
| `updated_at` | Number | 最后更新时间戳（ms） |

#### Slot

> 卡槽，编辑页核心操作对象

| 字段名 | 类型 | 说明 |
|:---|:---|:---|
| `id` | String | 卡槽唯一标识 |
| `project_id` | String | 所属工程 ID |
| `order` | Number | 排序序号（整数，升序） |
| `name` | String | 卡槽名称（默认「卡槽 N」） |

#### Clip

> 片段，卡槽内的素材引用单元

| 字段名 | 类型 | 说明 |
|:---|:---|:---|
| `id` | String | 片段唯一标识 |
| `slot_id` | String | 所属卡槽 ID |
| `order` | Number | 在卡槽内的排序序号 |
| `file_path` | String | 本地文件绝对路径 |
| `file_name` | String | 文件名（含扩展名，展示用） |
| `duration_ms` | Number | 视频时长（ms，添加时解析并缓存） |
| `is_valid` | Boolean | 路径是否有效（工程打开时校验，运行时派生） |

#### ExportParams

> 导出参数，仅在导出弹窗内使用，不持久化到实体

| 字段名 | 类型 | 说明 |
|:---|:---|:---|
| `resolution` | String | 分辨率，如 `"1920x1080"` |
| `bitrate` | String | 码率，如 `"8000k"` |
| `output_path` | String | 输出文件完整路径 |

---

## 3. 页面索引

| ID | 页面名称 | 页面类型 | 说明 |
|:---|:---|:---|:---|
| PAGE-001 | 工程编辑页 | 核心页 | 卡槽管理 + 片段管理 + 导出入口 |
| PAGE-001-001 | 导出设置弹窗 | 弹窗 | 点击「导出视频」触发，设置导出参数 |
| PAGE-001-002 | 导出进度弹窗 | 弹窗 | 导出开始后自动切换展示，显示渲染进度 |

---

## 4. 组件架构总览

### 4.1 组件树与状态归属

```
EditorPage（订阅 editorStore: project, slots, exportState）
├── EditorHeader
│   Props（传入属性）← project
│   Emits（触发事件）→ onBack, onExport
├── SlotList
│   Props（传入属性）← slots, projectStatus
│   Emits（触发事件）→ onAddSlot, onDeleteSlot, onMoveSlot,
│                       onAddClips, onDeleteClip, onMoveClip
│   └── SlotItem（for each slot, key={slot.id}）
│       Props（传入属性）← slot, clips, slotStatus, index, totalSlots, projectStatus
│       Emits（触发事件）→ onDelete, onMoveUp, onMoveDown,
│                          onAddClips, onDeleteClip, onMoveClip
│       ├── SlotHeader
│       │   Props（传入属性）← slot, slotStatus, index, totalSlots, projectStatus
│       │   Emits（触发事件）→ onDelete, onMoveUp, onMoveDown
│       └── ClipList
│           Props（传入属性）← clips, projectStatus
│           Emits（触发事件）→ onAddClips, onDeleteClip, onMoveClip
│           ├── ClipItem（for each clip, key={clip.id}）
│           │   Props（传入属性）← clip, index, totalClips, projectStatus
│           │   Emits（触发事件）→ onDelete, onMoveUp, onMoveDown
│           └── AddClipButton
│               Props（传入属性）← projectStatus
│               Emits（触发事件）→ onAddClips
├── AddSlotButton
│   Props（传入属性）← projectStatus
│   Emits（触发事件）→ onAddSlot
├── ExportSettingsModal（isOpen 由 editorStore.exportState.phase === 'idle' 控制）
│   Props（传入属性）← isOpen, project
│   Emits（触发事件）→ onClose, onStartExport
│   Local State（局部状态）: params, isStarting
└── ExportProgressModal（isOpen 由 exportState.phase ∈ {queued,rendering,done,failed} 控制）
    Props（传入属性）← isOpen, exportState
    Emits（触发事件）→ onCancel, onClose
```

> `slots` 中每个 slot 对象由 editorStore 附带其 `clips` 数组和计算后的 `slotStatus`。`projectStatus` 贯穿各组件用于控制编辑禁用态。

### 4.2 关键数据流示意

```mermaid
flowchart TD
    Store[editorStore\nproject, slots+clips, exportState]
    EP[EditorPage]
    EH[EditorHeader]
    SL[SlotList / SlotItem]
    CL[ClipList / ClipItem]
    ESM[ExportSettingsModal]
    EPM[ExportProgressModal]

    Store -- 订阅 --> EP
    EP -- project --> EH
    EP -- slots, projectStatus --> SL
    SL -- clips, projectStatus --> CL
    EH -- onExport --> EP
    EP -- isOpen --> ESM
    ESM -- onStartExport(params) --> EP
    EP -- invoke export:start --> Store
    Store -- exportState push --> EP
    EP -- exportState --> EPM
    EPM -- onCancel --> EP
    EP -- invoke export:cancel --> Store
    CL -- onAddClips --> EP
    EP -- invoke project:add-clips --> Store
    SL -- onAddSlot/Delete/Move --> EP
    EP -- invoke project:* --> Store
```

---

## 5. 核心业务规则摘要

| 编号 | 规则 | 涉及组件 |
|:---|:---|:---|
| **BR-01** | 工程处于 `RENDERING` 或 `VALIDATING` 状态时，禁止一切编辑操作（增删卡槽、增删片段、调整顺序） | SlotList, SlotItem, ClipList, AddSlotButton, AddClipButton |
| **BR-02** | 导出前置校验：工程至少包含 1 个卡槽，且所有卡槽的 slotStatus 均为 `FILLED` | EditorHeader, ExportSettingsModal |
| **BR-03** | 导出前置校验：存在 `PARTIAL_INVALID` 或 `ALL_INVALID` 卡槽时，不允许触发导出 | EditorHeader, ExportSettingsModal |
| **BR-04** | 片段使用本地文件完整时长，添加时自动解析 `duration_ms` | ClipItem |
| **BR-05** | 同一工程可多次导出，每次生成独立文件，不覆盖历史导出 | ExportSettingsModal |
| **BR-06** | 导出过程中工程状态为 `RENDERING`，此时不可编辑；导出完成后回到 `EXPORTED` | ExportProgressModal, EditorHeader |
| **BR-07** | 删除工程不删除本地素材文件（仅适用于列表页；编辑页无删除工程操作） | — |

---

## 6. 页面原型与组件设计

### 6.1 核心页面: 工程编辑页 (PAGE-001)

#### 6.1.1 页面原型线框稿

**正常编辑状态：**

```
┌─────────────────────────────────────────────────────────────────────┐
│  <- 返回    工程名称 A                              [导出视频]        │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌─ 卡槽 1 ─────────────────────────────────── [上][下][删除] ──────┐ │
│  │  ┌────────────────┐  ┌────────────────┐  [+ 添加片段]           │ │
│  │  │ video_a.mp4    │  │ video_b.mp4    │                        │ │
│  │  │ 00:01:23       │  │ 00:00:45       │                        │ │
│  │  │ [上][下][删除] │  │ [上][下][删除] │                        │ │
│  │  └────────────────┘  └────────────────┘                        │ │
│  └─────────────────────────────────────────────────────────────────┘ │
│                                                                     │
│  ┌─ 卡槽 2 (部分失效) ─────────────────────── [上][下][删除] ──────┐ │
│  │  ⚠ 1 个片段路径失效                       [+ 添加片段]          │ │
│  │  ┌────────────────┐                                            │ │
│  │  │ ⚠ video_c.mp4  │                                            │ │
│  │  │ 路径已失效      │                                            │ │
│  │  │ [上][下][删除] │                                            │ │
│  │  └────────────────┘                                            │ │
│  └─────────────────────────────────────────────────────────────────┘ │
│                                                                     │
│  ┌─ 卡槽 3 (空) ───────────────────────────── [上][下][删除] ──────┐ │
│  │  [+ 添加片段]                                                   │ │
│  └─────────────────────────────────────────────────────────────────┘ │
│                                                                     │
│  [+ 添加卡槽]                                                        │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

**渲染中状态（所有编辑控件禁用）：**

```
┌─────────────────────────────────────────────────────────────────────┐
│  <- 返回    工程名称 A                          [渲染中... 58%]      │
├─────────────────────────────────────────────────────────────────────┤
│  （卡槽和片段列表变为只读，所有增删排序按钮禁用）                        │
│  ...                                                                │
└─────────────────────────────────────────────────────────────────────┘
```

> **布局说明：** 顶部栏固定 48px；内容区垂直滚动，padding 20px；卡槽间距 12px；片段卡片横向排列，宽度固定 160px，超出换行；卡槽内 padding 12px。

#### 6.1.2 页面组件规约

---

**EditorHeader（EditorHeader）**

> 顶部导航栏，显示工程名、返回按钮和导出入口。
> **关联业务规则：** BR-02, BR-03, BR-06

**数据字典**

Props：

| 属性名 | 类型 | 必填 | 说明 |
|:---|:---|:---:|:---|
| `project` | Project | ✓ | → 实体定义见 §2.2 |
| `slots` | Array\<Slot\> | ✓ | 用于导出前置校验计数 |
| `slotStatuses` | Map\<string, SlotStatus\> | ✓ | key 为 slot.id，用于校验 BR-02/BR-03 |
| `onBack` | () => void | ✓ | 返回列表页回调 |
| `onExport` | () => void | ✓ | 触发导出弹窗回调 |

Local State：无

**交互与逻辑规约**

| UI 元素 / 区域 | 依赖数据 | 状态规则与显示逻辑 | 交互事件 |
|:---|:---|:---|:---|
| **「← 返回」按钮** | `project.status` | 任何状态下均可点击（包括 RENDERING） | → E-HDR-01 |
| **工程名称** | `project.name` | 只读显示；超过 30 字符截断 + tooltip | — |
| **「导出视频」按钮** | `project.status`, `slots`, `slotStatuses` | 见下方导出按钮状态规则 | → E-HDR-02 |
| **进度提示区** | `project.status` | `RENDERING` → 显示「渲染中... {percent}%」；其他 → 隐藏 | — |

**导出按钮状态规则：**
- `project.status === 'RENDERING'` → 隐藏按钮，显示进度提示区
- `project.status === 'VALIDATING'` → 按钮禁用
- `slots.length === 0` → 按钮禁用，hover tooltip「请先添加卡槽」（BR-02）
- 存在 `slotStatus === EMPTY` → 按钮禁用，hover tooltip「存在空卡槽，请填入片段」（BR-02）
- 存在 `slotStatus ∈ {PARTIAL_INVALID, ALL_INVALID}` → 按钮禁用，hover tooltip「存在失效片段，请删除或重新关联」（BR-03）
- 其他 → 按钮可用

**事件明细：**

- **E-HDR-01 — 点击「← 返回」：** 触发 `onBack` 回调，导航至 `/`（工程列表页）
- **E-HDR-02 — 点击「导出视频」：** 触发 `onExport` 回调，EditorPage 打开 ExportSettingsModal

---

**SlotList（SlotList）**

> 卡槽列表容器，渲染所有 SlotItem 并处理卡槽级操作。
> **关联业务规则：** BR-01

**数据字典**

Props：

| 属性名 | 类型 | 必填 | 说明 |
|:---|:---|:---:|:---|
| `slots` | Array\<Slot & { clips: Clip[], slotStatus: SlotStatus }\> | ✓ | → Slot/Clip 实体见 §2.2；slotStatus 由调用方计算后附带 |
| `projectStatus` | ProjectStatus | ✓ | → 枚举见 §2.1；用于全局禁用控制 |
| `onAddSlot` | () => void | ✓ | 添加卡槽回调 |
| `onDeleteSlot` | (slotId: string) => void | ✓ | 删除卡槽回调 |
| `onMoveSlot` | (slotId: string, direction: 'up' \| 'down') => void | ✓ | 移动卡槽回调 |
| `onAddClips` | (slotId: string, filePaths: string[]) => void | ✓ | 添加片段回调（文件选择后） |
| `onDeleteClip` | (clipId: string) => void | ✓ | 删除片段回调 |
| `onMoveClip` | (clipId: string, direction: 'up' \| 'down') => void | ✓ | 移动片段回调 |

Local State：无

**交互与逻辑规约**

| UI 元素 / 区域 | 依赖数据 | 状态规则与显示逻辑 | 交互事件 |
|:---|:---|:---|:---|
| **卡槽列表** | `slots` | 按 `slot.order` 升序渲染 SlotItem | — |
| **空状态提示** | `slots` | `slots.length === 0` → 显示「点击「+ 添加卡槽」开始搭建出片结构」 | — |
| **AddSlotButton** | `projectStatus` | `RENDERING` 或 `VALIDATING` → 禁用（BR-01） | → E-SL-01 |

**事件明细：**

- **E-SL-01 — 点击「+ 添加卡槽」：**
  - **前置条件：** `projectStatus` ∉ `{RENDERING, VALIDATING}`（BR-01）
  - **Action：** 触发 `onAddSlot`，Main Process 创建新卡槽（名称默认「卡槽 {n+1}」），editorStore 更新

---

**SlotItem（SlotItem）**

> 单个卡槽，包含卡槽头部和片段列表。
> **关联业务规则：** BR-01

**数据字典**

Props：

| 属性名 | 类型 | 必填 | 说明 |
|:---|:---|:---:|:---|
| `slot` | Slot | ✓ | → 实体定义见 §2.2 |
| `clips` | Array\<Clip\> | ✓ | → 实体定义见 §2.2；按 clip.order 升序 |
| `slotStatus` | SlotStatus | ✓ | → 枚举见 §2.1 |
| `index` | Number | ✓ | 当前卡槽在列表中的位置（0-based） |
| `totalSlots` | Number | ✓ | 卡槽总数，用于禁用边界排序按钮 |
| `projectStatus` | ProjectStatus | ✓ | 全局禁用控制 |
| `onDelete` | () => void | ✓ | 删除本卡槽 |
| `onMoveUp` | () => void | ✓ | 上移 |
| `onMoveDown` | () => void | ✓ | 下移 |
| `onAddClips` | (filePaths: string[]) => void | ✓ | 添加片段 |
| `onDeleteClip` | (clipId: string) => void | ✓ | 删除片段 |
| `onMoveClip` | (clipId: string, direction: 'up' \| 'down') => void | ✓ | 移动片段 |

Local State：无

**交互与逻辑规约**

| UI 元素 / 区域 | 依赖数据 | 状态规则与显示逻辑 | 交互事件 |
|:---|:---|:---|:---|
| **卡槽标题** | `slot.name`, `index` | 显示 `slot.name`（默认「卡槽 {index+1}」） | — |
| **失效警告横幅** | `slotStatus` | `PARTIAL_INVALID` → 显示「⚠ X 个片段路径失效」；`ALL_INVALID` → 显示「⚠ 所有片段路径失效」；`FILLED` / `EMPTY` → 隐藏 | — |
| **「上移」按钮** | `index`, `projectStatus` | `index === 0` 或 `projectStatus ∈ {RENDERING, VALIDATING}` → 禁用（BR-01） | → E-SI-01 |
| **「下移」按钮** | `index`, `totalSlots`, `projectStatus` | `index === totalSlots-1` 或 `projectStatus ∈ {RENDERING, VALIDATING}` → 禁用（BR-01） | → E-SI-02 |
| **「删除卡槽」按钮** | `projectStatus` | `RENDERING` 或 `VALIDATING` → 禁用（BR-01） | → E-SI-03 |

**事件明细：**

- **E-SI-01 — 点击「上移」：** 触发 `onMoveUp`
- **E-SI-02 — 点击「下移」：** 触发 `onMoveDown`
- **E-SI-03 — 点击「删除卡槽」：** 触发 `onDelete`（无需二次确认，操作可通过撤销恢复；若无撤销则直接删除）

---

**ClipList（ClipList）**

> 卡槽内的片段横向列表。
> **关联业务规则：** BR-01, BR-04

**数据字典**

Props：

| 属性名 | 类型 | 必填 | 说明 |
|:---|:---|:---:|:---|
| `clips` | Array\<Clip\> | ✓ | → 实体定义见 §2.2；按 clip.order 升序 |
| `projectStatus` | ProjectStatus | ✓ | 全局禁用控制 |
| `onAddClips` | (filePaths: string[]) => void | ✓ | 通过系统文件对话框选择文件后回调 |
| `onDeleteClip` | (clipId: string) => void | ✓ | 删除片段 |
| `onMoveClip` | (clipId: string, direction: 'up' \| 'down') => void | ✓ | 移动片段 |

Local State：无

**交互与逻辑规约**

| UI 元素 / 区域 | 依赖数据 | 状态规则与显示逻辑 | 交互事件 |
|:---|:---|:---|:---|
| **片段卡片列表** | `clips` | 按 `clip.order` 升序横向排列 ClipItem | — |
| **「+ 添加片段」按钮** | `projectStatus` | `RENDERING` 或 `VALIDATING` → 禁用（BR-01） | → E-CL-01 |

**事件明细：**

- **E-CL-01 — 点击「+ 添加片段」：**
  - **前置条件：** `projectStatus` ∉ `{RENDERING, VALIDATING}`（BR-01）
  - 调用 IPC `dialog:open-files`，打开系统多文件选择对话框（过滤器：视频文件）
  - **用户取消：** 无操作
  - **用户选择文件：** 触发 `onAddClips(filePaths)`
  - Main Process 解析每个文件的 `duration_ms` 并创建 Clip 记录（BR-04），editorStore 更新

---

**ClipItem（ClipItem）**

> 单个片段卡片，展示文件名、时长，支持移动和删除。
> **关联业务规则：** BR-01

**数据字典**

Props：

| 属性名 | 类型 | 必填 | 说明 |
|:---|:---|:---:|:---|
| `clip` | Clip | ✓ | → 实体定义见 §2.2 |
| `index` | Number | ✓ | 当前片段在卡槽内的位置（0-based） |
| `totalClips` | Number | ✓ | 卡槽内片段总数 |
| `projectStatus` | ProjectStatus | ✓ | 全局禁用控制 |
| `onDelete` | () => void | ✓ | 删除本片段 |
| `onMoveUp` | () => void | ✓ | 前移（向左） |
| `onMoveDown` | () => void | ✓ | 后移（向右） |

Local State：无

**交互与逻辑规约**

| UI 元素 / 区域 | 依赖数据 | 状态规则与显示逻辑 | 交互事件 |
|:---|:---|:---|:---|
| **卡片整体** | `clip.is_valid` | `is_valid = false` → 卡片显示警告色边框和「⚠ 路径已失效」覆盖层 | — |
| **文件名** | `clip.file_name` | 超过 **16** 字符截断 + tooltip 显示完整路径 | — |
| **时长** | `clip.duration_ms`, `clip.is_valid` | `is_valid = true` → 格式化显示 `HH:mm:ss`；`is_valid = false` → 显示「—」 | — |
| **「前移」按钮** | `index`, `projectStatus` | `index === 0` 或 `RENDERING/VALIDATING` → 禁用（BR-01） | → E-CI-01 |
| **「后移」按钮** | `index`, `totalClips`, `projectStatus` | `index === totalClips-1` 或 `RENDERING/VALIDATING` → 禁用（BR-01） | → E-CI-02 |
| **「删除」按钮** | `projectStatus` | `RENDERING` 或 `VALIDATING` → 禁用（BR-01） | → E-CI-03 |

**事件明细：**

- **E-CI-01 — 点击「前移」：** 触发 `onMoveUp`
- **E-CI-02 — 点击「后移」：** 触发 `onMoveDown`
- **E-CI-03 — 点击「删除」：** 触发 `onDelete`

---

### 6.2 附属页: 导出设置弹窗 (PAGE-001-001)

- **目的:** 设置导出分辨率、码率、输出路径，并发起导出任务
- **触发条件:** EditorHeader 导出按钮可用时点击「导出视频」

#### 6.2.1 页面原型线框稿

```
┌────────────────────────────────────────────────────────┐
│  导出视频                                         [✕]  │
├────────────────────────────────────────────────────────┤
│                                                        │
│  分辨率      [1920x1080  ▼]                            │
│  码率        [8000k      ▼]                            │
│  保存路径    [/Desktop/工程名_20260416.mp4]  [选择路径]  │
│                                                        │
│                              [取消]  [开始导出]         │
└────────────────────────────────────────────────────────┘
```

#### 6.2.2 页面组件规约

**ExportSettingsModal（ExportSettingsModal）**

> **关联业务规则：** BR-05

**数据字典**

Props：

| 属性名 | 类型 | 必填 | 说明 |
|:---|:---|:---:|:---|
| `isOpen` | Boolean | ✓ | 控制显示/隐藏 |
| `project` | Project | ✓ | 用于生成默认输出文件名 |
| `onClose` | () => void | ✓ | 关闭回调 |
| `onStartExport` | (params: ExportParams) => Promise\<void\> | ✓ | → ExportParams 定义见 §2.2 |

Local State：

| 状态名 | 类型 | 初始值 | 说明 |
|:---|:---|:---|:---|
| `params` | ExportParams | 见下方 | 导出参数，打开时从配置读取默认值 |
| `isStarting` | Boolean | `false` | 防重复点击 |

> `params` 初始值：`resolution = config.export.defaultResolution`，`bitrate = config.export.defaultBitrate`，`output_path = config.export.defaultOutputDir + "/" + project.name + "_" + timestamp + ".mp4"`

**交互与逻辑规约**

| UI 元素 / 区域 | 依赖数据 | 状态规则与显示逻辑 | 交互事件 |
|:---|:---|:---|:---|
| **分辨率下拉** | `params.resolution` | 选项：`1920x1080` / `1280x720` / `3840x2160` | → E-ESM-01 |
| **码率下拉** | `params.bitrate` | 选项：`4000k` / `8000k` / `16000k` | → E-ESM-02 |
| **路径输入框** | `params.output_path` | 只读展示，通过「选择路径」按钮修改 | — |
| **「选择路径」按钮** | — | 始终可用 | → E-ESM-03 |
| **「取消」按钮** | `isStarting` | `isStarting = true` → 禁用 | → E-ESM-04 |
| **「开始导出」按钮** | `params.output_path`, `isStarting` | `output_path` 为空或 `isStarting` → 禁用 | → E-ESM-05 |

**事件明细：**

- **E-ESM-01 — 切换分辨率：** 更新 `params.resolution`
- **E-ESM-02 — 切换码率：** 更新 `params.bitrate`
- **E-ESM-03 — 点击「选择路径」：** 调用 IPC `dialog:save-file`，用户选择后更新 `params.output_path`；取消则不变
- **E-ESM-04 — 点击「取消」：** 触发 `onClose`
- **E-ESM-05 — 点击「开始导出」：**
  1. 设 `isStarting = true`
  2. 调用 `onStartExport(params)`
  3. **成功（IPC 接受任务）：** 触发 `onClose`，ExportProgressModal 自动打开（exportState.phase 变为 `queued`）
  4. **失败（路径无权限等前置错误）：** 显示 Toast 错误，重置 `isStarting = false`

---

### 6.3 附属页: 导出进度弹窗 (PAGE-001-002)

- **目的:** 展示渲染进度，支持取消导出
- **触发条件:** `exportState.phase` 变为 `queued` 或 `rendering` 时自动弹出（由 EditorPage 控制 isOpen）

#### 6.3.1 页面原型线框稿

**渲染进行中：**

```
┌────────────────────────────────────────────────────────┐
│  正在导出...                                      [✕]  │  ← ✕ 禁用
├────────────────────────────────────────────────────────┤
│                                                        │
│  工程名称 A  →  /Desktop/工程名_20260416.mp4            │
│                                                        │
│  ████████████████░░░░░░░░░░░░░░  58%                   │
│  预计剩余：约 2 分钟                                    │
│                                                        │
│                                       [取消导出]        │
└────────────────────────────────────────────────────────┘
```

**导出成功：**

```
┌────────────────────────────────────────────────────────┐
│  导出完成                                         [✕]  │
├────────────────────────────────────────────────────────┤
│                                                        │
│  ✓  已保存至 /Desktop/工程名_20260416.mp4               │
│                                                        │
│                                          [关闭]         │
└────────────────────────────────────────────────────────┘
```

**导出失败：**

```
┌────────────────────────────────────────────────────────┐
│  导出失败                                         [✕]  │
├────────────────────────────────────────────────────────┤
│                                                        │
│  ✗  渲染失败：[错误摘要信息]                             │
│                                                        │
│                               [关闭]  [重新导出]        │
└────────────────────────────────────────────────────────┘
```

#### 6.3.2 页面组件规约

**ExportProgressModal（ExportProgressModal）**

> **关联业务规则：** BR-06

**数据字典**

Props：

| 属性名 | 类型 | 必填 | 说明 |
|:---|:---|:---:|:---|
| `isOpen` | Boolean | ✓ | 控制显示/隐藏 |
| `exportState` | ExportState | ✓ | 见下方 ExportState 定义 |
| `onCancel` | () => void | ✓ | 取消导出回调 |
| `onClose` | () => void | ✓ | 关闭弹窗回调（成功/失败后） |
| `onRetry` | () => void | ✓ | 重新导出回调（打开 ExportSettingsModal） |

Local State：无

> **ExportState 结构（仅 editorStore 内使用，不持久化）：**
>
> | 字段名 | 类型 | 说明 |
> |:---|:---|:---|
> | `phase` | `'idle' \| 'queued' \| 'rendering' \| 'done' \| 'failed'` | 导出阶段 |
> | `percent` | Number | 渲染进度 0–100 |
> | `outputPath` | String \| null | 输出路径 |
> | `errorMessage` | String \| null | 失败时的错误摘要 |

**交互与逻辑规约**

| UI 元素 / 区域 | 依赖数据 | 状态规则与显示逻辑 | 交互事件 |
|:---|:---|:---|:---|
| **弹窗标题** | `exportState.phase` | `rendering/queued` → 「正在导出...」；`done` → 「导出完成」；`failed` → 「导出失败」 | — |
| **关闭按钮（右上角）** | `exportState.phase` | `rendering/queued` → 禁用（BR-06）；`done/failed` → 可用 | → E-EPM-03 |
| **进度条区域** | `exportState.phase`, `percent` | `rendering/queued` → 显示进度条和百分比；`done/failed` → 隐藏 | — |
| **成功提示** | `exportState.phase`, `outputPath` | `done` → 显示「✓ 已保存至 {outputPath}」 | — |
| **失败提示** | `exportState.phase`, `errorMessage` | `failed` → 显示「✗ 渲染失败：{errorMessage}」 | — |
| **「取消导出」按钮** | `exportState.phase` | 仅 `rendering/queued` 时显示 | → E-EPM-01 |
| **「关闭」按钮** | `exportState.phase` | 仅 `done` 时显示 | → E-EPM-03 |
| **「关闭」+「重新导出」按钮** | `exportState.phase` | 仅 `failed` 时显示 | → E-EPM-03, E-EPM-04 |

**事件明细：**

- **E-EPM-01 — 点击「取消导出」：**
  1. 触发 `onCancel`
  2. EditorPage 调用 IPC `export:cancel`
  3. Main Process 终止 FFmpeg 子进程，Project.status 回到 `DRAFT`
  4. `exportState.phase` 重置为 `idle`，弹窗关闭
- **E-EPM-03 — 点击「关闭」：** 触发 `onClose`，`exportState.phase` 重置为 `idle`
- **E-EPM-04 — 点击「重新导出」：** 触发 `onRetry`，关闭本弹窗并打开 ExportSettingsModal

---

## 7. UML 图（附）

```mermaid
sequenceDiagram
    actor User
    participant UI as EditorPage
    participant ESM as ExportSettingsModal
    participant IPC as IPC export:start
    participant FFmpeg as FFmpeg 子进程
    participant Store as editorStore

    User->>UI: 点击「导出视频」（前置校验通过）
    UI->>ESM: isOpen = true
    User->>ESM: 确认参数，点击「开始导出」
    ESM->>IPC: invoke('export:start', params)
    IPC-->>Store: exportState.phase = 'queued'
    Store-->>UI: 自动打开 ExportProgressModal
    IPC->>FFmpeg: spawn FFmpeg 子进程
    FFmpeg-->>IPC: stderr progress
    IPC-->>Store: exportState.phase = 'rendering', percent++
    Store-->>UI: 进度条更新

    alt 渲染成功
        FFmpeg-->>IPC: exit code 0
        IPC-->>Store: project.status = EXPORTED
        IPC-->>Store: exportState.phase = 'done', outputPath = ...
        Store-->>UI: 显示成功界面
    else 渲染失败
        FFmpeg-->>IPC: exit code != 0
        IPC-->>Store: project.status = RENDER_FAILED
        IPC-->>Store: exportState.phase = 'failed', errorMessage = ...
        Store-->>UI: 显示失败界面
    end
```

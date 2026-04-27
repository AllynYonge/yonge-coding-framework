# mixer-view-project-list 页面实现规范

## 1. 页面功能概述

* **页面目标:** 展示所有本地混剪工程，支持新建和删除工程，作为应用入口页。

* **核心功能说明:**

| 变更类型 | 功能名称 | 功能摘要 | 解决的核心问题 | 优先级 |
|:---|:---|:---|:---|:---:|
| 新增 | 工程列表展示 | 以卡片网格展示所有本地工程，含名称、状态、更新时间 | 快速找到并进入已有工程 | P0 |
| 新增 | 新建工程 | 输入工程名称后创建新工程并跳转编辑页 | 快速开始新的混剪任务 | P0 |
| 新增 | 删除工程 | 二次确认后删除工程数据（不删除素材文件） | 管理本地工程列表 | P0 |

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
| `DRAFT` | 草稿，可自由编辑 | → `RENDERING` | 对应业务状态「草稿」 |
| `RENDERING` | 渲染中，不可编辑 | → `EXPORTED` · `RENDER_FAILED` | 对应业务状态「渲染中」 |
| `EXPORTED` | 已导出，可继续编辑 | → `DRAFT` | 对应业务状态「已导出」 |
| `RENDER_FAILED` | 渲染失败，可重新导出 | → `RENDERING` | 对应业务状态「渲染失败」 |
| `VALIDATING` | 路径校验中（技术扩展） | → `DRAFT` · `EXPORTED` · `RENDER_FAILED` | 工程打开时短暂中间态，不持久化 |

### 2.2 业务实体结构

#### Project

> 混剪工程主体，列表页展示和操作的核心实体

| 字段名 | 类型 | 说明 |
|:---|:---|:---|
| `id` | String | 工程唯一标识（UUID） |
| `name` | String | 工程名称，本地唯一，不可为空 |
| `status` | ProjectStatus | → 枚举定义见 §2.1 |
| `created_at` | Number | 创建时间戳（ms） |
| `updated_at` | Number | 最后更新时间戳（ms） |

---

## 3. 页面索引

| ID | 页面名称 | 页面类型 | 说明 |
|:---|:---|:---|:---|
| PAGE-001 | 工程列表页 | 核心页 | 应用入口，展示所有工程卡片 |
| PAGE-001-001 | 新建工程弹窗 | 弹窗 | 点击「+ 新建工程」触发 |
| PAGE-001-002 | 删除确认弹窗 | 弹窗 | 点击卡片删除按钮触发，二次确认 |

---

## 4. 组件架构总览

### 4.1 组件树与状态归属

```
ProjectListPage（持有: deleteTarget）
├── AppHeader
│   Emits（触发事件）→ onNewProject
├── ProjectGrid
│   Props（传入属性）← projects, isLoading
│   Emits（触发事件）→ onOpenProject, onDeleteRequest
│   └── ProjectCard（for each project）
│       Props（传入属性）← project
│       Emits（触发事件）→ onOpen, onDeleteRequest
├── EmptyState（projects.length === 0 且 !isLoading 时渲染）
│   Emits（触发事件）→ onNewProject
├── NewProjectModal
│   Props（传入属性）← isOpen
│   Emits（触发事件）→ onClose, onConfirm
│   Local State（局部状态）: name, isSubmitting, nameError
└── DeleteConfirmModal
    Props（传入属性）← isOpen, targetProject
    Emits（触发事件）→ onClose, onConfirm
    Local State（局部状态）: isDeleting
```

> `projects` 和 `isLoading` 来自 `projectStore`，ProjectListPage 直接订阅，不作为 Props 层层传递。`deleteTarget` 为 ProjectListPage 局部状态，记录待删除的工程对象。

### 4.2 关键数据流示意

```mermaid
flowchart TD
    Store[projectStore\nprojects, isLoading]
    PLP[ProjectListPage]
    PG[ProjectGrid]
    PC[ProjectCard]
    NPM[NewProjectModal]
    DCM[DeleteConfirmModal]

    Store -- 订阅 projects, isLoading --> PLP
    PLP -- projects, isLoading --> PG
    PG -- project --> PC
    PC -- onDeleteRequest --> PLP
    PC -- onOpen --> Router[导航至 /editor/:id]
    PLP -- isOpen, targetProject --> DCM
    PLP -- isOpen --> NPM
    NPM -- onConfirm(name) --> PLP
    PLP -- invoke project:create --> Store
    DCM -- onConfirm --> PLP
    PLP -- invoke project:delete --> Store
```

---

## 5. 核心业务规则摘要

| 编号 | 规则 | 涉及组件 |
|:---|:---|:---|
| **BR-01** | 工程名称不能为空，且在本地唯一；重名时阻止创建并提示修改 | NewProjectModal |
| **BR-02** | 删除工程只删除工程数据，不删除本地素材文件；需二次确认 | DeleteConfirmModal |
| **BR-03** | `RENDERING` 状态的工程不可删除，删除按钮禁用 | ProjectCard |
| **BR-04** | 工程列表按 `updated_at` 降序排列（最近修改的在前） | ProjectGrid |

---

## 6. 页面原型与组件设计

### 6.1 核心页面: 工程列表页 (PAGE-001)

#### 6.1.1 页面原型线框稿

**常规状态（有工程）：**

```
┌──────────────────────────────────────────────────────────────┐
│  🎬 MixCut                                    [+ 新建工程]    │
├──────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐       │
│  │              │  │              │  │              │       │
│  │  工程名称 A   │  │  工程名称 B   │  │  工程名称 C   │       │
│  │              │  │              │  │              │       │
│  │  ● 草稿      │  │  ✓ 已导出    │  │  ✗ 渲染失败  │       │
│  │  04-16 10:23 │  │  04-15 18:00 │  │  04-14 09:11 │       │
│  │         [🗑] │  │         [🗑] │  │         [🗑] │       │
│  └──────────────┘  └──────────────┘  └──────────────┘       │
│                                                              │
│  ┌──────────────┐                                            │
│  │  工程名称 D   │                                            │
│  │  ⟳ 渲染中    │  ← 删除按钮禁用                             │
│  │  04-16 11:45 │                                            │
│  │         [🗑̶] │                                            │
│  └──────────────┘                                            │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

**空状态（无工程）：**

```
┌──────────────────────────────────────────────────────────────┐
│  🎬 MixCut                                    [+ 新建工程]    │
├──────────────────────────────────────────────────────────────┤
│                                                              │
│                        📁                                    │
│                   还没有工程                                  │
│              点击「新建工程」开始创作                           │
│                   [+ 新建工程]                                │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

> **布局说明：** 顶部栏固定高度 48px；内容区 padding 24px；卡片网格 3 列（≥ 900px）/ 2 列（600–899px）/ 1 列（< 600px）；卡片固定宽度自适应列宽，最小 180px。

#### 6.1.2 页面组件规约

---

**AppHeader（AppHeader）**

**数据字典**

Props：无 · Local State：无

**交互与逻辑规约**

| UI 元素 / 区域 | 依赖数据 | 状态规则与显示逻辑 | 交互事件 |
|:---|:---|:---|:---|
| **应用名称「MixCut」** | — | 固定文本 | — |
| **「+ 新建工程」按钮** | — | 始终可用 | → E-HDR-01 |

**事件明细：**

- **E-HDR-01 — 点击「+ 新建工程」：** 触发 `onNewProject` 回调，ProjectListPage 将 `isNewProjectModalOpen` 设为 `true`

---

**ProjectGrid（ProjectGrid）**

> **关联业务规则：** BR-04

**数据字典**

Props：

| 属性名 | 类型 | 必填 | 说明 |
|:---|:---|:---:|:---|
| `projects` | Array\<Project\> | ✓ | → 实体定义见 §2.2；调用方保证按 `updated_at` 降序传入（BR-04） |
| `isLoading` | Boolean | ✓ | 数据加载中状态 |
| `onOpenProject` | (id: string) => void | ✓ | 打开工程回调 |
| `onDeleteRequest` | (project: Project) => void | ✓ | 请求删除工程回调 |

Local State：无

**交互与逻辑规约**

| UI 元素 / 区域 | 依赖数据 | 状态规则与显示逻辑 | 交互事件 |
|:---|:---|:---|:---|
| **骨架屏占位** | `isLoading` | `isLoading = true` → 显示 3 个骨架卡片 | — |
| **卡片网格** | `projects`, `isLoading` | `!isLoading && projects.length > 0` → 渲染 ProjectCard 列表 | — |
| **EmptyState** | `projects`, `isLoading` | `!isLoading && projects.length === 0` → 显示空状态组件 | — |

---

**ProjectCard（ProjectCard）**

> **关联业务规则：** BR-02, BR-03

**数据字典**

Props：

| 属性名 | 类型 | 必填 | 说明 |
|:---|:---|:---:|:---|
| `project` | Project | ✓ | → 实体定义见 §2.2 |
| `onOpen` | () => void | ✓ | 打开工程回调 |
| `onDeleteRequest` | () => void | ✓ | 请求删除回调 |

Local State：无

**交互与逻辑规约**

| UI 元素 / 区域 | 依赖数据 | 状态规则与显示逻辑 | 交互事件 |
|:---|:---|:---|:---|
| **卡片主体（可点击区域）** | `project.status` | `RENDERING` 或 `VALIDATING` → 禁用点击，鼠标指针 `default` | → E-CARD-01 |
| **工程名称** | `project.name` | 超过 **20** 字符截断显示 `...`，hover 显示完整名称 tooltip | — |
| **状态标签** | `project.status` | 见下方状态标签显示规则 | — |
| **更新时间** | `project.updated_at` | 格式化为 `MM-DD HH:mm` | — |
| **删除按钮** | `project.status` | `RENDERING` → 禁用（**BR-03**）；其他 → 可用 | → E-CARD-02 |

**状态标签显示规则：**
- `DRAFT` → 灰色圆点 + 「草稿」
- `RENDERING` → 旋转加载图标 + 「渲染中」（蓝色）
- `EXPORTED` → 绿色勾 + 「已导出」
- `RENDER_FAILED` → 红色叉 + 「渲染失败」
- `VALIDATING` → 旋转加载图标 + 「校验中」（灰色）

**事件明细：**

- **E-CARD-01 — 点击卡片主体：**
  - **前置条件：** `project.status` ∉ `{RENDERING, VALIDATING}`
  - **Action：** 触发 `onOpen` 回调
  - **异常路径：** `RENDERING` / `VALIDATING` 时不响应点击
- **E-CARD-02 — 点击删除按钮：**
  - **前置条件：** `project.status` ≠ `RENDERING`（**BR-03**）
  - **Action：** 触发 `onDeleteRequest` 回调

---

**EmptyState（EmptyState）**

**数据字典**

Props：无 · Local State：无

**交互与逻辑规约**

| UI 元素 / 区域 | 依赖数据 | 状态规则与显示逻辑 | 交互事件 |
|:---|:---|:---|:---|
| **图标 + 文案** | — | 固定显示「还没有工程 / 点击「新建工程」开始创作」 | — |
| **「+ 新建工程」按钮** | — | 始终可用 | → E-EMPTY-01 |

**事件明细：**

- **E-EMPTY-01 — 点击「+ 新建工程」：** 触发 `onNewProject` 回调

---

### 6.2 附属页: 新建工程弹窗 (PAGE-001-001)

- **目的:** 收集工程名称，创建新工程
- **触发条件:** 点击 AppHeader 或 EmptyState 中的「+ 新建工程」按钮

#### 6.2.1 页面原型线框稿

```
┌──────────────────────────────────────────────┐
│  新建工程                                [✕]  │
├──────────────────────────────────────────────┤
│                                              │
│  工程名称                                    │
│  ┌──────────────────────────────────────┐   │
│  │ 请输入工程名称                         │   │
│  └──────────────────────────────────────┘   │
│  ⚠ 工程名称已存在，请换一个名称              │  ← 仅校验失败时显示
│                                              │
│                        [取消]  [创建工程]     │
└──────────────────────────────────────────────┘
```

#### 6.2.2 页面组件规约

**NewProjectModal（NewProjectModal）**

> **关联业务规则：** BR-01

**数据字典**

Props：

| 属性名 | 类型 | 必填 | 说明 |
|:---|:---|:---:|:---|
| `isOpen` | Boolean | ✓ | 控制弹窗显示/隐藏 |
| `onClose` | () => void | ✓ | 关闭弹窗回调 |
| `onConfirm` | (name: string) => Promise\<void\> | ✓ | 确认创建回调，调用方负责 IPC 和 store 更新 |

Local State：

| 状态名 | 类型 | 初始值 | 说明 |
|:---|:---|:---|:---|
| `name` | String | `""` | 工程名称输入值 |
| `nameError` | String \| null | `null` | 校验错误信息 |
| `isSubmitting` | Boolean | `false` | 提交中状态，防重复提交 |

**交互与逻辑规约**

| UI 元素 / 区域 | 依赖数据 | 状态规则与显示逻辑 | 交互事件 |
|:---|:---|:---|:---|
| **弹窗整体** | `isOpen` | `isOpen = false` → 不渲染；打开时重置所有 Local State | — |
| **名称输入框** | `name`, `nameError` | `nameError ≠ null` → 输入框红色边框 | → E-NPM-01 |
| **错误提示文案** | `nameError` | `nameError ≠ null` → 显示错误文案；否则隐藏 | — |
| **「取消」按钮** | `isSubmitting` | `isSubmitting = true` → 禁用 | → E-NPM-02 |
| **「创建工程」按钮** | `name`, `isSubmitting` | `name.trim() === ""` 或 `isSubmitting = true` → 禁用 | → E-NPM-03 |

**事件明细：**

- **E-NPM-01 — 输入框内容变化：** 更新 `name`；若 `nameError ≠ null` 则清空 `nameError`
- **E-NPM-02 — 点击「取消」：** 触发 `onClose`；弹窗关闭后 Local State 自动重置（由 `isOpen` 变化触发）
- **E-NPM-03 — 点击「创建工程」：**
  - **前置条件：** `name.trim() ≠ ""` 且 `!isSubmitting`
  1. 设 `isSubmitting = true`
  2. 调用 `onConfirm(name.trim())`
  3. **成功：** 触发 `onClose`，ProjectListPage 导航至新工程编辑页（**BR-01** 通过）
  4. **失败（名称重复）：** 设 `nameError = "工程名称已存在，请换一个名称"`（**BR-01**）
  5. **失败（其他）：** 显示全局 Toast 错误提示
  6. 重置 `isSubmitting = false`

---

### 6.3 附属页: 删除确认弹窗 (PAGE-001-002)

- **目的:** 二次确认删除操作，防止误删
- **触发条件:** 点击 ProjectCard 的删除按钮

#### 6.3.1 页面原型线框稿

```
┌──────────────────────────────────────────────┐
│  删除工程                                [✕]  │
├──────────────────────────────────────────────┤
│                                              │
│  确定删除「工程名称 A」吗？                    │
│  工程数据将被永久删除，素材文件不受影响。        │
│                                              │
│                        [取消]  [确认删除]     │
└──────────────────────────────────────────────┘
```

#### 6.3.2 页面组件规约

**DeleteConfirmModal（DeleteConfirmModal）**

> **关联业务规则：** BR-02

**数据字典**

Props：

| 属性名 | 类型 | 必填 | 说明 |
|:---|:---|:---:|:---|
| `isOpen` | Boolean | ✓ | 控制弹窗显示/隐藏 |
| `targetProject` | Project \| null | ✓ | 待删除的工程对象；`null` 时弹窗不渲染 |
| `onClose` | () => void | ✓ | 关闭弹窗回调 |
| `onConfirm` | () => Promise\<void\> | ✓ | 确认删除回调 |

Local State：

| 状态名 | 类型 | 初始值 | 说明 |
|:---|:---|:---|:---|
| `isDeleting` | Boolean | `false` | 删除请求进行中 |

**交互与逻辑规约**

| UI 元素 / 区域 | 依赖数据 | 状态规则与显示逻辑 | 交互事件 |
|:---|:---|:---|:---|
| **确认文案** | `targetProject.name` | 显示「确定删除「{name}」吗？」 | — |
| **说明文案** | — | 固定显示「工程数据将被永久删除，素材文件不受影响。」（**BR-02**） | — |
| **「取消」按钮** | `isDeleting` | `isDeleting = true` → 禁用 | → E-DCM-01 |
| **「确认删除」按钮** | `isDeleting` | `isDeleting = true` → 禁用 + Loading 指示器 | → E-DCM-02 |

**事件明细：**

- **E-DCM-01 — 点击「取消」：** 触发 `onClose`
- **E-DCM-02 — 点击「确认删除」：**
  1. 设 `isDeleting = true`
  2. 调用 `onConfirm()`
  3. **成功：** 触发 `onClose`，projectStore 移除该工程，列表自动更新
  4. **失败：** 显示全局 Toast 错误提示
  5. 重置 `isDeleting = false`

---

## 7. UML 图（附）

```mermaid
sequenceDiagram
    actor User
    participant UI as ProjectListPage
    participant Modal as NewProjectModal
    participant IPC as IPC project:create
    participant Store as projectStore

    User->>UI: 点击「+ 新建工程」
    UI->>Modal: isOpen = true
    User->>Modal: 输入工程名称，点击「创建工程」
    Modal->>IPC: invoke('project:create', { name })
    alt 名称重复
        IPC-->>Modal: error: NAME_DUPLICATE
        Modal->>Modal: nameError = "工程名称已存在"
    else 创建成功
        IPC-->>Store: 新增 Project 记录
        Store-->>UI: projects 更新
        UI->>Modal: onClose()
        UI->>UI: 导航至 /editor/:newId
    end
```

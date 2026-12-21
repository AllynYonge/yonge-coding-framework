# video-mixer — IPC 接口规范

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| 2026-10-25 | [local-video-mixer-mvp](../../../changes/archive/2026-10-25-local-video-mixer-mvp/ipc.md) | 首次创建：`project`（11 个 Command/Query + 1 个 Event）、`export`（1 个 Command + 3 个 Event）、`dialog`（2 个 Command）、`config`（1 个 Query）共 19 个 channel |
| 2026-10-25 | [project-rename-copy](../../../changes/archive/2026-10-25-project-rename-copy/ipc.md) | 新增 `project.rename`、`project.copy` 两个 Command；`ERR_NAME_EMPTY`、`ERR_NAME_DUPLICATE`、`ERR_PROJECT_LOCKED` 的触发范围扩大到重命名；不新增错误码与事件，共 21 个 channel |

## 通用约定

### 命名约定

- **capability**：单数领域词（camelCase），如 `project`、`export`、`dialog`、`config`
- **channel**：`capability.action`，如 `project.list`、`export.start`
- **事件 channel**：`capability.eventName`，如 `project.statusChanged`、`export.progress`
- **preload API**：`window.<capability>Api.<method>()`，如 `window.projectApi.list()`
- **payload 字段**：camelCase，与单元规范的业务字段一致；对应 [data-model.md](data-model.md) 的 snake_case 列名，如 `projectId` ↔ `project_id`、`durationMs` ↔ `duration_ms`

### 结果包装

所有 `ipcRenderer.invoke` 调用均返回 `IpcResult<T>`，不跨进程抛出异常。主进程 IPC Handler 的所有错误路径都以 `{ ok: false, error }` 返回。

```typescript
type IpcSuccess<T> = {
  ok: true
  data: T
}

type IpcFailure = {
  ok: false
  error: IpcError
}

type IpcResult<T> = IpcSuccess<T> | IpcFailure

type IpcError = {
  code: string        // 业务错误码，见下方错误码总览
  message: string     // 给开发者的错误说明，界面不直接展示
  details?: unknown   // 补充上下文，结构见各 channel 错误定义
  retryable: boolean  // 是否建议界面提供重试入口
}
```

### 错误码总览

| code | 含义 | retryable | 关联规则 |
|------|------|:---------:|----------|
| `ERR_INVALID_PARAMS` | 全部能力域：参数类型、必填项、枚举范围校验失败 | false | — |
| `ERR_NAME_EMPTY` | project：新建、重命名时，工程名称去除首尾空白后为空 | false | project-rename-copy:FEAT-1/BR-01 |
| `ERR_NAME_DUPLICATE` | project：新建、重命名时，工程名称与其他工程完全相同（区分大小写） | false | local-video-mixer-mvp:FEAT-1/BR-02、project-rename-copy:FEAT-1/BR-02 |
| `ERR_NOT_FOUND` | project / export：工程、卡槽或片段不存在 | false | — |
| `ERR_PROJECT_LOCKED` | project / export：工程 `status = RENDERING`，拒绝写操作、重命名或重复导出 | false | local-video-mixer-mvp:FEAT-1/BR-03、project-rename-copy:FEAT-1/BR-04 |
| `ERR_BOUNDARY` | project：插入位置或移动目标位置越界 | false | — |
| `ERR_PATH_NOT_ALLOWED` | project / export：路径不是系统对话框返回的结果，也不在其他允许来源内 | false | — |
| `ERR_FILE_NOT_ACCESSIBLE` | project：重新定位时所选文件不可访问 | false | — |
| `ERR_UNSUPPORTED_MEDIA` | project：素材时长解析失败、超时或时长 ≤ 0 | false | — |
| `ERR_DB_WRITE` | project / export：数据库读写失败，事务已回滚 | true | — |
| `ERR_EXPORT_LOCKED` | export：已有导出任务进行中 | false | — |
| `ERR_NO_SLOT` | export：工程没有卡槽 | false | FEAT-1/BR-01 |
| `ERR_EMPTY_SLOT` | export：存在没有片段的卡槽 | false | FEAT-2/BR-01 |
| `ERR_INVALID_CLIPS` | export：存在不可访问的片段 | false | FEAT-2/BR-02 |
| `ERR_INVALID_DURATION` | export：工程总时长 ≤ 0 | false | — |
| `ERR_OUTPUT_EXISTS` | export：导出目标文件已存在 | false | FEAT-2/BR-05 |
| `ERR_OUTPUT_PATH_NOT_WRITABLE` | export：导出目标目录不存在或不可写 | false | — |
| `ERR_CONFIG_READ` | config：应用配置文件无法读取或内容损坏 | false | — |

FFmpeg 不可用、渲染失败、应用退出中断等渲染阶段的失败不以错误码返回，统一通过 `export.failed` 事件送达。

### 事件推送约定

- **推送机制：** 主进程 `webContents.send(channel, payload)` → preload 转发给界面进程注册的回调。
- **订阅生命周期：** preload 为每个事件暴露 `on<Event>(handler)` 与 `off<Event>(handler)` 配对方法。`project.statusChanged` 由工程列表页、编辑页在进入页面时订阅，离开页面时取消；`export.progress`、`export.done`、`export.failed` 由 `editorStore` 在应用启动时订阅一次，应用运行期间不取消，离开编辑页后仍持续更新。
- **顺序保证：** 同一导出任务的事件由主进程按发生顺序发出：`project.statusChanged`（`RENDERING`）→ 若干 `export.progress` → 成功时 `export.progress`（100）、`project.statusChanged`（`EXPORTED`）、`export.done`；失败时 `project.statusChanged`（`RENDER_FAILED`）、`export.failed`。
- **与 invoke 的时序：** `export.start` 受理时先推送 `project.statusChanged`（`RENDERING`）再返回；渲染进度事件可能早于 invoke 结果到达，界面进程按事件中的 `projectId` 处理，不依赖到达顺序。
- **限流与去重：** `export.progress` 由主进程限流为每 500ms 最多一次，界面进程不再去重；`export.done`、`export.failed` 每个导出任务只推送一次。
- **不推送的情况：** 应用启动时把中断的 `RENDERING` 工程修正为 `RENDER_FAILED` 发生在界面窗口创建之前，不推送事件；导出前置校验失败时工程状态退回原状态，也不推送（受理前未推送过 `RENDERING`）；编辑操作把 `EXPORTED` 改回 `DRAFT` 由调用方页面自行更新，不推送；`project.rename` 不改变工程状态、`project.copy` 产出的副本从 `DRAFT` 开始，成功后都不推送，调用方用 invoke 返回的工程更新列表。

## 共享类型

```typescript
type ProjectStatus = 'DRAFT' | 'RENDERING' | 'EXPORTED' | 'RENDER_FAILED'
type Resolution = '1280x720' | '1920x1080' | '3840x2160'

type Project = {
  id: string
  name: string
  status: ProjectStatus
  createdAt: number        // Unix 毫秒
  updatedAt: number        // Unix 毫秒
}

type ProjectSummary = Project & {
  slotDurationsMs: number[] // 按卡槽 order 升序，每项为该卡槽片段时长之和；没有卡槽时为空数组
}

type Slot = {
  id: string
  projectId: string
  order: number            // 从 0 连续编号
  name: string
}

type Clip = {
  id: string
  slotId: string
  order: number            // 卡槽内从 0 连续编号
  filePath: string
  fileName: string
  durationMs: number       // 始终大于 0
  isValid: boolean         // 运行时字段：文件可访问为 true
}
```

字段取值与约束见 [data-model.md](data-model.md)。

## 接口总览

| 编号 | 接口 | 类型 | 用途 | 访问控制 | 调用方 |
|------|------|------|------|----------|--------|
| API-001 | `project.list` | Query | 获取全部工程（按 `updatedAt` 倒序，含卡槽时长） | preload 暴露：是 | `mixer-view-project-list` |
| API-002 | `project.create` | Command | 新建工程 | preload 暴露：是 | `mixer-view-project-list` |
| API-003 | `project.rename` | Command | 重命名工程 | preload 暴露：是 | `mixer-view-project-list` |
| API-004 | `project.copy` | Command | 复制工程（含全部卡槽与片段的路径引用） | preload 暴露：是 | `mixer-view-project-list` |
| API-005 | `project.delete` | Command | 删除工程（级联删除卡槽、片段） | preload 暴露：是 | `mixer-view-project-list` |
| API-006 | `project.open` | Query | 打开工程并检测片段文件可访问性 | preload 暴露：是 | `mixer-view-editor` |
| API-007 | `project.addSlot` | Command | 添加卡槽（可指定名称与位置，供撤销删除使用） | preload 暴露：是 | `mixer-view-editor` |
| API-008 | `project.deleteSlot` | Command | 删除卡槽及其片段 | preload 暴露：是 | `mixer-view-editor` |
| API-009 | `project.moveSlot` | Command | 把卡槽移到目标位置 | preload 暴露：是 | `mixer-view-editor` |
| API-010 | `project.addClips` | Command | 向卡槽添加片段（可指定位置，供撤销移除使用） | preload 暴露：是 | `mixer-view-editor` |
| API-011 | `project.removeClip` | Command | 移除片段 | preload 暴露：是 | `mixer-view-editor` |
| API-012 | `project.moveClip` | Command | 把片段移到卡槽内目标位置 | preload 暴露：是 | `mixer-view-editor` |
| API-013 | `project.relocateClip` | Command | 重新定位失效片段 | preload 暴露：是 | `mixer-view-editor` |
| API-014 | `project.statusChanged` | Event | 推送工程状态变化 | preload 暴露：是 | `mixer-view-project-list`、`mixer-view-editor` |
| API-015 | `export.start` | Command | 受理导出（含前置校验，渲染异步执行） | preload 暴露：是 | `mixer-view-editor` |
| API-016 | `export.progress` | Event | 推送渲染进度 | preload 暴露：是 | `mixer-view-editor` |
| API-017 | `export.done` | Event | 导出成功通知 | preload 暴露：是 | `mixer-view-editor` |
| API-018 | `export.failed` | Event | 导出失败通知 | preload 暴露：是 | `mixer-view-editor` |
| API-019 | `dialog.openFiles` | Command | 打开系统文件选择对话框（视频文件） | preload 暴露：是 | `mixer-view-editor` |
| API-020 | `dialog.openDirectory` | Command | 打开系统文件夹选择对话框（导出位置） | preload 暴露：是 | `mixer-view-editor` |
| API-021 | `config.getExportDefaults` | Query | 读取导出默认分辨率与默认保存目录 | preload 暴露：是 | `mixer-view-editor` |

## 接口详细定义

### project

> 工程管理与卡槽、片段编辑能力域，负责工程、卡槽与素材片段的增删改查、排序、状态同步与文件有效性检测。

#### API-001 `project.list`

- **类型：** Query
- **调用语义：** 工程列表页每次进入页面或点击「重试」时调用；只读数据库，不检测文件可访问性（`mixer-service-project` SVC-001「获取工程列表」）
- **幂等性：** 幂等
- **业务规则：** FEAT-1/BR-08
- **preload 暴露：** `window.projectApi.list()`

**输入：** 无

**输出（`data: ProjectSummary[]`）：** 固定按 `updatedAt` 倒序（`FEAT-1/BR-08`）

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_DB_WRITE` | 数据库查询失败（可重试） |

---

#### API-002 `project.create`

- **类型：** Command
- **调用语义：** 工程列表页命名块提交时调用（`mixer-service-project` SVC-001「新建工程」）；成功后界面跳转到 `/editor/{id}`
- **幂等性：** 非幂等
- **业务规则：** FEAT-1/BR-02
- **preload 暴露：** `window.projectApi.create(name)`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
|------|------|:----:|----------|------|
| `name` | string | 是 | 主进程去除首尾空白后不可为空；与已有工程名称不可完全相同 | 工程名称 |

**输出（`data: Project`）：** 新建的工程，`status = DRAFT`

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_NAME_EMPTY` | 去除首尾空白后为空 |
| `ERR_NAME_DUPLICATE` | 与已有工程重名，不自动重命名（`FEAT-1/BR-02`） |
| `ERR_INVALID_PARAMS` | `name` 不是字符串 |
| `ERR_DB_WRITE` | 写入失败（可重试） |

---

#### API-003 `project.rename`

- **类型：** Command
- **调用语义：** 工程列表页重命名弹窗点击「重命名」或在输入框按回车时调用（`mixer-service-project` SVC-008，页面事件 E-RPM-03）；界面在名称去除首尾空白后为空时不调用。名称有变化时更新 `name` 与 `updatedAt`，`status`、卡槽、片段与已导出的成品文件保持不变（project-rename-copy:FEAT-1/BR-05、project-rename-copy:FEAT-1/BR-06、project-rename-copy:FEAT-1/BR-07）；新名称与当前名称完全相同时直接返回当前工程，不写入、不更新 `updatedAt`（project-rename-copy:FEAT-1/BR-03）
- **幂等性：** 幂等（重复提交同一名称，结果相同）
- **业务规则：** project-rename-copy:FEAT-1/BR-01、project-rename-copy:FEAT-1/BR-02、project-rename-copy:FEAT-1/BR-03、project-rename-copy:FEAT-1/BR-04、project-rename-copy:FEAT-1/BR-05、project-rename-copy:FEAT-1/BR-06、project-rename-copy:FEAT-1/BR-07
- **preload 暴露：** `window.projectApi.rename(projectId, name)`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
|------|------|:----:|----------|------|
| `projectId` | string | 是 | 格式为 UUID | 目标工程 ID |
| `name` | string | 是 | 主进程去除首尾空白后不可为空；不与其他工程完全相同（区分大小写） | 新工程名称 |

**输出（`data: Project`）：** 更新后的工程；名称未变化时 `updatedAt` 为原值，界面据此判断名称是否有变化

**错误：**

同时满足多个条件时，按下表自上而下返回第一个命中的错误码。

| code | 触发条件 |
|------|----------|
| `ERR_INVALID_PARAMS` | `projectId` 或 `name` 不是字符串 |
| `ERR_NAME_EMPTY` | `name` 去除首尾空白后为空（project-rename-copy:FEAT-1/BR-01） |
| `ERR_NOT_FOUND` | 工程不存在 |
| `ERR_PROJECT_LOCKED` | 工程 `status = RENDERING`（project-rename-copy:FEAT-1/BR-04） |
| `ERR_NAME_DUPLICATE` | 与其他工程完全相同（区分大小写），不自动改名（project-rename-copy:FEAT-1/BR-02）；与该工程自己的当前名称相同时不触发 |
| `ERR_DB_WRITE` | 写入失败，事务已回滚，名称保持不变（可重试） |

---

#### API-004 `project.copy`

- **类型：** Command
- **调用语义：** 工程列表页点击工程块的复制按钮时调用（`mixer-service-project` SVC-009，页面事件 E-CARD-04）。新增一个 `DRAFT` 状态的副本工程，卡槽与片段由源工程复制而来，只复制素材路径引用，不复制素材文件（project-rename-copy:FEAT-2/BR-01、project-rename-copy:FEAT-2/BR-02）；源工程的任何字段都不变（project-rename-copy:FEAT-2/BR-05）；源工程任何 `status`（含 `RENDERING`）都可复制（project-rename-copy:FEAT-2/BR-06）。副本名称由主进程生成，界面不传入
- **幂等性：** 非幂等（每次调用都生成一个新的副本）
- **业务规则：** project-rename-copy:FEAT-2/BR-01、project-rename-copy:FEAT-2/BR-02、project-rename-copy:FEAT-2/BR-03、project-rename-copy:FEAT-2/BR-04、project-rename-copy:FEAT-2/BR-05、project-rename-copy:FEAT-2/BR-06、project-rename-copy:FEAT-2/BR-07、project-rename-copy:FEAT-2/BR-08、project-rename-copy:FEAT-2/BR-09
- **preload 暴露：** `window.projectApi.copy(projectId)`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
|------|------|:----:|----------|------|
| `projectId` | string | 是 | 格式为 UUID | 源工程 ID |

**输出（`data: ProjectSummary`）：** 副本工程。`name` 为「{源工程名称} 副本」，已被占用时依次取「{源工程名称} 副本 2」「{源工程名称} 副本 3」……第一个未被占用的名称（project-rename-copy:FEAT-2/BR-03）；`status` 固定为 `DRAFT`（project-rename-copy:FEAT-2/BR-04）；`createdAt`、`updatedAt` 为复制完成时间（project-rename-copy:FEAT-2/BR-08）；`slotDurationsMs` 按副本卡槽 `order` 升序，不检测文件可访问性

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_INVALID_PARAMS` | `projectId` 不是字符串 |
| `ERR_NOT_FOUND` | 源工程不存在 |
| `ERR_DB_WRITE` | 读取源工程、写入副本任一步失败，或提交失败；事务整体回滚，不保留任何副本数据，源工程保持不变（可重试，project-rename-copy:FEAT-2/BR-07） |

副本名称由主进程保证不与任何已有工程重名，因此不返回 `ERR_NAME_DUPLICATE`；对 `RENDERING` 工程同样执行，因此不返回 `ERR_PROJECT_LOCKED`。

---

#### API-005 `project.delete`

- **类型：** Command
- **调用语义：** 删除工程确认弹窗点击确认时调用（`mixer-service-project` SVC-001「删除工程」）；只删除数据库记录，不删除素材文件与已导出视频（`FEAT-1/BR-04`）
- **幂等性：** 非幂等（工程不存在时返回 `ERR_NOT_FOUND`）
- **业务规则：** FEAT-1/BR-03、FEAT-1/BR-04、FEAT-1/BR-09
- **preload 暴露：** `window.projectApi.delete(projectId)`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
|------|------|:----:|----------|------|
| `projectId` | string | 是 | 格式为 UUID | 目标工程 ID |

**输出（`data: null`）：** 无

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_NOT_FOUND` | 工程不存在 |
| `ERR_PROJECT_LOCKED` | 工程 `status = RENDERING`（`FEAT-1/BR-03`） |
| `ERR_INVALID_PARAMS` | 参数校验失败 |
| `ERR_DB_WRITE` | 删除事务失败（可重试） |

---

#### API-006 `project.open`

- **类型：** Query
- **调用语义：** 编辑页进入页面或「重新读取工程」时调用（`mixer-service-project` SVC-002）；并发检测每个片段文件是否可访问，存在失效片段时不阻止打开
- **幂等性：** 幂等（只读数据库与文件系统检测）
- **业务规则：** —
- **preload 暴露：** `window.projectApi.open(projectId)`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
|------|------|:----:|----------|------|
| `projectId` | string | 是 | 格式为 UUID | 目标工程 ID |

**输出（`data: OpenProjectResult`）：**

```typescript
type OpenProjectResult = {
  project: Project
  slots: Slot[]                        // 按 order 升序
  clipsBySlot: Record<string, Clip[]>  // 以 Slot.id 为键，按 order 升序；没有片段的卡槽为空数组
  invalidCount: number                 // isValid = false 的片段总数
}
```

`clipsBySlot` 使用普通对象，保证跨 contextBridge 序列化正常。卡槽状态（`EMPTY` / `FILLED` / `PARTIAL_INVALID` / `ALL_INVALID`）由界面按 `isValid` 推导。

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_NOT_FOUND` | 工程不存在 |
| `ERR_INVALID_PARAMS` | 参数校验失败 |
| `ERR_DB_WRITE` | 数据库查询失败（可重试） |

---

#### API-007 `project.addSlot`

- **类型：** Command
- **调用语义：** 编辑页点击「添加卡槽」时调用（只传 `projectId`，追加到末尾）；撤销删除空卡槽时带上原 `name` 与 `index` 调用（`mixer-service-project` SVC-003「添加卡槽」，`FEAT-1/BR-09`）
- **幂等性：** 非幂等
- **业务规则：** FEAT-1/BR-03、FEAT-1/BR-09
- **preload 暴露：** `window.projectApi.addSlot({ projectId, name?, index? })`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
|------|------|:----:|----------|------|
| `projectId` | string | 是 | 格式为 UUID | 目标工程 ID |
| `name` | string | 否 | 未给时默认「卡槽 N」，N 为添加后的卡槽总数；允许重名 | 卡槽名称 |
| `index` | number | 否 | 整数，合法范围 `0 ～ 当前卡槽数`；未给时追加到末尾 | 插入位置 |

**输出（`data: Slot`）：** 新建的卡槽（新的 `id`）。工程原状态为 `EXPORTED` 时改为 `DRAFT`，界面自行同步

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_NOT_FOUND` | 工程不存在 |
| `ERR_PROJECT_LOCKED` | 工程 `status = RENDERING`（`FEAT-1/BR-03`） |
| `ERR_BOUNDARY` | `index` 越界 |
| `ERR_INVALID_PARAMS` | 参数校验失败 |
| `ERR_DB_WRITE` | 写入失败（可重试） |

---

#### API-008 `project.deleteSlot`

- **类型：** Command
- **调用语义：** 删除空卡槽，或在删除卡槽确认弹窗确认后删除含片段的卡槽（`mixer-service-project` SVC-003「删除卡槽」）；剩余卡槽 `order` 从 0 连续编号，不删除素材文件
- **幂等性：** 非幂等
- **业务规则：** FEAT-1/BR-09
- **preload 暴露：** `window.projectApi.deleteSlot(slotId)`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
|------|------|:----:|----------|------|
| `slotId` | string | 是 | 格式为 UUID | 目标卡槽 ID |

**输出（`data: null`）：** 无

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_NOT_FOUND` | 卡槽不存在 |
| `ERR_PROJECT_LOCKED` | 所属工程 `status = RENDERING` |
| `ERR_INVALID_PARAMS` | 参数校验失败 |
| `ERR_DB_WRITE` | 删除事务失败（可重试） |

---

#### API-009 `project.moveSlot`

- **类型：** Command
- **调用语义：** 上移、下移一位与拖动到任意位置共用（`mixer-service-project` SVC-003「移动卡槽」）；`toIndex` 等于当前位置时界面不调用
- **幂等性：** 非幂等
- **业务规则：** —
- **preload 暴露：** `window.projectApi.moveSlot(slotId, toIndex)`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
|------|------|:----:|----------|------|
| `slotId` | string | 是 | 格式为 UUID | 目标卡槽 ID |
| `toIndex` | number | 是 | 整数，合法范围 `0 ～ 卡槽数 - 1` | 目标位置 |

**输出（`data: Slot[]`）：** 该工程全部卡槽，按 `order` 升序

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_NOT_FOUND` | 卡槽不存在 |
| `ERR_PROJECT_LOCKED` | 所属工程 `status = RENDERING` |
| `ERR_BOUNDARY` | `toIndex` 越界 |
| `ERR_INVALID_PARAMS` | 参数校验失败 |
| `ERR_DB_WRITE` | 更新事务失败（可重试） |

---

#### API-010 `project.addClips`

- **类型：** Command
- **调用语义：** 编辑页通过 `dialog.openFiles` 选定文件后调用；撤销移除片段时带上原 `filePath` 与 `index` 调用（`mixer-service-project` SVC-004「添加片段」）。主进程并发解析时长（同时最多 4 个，单个超时 10 秒），只记录路径引用，不复制文件
- **幂等性：** 非幂等（每次都创建新记录，同一文件可多次添加）
- **业务规则：** FEAT-1/BR-05、FEAT-1/BR-06、FEAT-1/BR-09
- **preload 暴露：** `window.projectApi.addClips({ slotId, filePaths, index? })`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
|------|------|:----:|----------|------|
| `slotId` | string | 是 | 格式为 UUID | 目标卡槽 ID |
| `filePaths` | string[] | 是 | 长度 ≥ 1；每个路径满足「安全与校验要求」中的路径来源约束，任一不满足时整批拒绝 | 待添加素材文件绝对路径列表 |
| `index` | number | 否 | 整数，合法范围 `0 ～ 当前片段数`；未给时追加到末尾 | 插入位置 |

**输出（`data: AddClipsResult`）：**

```typescript
type AddClipsResult = {
  clips: Clip[]          // 本次新建的片段，按 order 升序，isValid = true
  unsupported: string[]  // 无法读取为视频、未添加的文件路径
}
```

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_NOT_FOUND` | 卡槽不存在 |
| `ERR_PROJECT_LOCKED` | 所属工程 `status = RENDERING` |
| `ERR_PATH_NOT_ALLOWED` | 任一路径不满足路径来源约束 |
| `ERR_UNSUPPORTED_MEDIA` | 全部文件都无法读取为视频，不写入；`details: { unsupported: string[] }` |
| `ERR_BOUNDARY` | `index` 越界 |
| `ERR_INVALID_PARAMS` | `filePaths` 为空或参数校验失败 |
| `ERR_DB_WRITE` | 写入失败（可重试） |

---

#### API-011 `project.removeClip`

- **类型：** Command
- **调用语义：** 编辑页移除片段时调用（`mixer-service-project` SVC-004「移除片段」）；剩余片段 `order` 从 0 连续编号；不删除素材文件；被移除片段的路径记入路径来源约束，供撤销时放回
- **幂等性：** 非幂等
- **业务规则：** FEAT-1/BR-04、FEAT-1/BR-09
- **preload 暴露：** `window.projectApi.removeClip(clipId)`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
|------|------|:----:|----------|------|
| `clipId` | string | 是 | 格式为 UUID | 目标片段 ID |

**输出（`data: null`）：** 无

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_NOT_FOUND` | 片段不存在 |
| `ERR_PROJECT_LOCKED` | 所属工程 `status = RENDERING` |
| `ERR_INVALID_PARAMS` | 参数校验失败 |
| `ERR_DB_WRITE` | 删除事务失败（可重试） |

---

#### API-012 `project.moveClip`

- **类型：** Command
- **调用语义：** 片段上移、下移一位与拖动共用（`mixer-service-project` SVC-004「移动片段」）
- **幂等性：** 非幂等
- **业务规则：** FEAT-1/BR-05
- **preload 暴露：** `window.projectApi.moveClip(clipId, toIndex)`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
|------|------|:----:|----------|------|
| `clipId` | string | 是 | 格式为 UUID | 目标片段 ID |
| `toIndex` | number | 是 | 整数，合法范围 `0 ～ 片段数 - 1` | 目标位置 |

**输出（`data: Clip[]`）：** 该卡槽全部片段，按 `order` 升序；`isValid` 沿用本次运行最近一次检测结果，未检测过的为 `true`

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_NOT_FOUND` | 片段不存在 |
| `ERR_PROJECT_LOCKED` | 所属工程 `status = RENDERING` |
| `ERR_BOUNDARY` | `toIndex` 越界 |
| `ERR_INVALID_PARAMS` | 参数校验失败 |
| `ERR_DB_WRITE` | 更新事务失败（可重试） |

---

#### API-013 `project.relocateClip`

- **类型：** Command
- **调用语义：** 编辑页通过 `dialog.openFiles`（单选）为失效片段选定新文件后调用（`mixer-service-project` SVC-004「重新定位片段」）；覆盖 `filePath`、`fileName`、`durationMs`，`order` 不变
- **幂等性：** 幂等（同一路径重复调用结果相同）
- **业务规则：** —
- **preload 暴露：** `window.projectApi.relocateClip(clipId, filePath)`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
|------|------|:----:|----------|------|
| `clipId` | string | 是 | 格式为 UUID | 目标片段 ID |
| `filePath` | string | 是 | 满足「安全与校验要求」中的路径来源约束 | 新素材文件本地绝对路径 |

**输出（`data: Clip`）：** 更新后的片段，`isValid = true`

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_NOT_FOUND` | 片段不存在 |
| `ERR_PROJECT_LOCKED` | 所属工程 `status = RENDERING` |
| `ERR_PATH_NOT_ALLOWED` | 路径不满足路径来源约束 |
| `ERR_FILE_NOT_ACCESSIBLE` | 所选文件不可访问 |
| `ERR_UNSUPPORTED_MEDIA` | 时长解析失败、超时或 ≤ 0 |
| `ERR_INVALID_PARAMS` | 参数校验失败 |
| `ERR_DB_WRITE` | 更新失败（可重试） |

以上失败时片段原记录不变。

---

#### API-014 `project.statusChanged`

- **类型：** Event（main → renderer）
- **触发条件：** 导出流程改变工程状态时推送：受理导出（`RENDERING`）、目标目录不可写（`RENDER_FAILED`）、渲染结束（`EXPORTED` 或 `RENDER_FAILED`）、应用退出中断导出（`RENDER_FAILED`）
- **preload 订阅：** `window.projectApi.onStatusChanged(handler)` / `window.projectApi.offStatusChanged(handler)`
- **订阅方：** `mixer-view-project-list`、`mixer-view-editor`（进入页面时订阅，离开时取消）

**payload（`ProjectStatusChangedEvent`）：**

| 字段 | 类型 | 说明 |
|------|------|------|
| `projectId` | string | 工程 ID |
| `status` | ProjectStatus | 变化后的状态 |

---

### export

> 导出能力域，负责导出前置校验、FFmpeg 渲染子进程管理以及渲染进度与结果推送。

#### API-015 `export.start`

- **类型：** Command
- **调用语义：** 编辑页点击「导出」时调用（`mixer-service-export` SVC-005）；主进程占用导出锁、把工程改为 `RENDERING` 并完成前置校验，通过后推送 `project.statusChanged`（`RENDERING`）并立即返回，渲染在后台执行（SVC-006），结果通过事件送达。码率由主进程按分辨率确定，格式固定为 MP4（`FEAT-2/BR-07`）
- **幂等性：** 非幂等；导出锁保证同一时刻只有一个任务；目标文件已存在时拒绝，不覆盖历史导出（`FEAT-2/BR-05`）
- **业务规则：** FEAT-1/BR-01、FEAT-2/BR-01、FEAT-2/BR-02、FEAT-2/BR-03、FEAT-2/BR-05、FEAT-2/BR-06、FEAT-2/BR-07
- **preload 暴露：** `window.exportApi.start({ projectId, resolution, outputPath })`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
|------|------|:----:|----------|------|
| `projectId` | string | 是 | 格式为 UUID | 目标工程 ID |
| `resolution` | Resolution | 是 | 取值 `1280x720`、`1920x1080`、`3840x2160` | 导出目标分辨率 |
| `outputPath` | string | 是 | 完整输出文件路径，扩展名为 `.mp4`；所在目录满足路径来源约束；文件名默认值由界面按「工程名称 + 时间戳」生成（`FEAT-2/BR-06`） | 导出目标绝对路径 |

**输出（`data: null`）：** `ok: true` 表示已受理

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_EXPORT_LOCKED` | 已有导出任务进行中 |
| `ERR_NOT_FOUND` | 工程不存在 |
| `ERR_PROJECT_LOCKED` | 工程 `status = RENDERING` |
| `ERR_NO_SLOT` | 工程没有卡槽（FEAT-1/BR-01） |
| `ERR_EMPTY_SLOT` | 存在没有片段的卡槽；`details: { slotIds: string[] }`（FEAT-2/BR-01） |
| `ERR_INVALID_CLIPS` | 存在不可访问的片段；`details: { clips: { clipId: string, slotId: string }[] }`（FEAT-2/BR-02） |
| `ERR_INVALID_DURATION` | 工程总时长 ≤ 0 |
| `ERR_INVALID_PARAMS` | `resolution` 不在取值内，或 `outputPath` 扩展名不是 `.mp4` |
| `ERR_PATH_NOT_ALLOWED` | `outputPath` 所在目录不满足路径来源约束 |
| `ERR_OUTPUT_EXISTS` | 目标文件已存在（FEAT-2/BR-05） |
| `ERR_OUTPUT_PATH_NOT_WRITABLE` | 目标目录不存在或不可写；返回前工程已改为 `RENDER_FAILED`，并已推送 `project.statusChanged` 与 `export.failed` |
| `ERR_DB_WRITE` | 改写工程状态失败（可重试） |

除 `ERR_OUTPUT_PATH_NOT_WRITABLE` 外，以上失败时工程状态已退回受理前的状态，导出锁已释放。

---

#### API-016 `export.progress`

- **类型：** Event（main → renderer）
- **触发条件：** 渲染进行中，每 500ms 最多推送一次；成功结束时推送一次 `percent = 100`
- **preload 订阅：** `window.exportApi.onProgress(handler)` / `window.exportApi.offProgress(handler)`
- **订阅方：** `mixer-view-editor`（`editorStore` 应用启动时订阅，运行期间不取消）

**payload（`ExportProgressEvent`）：**

| 字段 | 类型 | 说明 |
|------|------|------|
| `projectId` | string | 工程 ID |
| `percent` | number | 整数；渲染中为 `min(已处理时长 / 总时长 × 100, 99)`，100 只在成功时出现 |

---

#### API-017 `export.done`

- **类型：** Event（main → renderer）
- **触发条件：** FFmpeg 进程退出码为 0，工程已改为 `EXPORTED`（`FEAT-2/BR-04`）；每个任务只推送一次
- **preload 订阅：** `window.exportApi.onDone(handler)` / `window.exportApi.offDone(handler)`
- **订阅方：** `mixer-view-editor`（`editorStore`）

**payload（`ExportDoneEvent`）：**

| 字段 | 类型 | 说明 |
|------|------|------|
| `projectId` | string | 工程 ID |
| `outputPath` | string | 成品文件路径 |

---

#### API-018 `export.failed`

- **类型：** Event（main → renderer）
- **触发条件：** 目标目录不可写、临时文件写入失败、FFmpeg 启动失败、FFmpeg 退出码不为 0、应用退出中断导出；工程已改为 `RENDER_FAILED`，部分输出文件已删除；每个任务只推送一次
- **preload 订阅：** `window.exportApi.onFailed(handler)` / `window.exportApi.offFailed(handler)`
- **订阅方：** `mixer-view-editor`（`editorStore`）

**payload（`ExportFailedEvent`）：**

| 字段 | 类型 | 说明 |
|------|------|------|
| `projectId` | string | 工程 ID |
| `errorMessage` | string | 失败原因：素材在渲染中被移动或删除时列出这些素材的路径；否则为 FFmpeg 错误输出最后 20 行，或「FFmpeg 不可用，请重新安装应用」「无法写入临时文件」「应用退出，导出已中断」、目标目录不可写的目录与原因 |

---

### dialog

> 系统原生对话框能力域，负责向渲染进程提供受限的文件与目录选择交互。

#### API-019 `dialog.openFiles`

- **类型：** Command
- **调用语义：** 编辑页添加片段（多选）、重新定位失效片段（单选）时调用；主进程打开系统文件选择对话框，扩展名筛选固定为 `mp4`、`mov`、`m4v`、`mkv`、`avi`、`webm`，并记下返回的全部路径作为路径来源
- **幂等性：** 非幂等（每次弹出新的对话框）
- **业务规则：** —
- **preload 暴露：** `window.dialogApi.openFiles({ multiple })`

**输入：**

| 字段 | 类型 | 必填 | 校验规则 | 说明 |
|------|------|:----:|----------|------|
| `multiple` | boolean | 是 | `true` 可多选，`false` 单选 | 是否允许多选 |

**输出（`data: string[]`）：** 所选文件的绝对路径；用户关闭对话框未选文件时为空数组，不返回错误

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_INVALID_PARAMS` | `multiple` 不是布尔值 |

---

#### API-020 `dialog.openDirectory`

- **类型：** Command
- **调用语义：** 编辑页导出面板点击「选择…」时调用；主进程打开系统文件夹选择对话框，并记下返回的目录作为导出目录来源
- **幂等性：** 非幂等
- **业务规则：** —
- **preload 暴露：** `window.dialogApi.openDirectory()`

**输入：** 无

**输出（`data: string | null`）：** 所选目录的绝对路径；用户关闭对话框未选择时为 `null`，不返回错误

**错误：** 无业务错误

---

### config

> 应用配置能力域，负责读取本地持久化的导出配置默认值。

#### API-021 `config.getExportDefaults`

- **类型：** Query
- **调用语义：** 编辑页进入页面时、打开工程前调用；读取 `electron-store` 中的 `export.defaultResolution`、`export.defaultOutputDir`
- **幂等性：** 幂等
- **业务规则：** —
- **preload 暴露：** `window.configApi.getExportDefaults()`

**输入：** 无

**输出（`data: ExportDefaults`）：**

```typescript
type ExportDefaults = {
  defaultResolution: string  // 配置原值；不在 Resolution 取值内时由界面改用 '1920x1080'
  defaultOutputDir: string   // 未配置时为用户桌面路径
}
```

**错误：**

| code | 触发条件 |
|------|----------|
| `ERR_CONFIG_READ` | 配置文件无法读取或内容损坏 |

读取失败时界面分辨率取 `1920x1080`，保存目录为空，由用户通过 `dialog.openDirectory` 选择。

---

## preload 暴露策略

所有能力通过 `contextBridge.exposeInMainWorld` 暴露，界面进程不持有原始 `ipcRenderer`。

| preload API | 对应 channel | 暴露原因 | 安全限制 |
|-------------|--------------|----------|----------|
| `window.projectApi.list()` | `project.list` | 工程列表读取 | — |
| `window.projectApi.create(name)` | `project.create` | 新建工程 | `name` 为字符串 |
| `window.projectApi.rename(projectId, name)` | `project.rename` | 工程列表页重命名工程 | `projectId`、`name` 为字符串；只转发这两个字段 |
| `window.projectApi.copy(projectId)` | `project.copy` | 工程列表页复制工程 | `projectId` 为字符串；不接受界面传入副本名称或路径 |
| `window.projectApi.delete(projectId)` | `project.delete` | 删除工程 | `projectId` 为字符串 |
| `window.projectApi.open(projectId)` | `project.open` | 编辑页打开工程 | `projectId` 为字符串 |
| `window.projectApi.addSlot(input)` | `project.addSlot` | 添加卡槽、撤销删除空卡槽 | 只转发 `projectId`、`name`、`index` 三个字段 |
| `window.projectApi.deleteSlot(slotId)` | `project.deleteSlot` | 删除卡槽 | `slotId` 为字符串 |
| `window.projectApi.moveSlot(slotId, toIndex)` | `project.moveSlot` | 移动卡槽 | `toIndex` 为整数 |
| `window.projectApi.addClips(input)` | `project.addClips` | 添加片段、撤销移除片段 | 只转发 `slotId`、`filePaths`、`index`；路径来源校验在主进程 |
| `window.projectApi.removeClip(clipId)` | `project.removeClip` | 移除片段 | `clipId` 为字符串 |
| `window.projectApi.moveClip(clipId, toIndex)` | `project.moveClip` | 移动片段 | `toIndex` 为整数 |
| `window.projectApi.relocateClip(clipId, filePath)` | `project.relocateClip` | 修复失效片段 | 路径来源校验在主进程 |
| `window.projectApi.onStatusChanged(fn)` / `offStatusChanged(fn)` | `project.statusChanged` | 同步工程状态 | `fn` 为函数；只向回调传 payload，不传事件对象 |
| `window.exportApi.start(input)` | `export.start` | 触发导出 | 只转发 `projectId`、`resolution`、`outputPath` |
| `window.exportApi.onProgress(fn)` / `offProgress(fn)` | `export.progress` | 显示渲染进度 | 同上 |
| `window.exportApi.onDone(fn)` / `offDone(fn)` | `export.done` | 显示导出结果 | 同上 |
| `window.exportApi.onFailed(fn)` / `offFailed(fn)` | `export.failed` | 显示失败原因 | 同上 |
| `window.dialogApi.openFiles({ multiple })` | `dialog.openFiles` | 选择素材 | 扩展名筛选由主进程固定，界面不可传入 |
| `window.dialogApi.openDirectory()` | `dialog.openDirectory` | 选择导出位置 | — |
| `window.configApi.getExportDefaults()` | `config.getExportDefaults` | 读取导出默认值 | 只读，不暴露写配置能力 |

## 安全与校验要求

### 路径来源约束

界面进程不能传入任意路径字符串。主进程在本次运行内存中维护允许的路径来源，不满足时返回 `ERR_PATH_NOT_ALLOWED`，不进行任何文件操作：

| 接口 | 允许的来源 |
|------|------------|
| `project.addClips` 的 `filePaths`、`project.relocateClip` 的 `filePath` | ① 本次运行中 `dialog.openFiles` 返回过的路径；② 本次运行中曾记录在本工程片段里、随后被 `project.removeClip` 移除的路径（供撤销时放回） |
| `export.start` 的 `outputPath` 所在目录 | ① 配置项 `export.defaultOutputDir`；② 本次运行中 `dialog.openDirectory` 返回过的目录。比较前两边都规范化：统一为运行平台的路径分隔符、去掉末尾分隔符、解析 `.` 与 `..` |

### 全局安全规则

- 界面进程禁用 `nodeIntegration`，不能直接访问 Node.js、数据库、FFmpeg
- preload 不向界面进程暴露原始 `ipcRenderer`，只转发白名单字段
- 界面进程不传入命令行片段、SQL 片段；FFmpeg 参数由主进程按 `resolution` 生成
- 主进程每个 IPC Handler 入口都校验参数类型、必填项与枚举范围，失败返回 `ERR_INVALID_PARAMS`

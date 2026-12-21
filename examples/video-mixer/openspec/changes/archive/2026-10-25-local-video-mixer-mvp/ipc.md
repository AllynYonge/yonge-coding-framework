# 本地混剪客户端 IPC 接口规约

## 1. 设计目标与范围

- **目标能力：** 覆盖工程管理（工程、卡槽、片段）、视频导出（启动、进度、结果）、系统对话框、应用配置读取四个能力域的界面进程与主进程通信契约
- **适用进程边界：** renderer（React 界面）/ preload（contextBridge 白名单）/ main（Node.js IPC Handler）
- **不在本规约范围内：**
  - 主进程内部服务逻辑（数据库读写、FFmpeg 调用、导出锁）→ 见 `specs/mixer-service-project/spec.md`、`specs/mixer-service-export/spec.md`
  - 页面组件内部状态与全局状态（store）→ 见 `specs/mixer-view-project-list/spec.md`、`specs/mixer-view-editor/spec.md`
  - 数据库表结构 → 见 `data-model.md`
  - 取消正在进行的导出（`proposal.md` 1.3 不纳入）

---

## 2. 通用约定

### 2.1 命名约定

| 层级 | 格式 | 示例 |
| :--- | :--- | :--- |
| capability | 单数领域词（camelCase） | `project`、`export`、`dialog`、`config` |
| channel | `capability.action` | `project.list`、`export.start` |
| 事件 channel | `capability.eventName` | `project.statusChanged`、`export.progress` |
| preload API | `window.<capability>Api.<method>()` | `window.projectApi.list()` |
| payload 字段 | camelCase，与单元规范的业务字段一致；对应 `data-model.md` 的 snake_case 列名 | `projectId` ↔ `project_id`、`durationMs` ↔ `duration_ms` |

### 2.2 结果包装

所有 `ipcRenderer.invoke` 调用均返回 `IpcResult<T>`，不跨进程抛出异常：

```ts
type IpcSuccess<T> = {
  ok: true
  data: T
}

type IpcFailure = {
  ok: false
  error: IpcError
}

type IpcResult<T> = IpcSuccess<T> | IpcFailure
```

主进程 IPC Handler 的所有错误路径都以 `{ ok: false, error }` 返回，不向界面进程抛出异常。

### 2.3 错误对象约定

```ts
type IpcError = {
  code: string        // 业务错误码，见 2.4
  message: string     // 给开发者的错误说明，界面不直接展示
  details?: unknown   // 补充上下文，结构见各 channel 错误定义
  retryable: boolean  // 是否建议界面提供重试入口
}
```

### 2.4 错误码总览

| 错误码 | 所属 capability | 触发条件 | retryable |
| :--- | :--- | :--- | :---: |
| `ERR_INVALID_PARAMS` | 全部 | 参数类型、必填项、枚举范围校验失败 | false |
| `ERR_NAME_EMPTY` | project | 工程名称去除首尾空白后为空 | false |
| `ERR_NAME_DUPLICATE` | project | 工程名称与已有工程完全相同（区分大小写） | false |
| `ERR_NOT_FOUND` | project / export | 工程、卡槽或片段不存在 | false |
| `ERR_PROJECT_LOCKED` | project / export | 工程 `status = RENDERING`，拒绝写操作或重复导出 | false |
| `ERR_BOUNDARY` | project | 插入位置或移动目标位置越界 | false |
| `ERR_PATH_NOT_ALLOWED` | project / export | 路径不是系统对话框返回的结果，也不在其他允许来源内（见 §7） | false |
| `ERR_FILE_NOT_ACCESSIBLE` | project | 重新定位时所选文件不可访问 | false |
| `ERR_UNSUPPORTED_MEDIA` | project | 素材时长解析失败、超时或时长 ≤ 0 | false |
| `ERR_DB_WRITE` | project / export | 数据库读写失败，事务已回滚 | true |
| `ERR_EXPORT_LOCKED` | export | 已有导出任务进行中 | false |
| `ERR_NO_SLOT` | export | 工程没有卡槽（`FEAT-1/BR-01`） | false |
| `ERR_EMPTY_SLOT` | export | 存在没有片段的卡槽（`FEAT-2/BR-01`） | false |
| `ERR_INVALID_CLIPS` | export | 存在不可访问的片段（`FEAT-2/BR-02`） | false |
| `ERR_INVALID_DURATION` | export | 工程总时长 ≤ 0 | false |
| `ERR_OUTPUT_EXISTS` | export | 导出目标文件已存在（`FEAT-2/BR-05`） | false |
| `ERR_OUTPUT_PATH_NOT_WRITABLE` | export | 导出目标目录不存在或不可写 | false |
| `ERR_CONFIG_READ` | config | 应用配置文件无法读取或内容损坏 | false |

FFmpeg 不可用、渲染失败、应用退出中断等渲染阶段的失败不以错误码返回，统一通过 `export.failed` 事件送达。

### 2.5 事件推送约定

- **推送机制：** 主进程 `webContents.send(channel, payload)` → preload 转发给界面进程注册的回调
- **订阅生命周期：** preload 为每个事件暴露 `on<Event>(handler)` 与 `off<Event>(handler)` 配对方法
  - `project.statusChanged`：工程列表页、编辑页在进入页面时订阅，离开页面时取消
  - `export.progress`、`export.done`、`export.failed`：`editorStore` 在应用启动时订阅一次，应用运行期间不取消，离开编辑页后仍持续更新
- **顺序保证：** 同一导出任务的事件由主进程按发生顺序发出：`project.statusChanged`（`RENDERING`）→ 若干 `export.progress` → 成功时 `export.progress`（100）、`project.statusChanged`（`EXPORTED`）、`export.done`；失败时 `project.statusChanged`（`RENDER_FAILED`）、`export.failed`
- **与 invoke 的时序：** `export.start` 受理时先推送 `project.statusChanged`（`RENDERING`）再返回；渲染进度事件可能早于 invoke 结果到达，界面进程按事件中的 `projectId` 处理，不依赖到达顺序
- **去重要求：** `export.progress` 由主进程限流为每 500ms 最多一次（`proposal.md` 附录 B），界面进程不再去重；`export.done`、`export.failed` 每个导出任务只推送一次
- **不推送的情况：** 应用启动时把中断的 `RENDERING` 工程修正为 `RENDER_FAILED` 发生在界面窗口创建之前，不推送事件；导出前置校验失败时工程状态退回原状态，也不推送（受理前未推送过 `RENDERING`）；编辑操作把 `EXPORTED` 改回 `DRAFT` 由调用方页面自行更新，不推送

---

## 3. Capability 索引

| Capability | 说明 | 关联实现规范 |
| :--- | :--- | :--- |
| `project` | 工程、卡槽、片段的增删改查与排序，工程状态变化通知 | `specs/mixer-service-project/spec.md`（SVC-001～SVC-004）；状态变化通知见 `specs/mixer-service-export/spec.md`（SVC-005、SVC-006） |
| `export` | 导出受理、渲染进度与结果通知 | `specs/mixer-service-export/spec.md`（SVC-005、SVC-006） |
| `dialog` | 系统文件、文件夹选择对话框 | 系统 API，无独立服务规范；调用方见 `specs/mixer-view-editor/spec.md` |
| `config` | 读取应用配置中的导出默认值 | `proposal.md` 附录 C；调用方见 `specs/mixer-view-editor/spec.md` |

---

## 4. Channel 总览表

| Channel | 类型 | 方向 | preload 暴露 | 用途 | 输入 | 输出 |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `project.list` | Query | renderer → main | 是 | 获取全部工程（按 `updatedAt` 倒序，含卡槽时长） | — | `ProjectSummary[]` |
| `project.create` | Command | renderer → main | 是 | 新建工程 | `{ name }` | `Project` |
| `project.delete` | Command | renderer → main | 是 | 删除工程（级联删除卡槽、片段） | `{ projectId }` | `null` |
| `project.open` | Query | renderer → main | 是 | 打开工程并检测片段文件可访问性 | `{ projectId }` | `OpenProjectResult` |
| `project.addSlot` | Command | renderer → main | 是 | 添加卡槽（可指定名称与位置，供撤销删除使用） | `{ projectId, name?, index? }` | `Slot` |
| `project.deleteSlot` | Command | renderer → main | 是 | 删除卡槽及其片段 | `{ slotId }` | `null` |
| `project.moveSlot` | Command | renderer → main | 是 | 把卡槽移到目标位置 | `{ slotId, toIndex }` | `Slot[]` |
| `project.addClips` | Command | renderer → main | 是 | 向卡槽添加片段（可指定位置，供撤销移除使用） | `{ slotId, filePaths, index? }` | `AddClipsResult` |
| `project.removeClip` | Command | renderer → main | 是 | 移除片段 | `{ clipId }` | `null` |
| `project.moveClip` | Command | renderer → main | 是 | 把片段移到卡槽内目标位置 | `{ clipId, toIndex }` | `Clip[]` |
| `project.relocateClip` | Command | renderer → main | 是 | 重新定位失效片段 | `{ clipId, filePath }` | `Clip` |
| `project.statusChanged` | Event | main → renderer | 是 | 推送工程状态变化 | — | `ProjectStatusChangedEvent` |
| `export.start` | Command | renderer → main | 是 | 受理导出（含前置校验，渲染异步执行） | `{ projectId, resolution, outputPath }` | `null` |
| `export.progress` | Event | main → renderer | 是 | 推送渲染进度 | — | `ExportProgressEvent` |
| `export.done` | Event | main → renderer | 是 | 导出成功通知 | — | `ExportDoneEvent` |
| `export.failed` | Event | main → renderer | 是 | 导出失败通知 | — | `ExportFailedEvent` |
| `dialog.openFiles` | Command | renderer → main | 是 | 打开系统文件选择对话框（视频文件） | `{ multiple }` | `string[]` |
| `dialog.openDirectory` | Command | renderer → main | 是 | 打开系统文件夹选择对话框（导出位置） | — | `string \| null` |
| `config.getExportDefaults` | Query | renderer → main | 是 | 读取导出默认分辨率与默认保存目录 | — | `ExportDefaults` |

---

## 5. Capability 详细定义

### 5.0 共享类型

```ts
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

字段取值与约束见 `data-model.md`；状态枚举见 `data-model.md` §3.1。

---

### 5.1 project

#### 5.1.1 `project.list`

- **类型：** Query
- **方向：** renderer → main
- **调用语义：** 工程列表页每次进入页面或点击「重试」时调用；只读数据库，不检测文件可访问性（SVC-001「获取工程列表」）
- **preload 暴露：** `window.projectApi.list()`
- **幂等性：** 幂等

**输入：** 无

**输出（`data: ProjectSummary[]`）：** 固定按 `updatedAt` 倒序（`FEAT-1/BR-08`）

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `ERR_DB_WRITE` | 数据库查询失败 | true |

---

#### 5.1.2 `project.create`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 工程列表页命名块提交时调用（SVC-001「新建工程」）；成功后界面跳转到 `/editor/{id}`
- **preload 暴露：** `window.projectApi.create(name)`
- **幂等性：** 非幂等

**输入：**

| 字段 | 类型 | 必填 | 校验规则 |
| :--- | :--- | :---: | :--- |
| `name` | string | 是 | 主进程去除首尾空白后不可为空；与已有工程名称不可完全相同 |

**输出（`data: Project`）：** 新建的工程，`status = DRAFT`

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `ERR_NAME_EMPTY` | 去除首尾空白后为空 | false |
| `ERR_NAME_DUPLICATE` | 与已有工程重名，不自动重命名（`FEAT-1/BR-02`） | false |
| `ERR_INVALID_PARAMS` | `name` 不是字符串 | false |
| `ERR_DB_WRITE` | 写入失败 | true |

---

#### 5.1.3 `project.delete`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 删除工程确认弹窗点击确认时调用（SVC-001「删除工程」）；只删除数据库记录，不删除素材文件与已导出视频（`FEAT-1/BR-04`）
- **preload 暴露：** `window.projectApi.delete(projectId)`
- **幂等性：** 非幂等（工程不存在时返回 `ERR_NOT_FOUND`）

**输入：**

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `projectId` | string | 是 | 目标工程 ID |

**输出：** `data: null`

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `ERR_NOT_FOUND` | 工程不存在 | false |
| `ERR_PROJECT_LOCKED` | 工程 `status = RENDERING`（`FEAT-1/BR-03`） | false |
| `ERR_INVALID_PARAMS` | 参数校验失败 | false |
| `ERR_DB_WRITE` | 删除事务失败 | true |

---

#### 5.1.4 `project.open`

- **类型：** Query
- **方向：** renderer → main
- **调用语义：** 编辑页进入页面或「重新读取工程」时调用（SVC-002）；并发检测每个片段文件是否可访问，存在失效片段时不阻止打开
- **preload 暴露：** `window.projectApi.open(projectId)`
- **幂等性：** 幂等（只读数据库与文件系统检测）

**输入：**

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `projectId` | string | 是 | 目标工程 ID |

**输出（`data: OpenProjectResult`）：**

```ts
type OpenProjectResult = {
  project: Project
  slots: Slot[]                        // 按 order 升序
  clipsBySlot: Record<string, Clip[]>  // 以 Slot.id 为键，按 order 升序；没有片段的卡槽为空数组
  invalidCount: number                 // isValid = false 的片段总数
}
```

> `clipsBySlot` 使用普通对象，保证跨 contextBridge 序列化正常。卡槽状态（`EMPTY` / `FILLED` / `PARTIAL_INVALID` / `ALL_INVALID`）由界面按 `isValid` 推导。

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `ERR_NOT_FOUND` | 工程不存在 | false |
| `ERR_INVALID_PARAMS` | 参数校验失败 | false |
| `ERR_DB_WRITE` | 数据库查询失败 | true |

---

#### 5.1.5 `project.addSlot`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 编辑页点击「添加卡槽」时调用（只传 `projectId`，追加到末尾）；撤销删除空卡槽时带上原 `name` 与 `index` 调用（SVC-003「添加卡槽」，`FEAT-1/BR-09`）
- **preload 暴露：** `window.projectApi.addSlot({ projectId, name?, index? })`
- **幂等性：** 非幂等

**输入：**

| 字段 | 类型 | 必填 | 校验规则 |
| :--- | :--- | :---: | :--- |
| `projectId` | string | 是 | 目标工程 ID |
| `name` | string | 否 | 未给时默认「卡槽 N」，N 为添加后的卡槽总数；允许重名 |
| `index` | number | 否 | 整数，合法范围 `0 ～ 当前卡槽数`；未给时追加到末尾 |

**输出（`data: Slot`）：** 新建的卡槽（新的 `id`）。工程原状态为 `EXPORTED` 时改为 `DRAFT`，界面自行同步

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `ERR_NOT_FOUND` | 工程不存在 | false |
| `ERR_PROJECT_LOCKED` | 工程 `status = RENDERING`（`FEAT-1/BR-03`） | false |
| `ERR_BOUNDARY` | `index` 越界 | false |
| `ERR_INVALID_PARAMS` | 参数校验失败 | false |
| `ERR_DB_WRITE` | 写入失败 | true |

---

#### 5.1.6 `project.deleteSlot`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 删除空卡槽，或在删除卡槽确认弹窗确认后删除含片段的卡槽（SVC-003「删除卡槽」）；剩余卡槽 `order` 从 0 连续编号，不删除素材文件
- **preload 暴露：** `window.projectApi.deleteSlot(slotId)`
- **幂等性：** 非幂等

**输入：**

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `slotId` | string | 是 | 目标卡槽 ID |

**输出：** `data: null`

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `ERR_NOT_FOUND` | 卡槽不存在 | false |
| `ERR_PROJECT_LOCKED` | 所属工程 `status = RENDERING` | false |
| `ERR_INVALID_PARAMS` | 参数校验失败 | false |
| `ERR_DB_WRITE` | 删除事务失败 | true |

---

#### 5.1.7 `project.moveSlot`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 上移、下移一位与拖动到任意位置共用（SVC-003「移动卡槽」）；`toIndex` 等于当前位置时界面不调用
- **preload 暴露：** `window.projectApi.moveSlot(slotId, toIndex)`
- **幂等性：** 非幂等

**输入：**

| 字段 | 类型 | 必填 | 校验规则 |
| :--- | :--- | :---: | :--- |
| `slotId` | string | 是 | 目标卡槽 ID |
| `toIndex` | number | 是 | 整数，合法范围 `0 ～ 卡槽数 - 1` |

**输出（`data: Slot[]`）：** 该工程全部卡槽，按 `order` 升序

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `ERR_NOT_FOUND` | 卡槽不存在 | false |
| `ERR_PROJECT_LOCKED` | 所属工程 `status = RENDERING` | false |
| `ERR_BOUNDARY` | `toIndex` 越界 | false |
| `ERR_INVALID_PARAMS` | 参数校验失败 | false |
| `ERR_DB_WRITE` | 更新事务失败 | true |

---

#### 5.1.8 `project.addClips`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 编辑页通过 `dialog.openFiles` 选定文件后调用；撤销移除片段时带上原 `filePath` 与 `index` 调用（SVC-004「添加片段」）。主进程并发解析时长（同时最多 4 个，单个超时 10 秒），只记录路径引用，不复制文件
- **preload 暴露：** `window.projectApi.addClips({ slotId, filePaths, index? })`
- **幂等性：** 非幂等（每次都创建新记录，同一文件可多次添加）

**输入：**

| 字段 | 类型 | 必填 | 校验规则 |
| :--- | :--- | :---: | :--- |
| `slotId` | string | 是 | 目标卡槽 ID |
| `filePaths` | string[] | 是 | 长度 ≥ 1；每个路径满足 §7「路径来源约束」，任一不满足时整批拒绝 |
| `index` | number | 否 | 整数，合法范围 `0 ～ 当前片段数`；未给时追加到末尾 |

**输出（`data: AddClipsResult`）：**

```ts
type AddClipsResult = {
  clips: Clip[]          // 本次新建的片段，按 order 升序，isValid = true
  unsupported: string[]  // 无法读取为视频、未添加的文件路径
}
```

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `ERR_NOT_FOUND` | 卡槽不存在 | false |
| `ERR_PROJECT_LOCKED` | 所属工程 `status = RENDERING` | false |
| `ERR_PATH_NOT_ALLOWED` | 任一路径不满足路径来源约束 | false |
| `ERR_UNSUPPORTED_MEDIA` | 全部文件都无法读取为视频，不写入；`details: { unsupported: string[] }` | false |
| `ERR_BOUNDARY` | `index` 越界 | false |
| `ERR_INVALID_PARAMS` | `filePaths` 为空或参数校验失败 | false |
| `ERR_DB_WRITE` | 写入失败 | true |

---

#### 5.1.9 `project.removeClip`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 编辑页移除片段时调用（SVC-004「移除片段」）；剩余片段 `order` 从 0 连续编号；不删除素材文件；被移除片段的路径记入路径来源约束，供撤销时放回
- **preload 暴露：** `window.projectApi.removeClip(clipId)`
- **幂等性：** 非幂等

**输入：**

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `clipId` | string | 是 | 目标片段 ID |

**输出：** `data: null`

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `ERR_NOT_FOUND` | 片段不存在 | false |
| `ERR_PROJECT_LOCKED` | 所属工程 `status = RENDERING` | false |
| `ERR_INVALID_PARAMS` | 参数校验失败 | false |
| `ERR_DB_WRITE` | 删除事务失败 | true |

---

#### 5.1.10 `project.moveClip`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 片段上移、下移一位与拖动共用（SVC-004「移动片段」）
- **preload 暴露：** `window.projectApi.moveClip(clipId, toIndex)`
- **幂等性：** 非幂等

**输入：**

| 字段 | 类型 | 必填 | 校验规则 |
| :--- | :--- | :---: | :--- |
| `clipId` | string | 是 | 目标片段 ID |
| `toIndex` | number | 是 | 整数，合法范围 `0 ～ 片段数 - 1` |

**输出（`data: Clip[]`）：** 该卡槽全部片段，按 `order` 升序；`isValid` 沿用本次运行最近一次检测结果，未检测过的为 `true`

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `ERR_NOT_FOUND` | 片段不存在 | false |
| `ERR_PROJECT_LOCKED` | 所属工程 `status = RENDERING` | false |
| `ERR_BOUNDARY` | `toIndex` 越界 | false |
| `ERR_INVALID_PARAMS` | 参数校验失败 | false |
| `ERR_DB_WRITE` | 更新事务失败 | true |

---

#### 5.1.11 `project.relocateClip`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 编辑页通过 `dialog.openFiles`（单选）为失效片段选定新文件后调用（SVC-004「重新定位片段」）；覆盖 `filePath`、`fileName`、`durationMs`，`order` 不变
- **preload 暴露：** `window.projectApi.relocateClip(clipId, filePath)`
- **幂等性：** 幂等（同一路径重复调用结果相同）

**输入：**

| 字段 | 类型 | 必填 | 校验规则 |
| :--- | :--- | :---: | :--- |
| `clipId` | string | 是 | 目标片段 ID |
| `filePath` | string | 是 | 满足 §7「路径来源约束」 |

**输出（`data: Clip`）：** 更新后的片段，`isValid = true`

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `ERR_NOT_FOUND` | 片段不存在 | false |
| `ERR_PROJECT_LOCKED` | 所属工程 `status = RENDERING` | false |
| `ERR_PATH_NOT_ALLOWED` | 路径不满足路径来源约束 | false |
| `ERR_FILE_NOT_ACCESSIBLE` | 所选文件不可访问 | false |
| `ERR_UNSUPPORTED_MEDIA` | 时长解析失败、超时或 ≤ 0 | false |
| `ERR_INVALID_PARAMS` | 参数校验失败 | false |
| `ERR_DB_WRITE` | 更新失败 | true |

以上失败时片段原记录不变。

---

#### 5.1.12 `project.statusChanged` — Event

- **类型：** Event
- **方向：** main → renderer
- **触发条件：** 导出流程改变工程状态时推送：受理导出（`RENDERING`）、目标目录不可写（`RENDER_FAILED`）、渲染结束（`EXPORTED` 或 `RENDER_FAILED`）、应用退出中断导出（`RENDER_FAILED`）
- **preload 暴露：** `window.projectApi.onStatusChanged(handler)` / `window.projectApi.offStatusChanged(handler)`
- **订阅方：** 工程列表页、编辑页（进入页面时订阅，离开时取消）

**Payload（`ProjectStatusChangedEvent`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `projectId` | string | 工程 ID |
| `status` | ProjectStatus | 变化后的状态 |

---

### 5.2 export

#### 5.2.1 `export.start`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 编辑页点击「导出」时调用（SVC-005）；主进程占用导出锁、把工程改为 `RENDERING` 并完成前置校验，通过后推送 `project.statusChanged`（`RENDERING`）并立即返回，渲染在后台执行（SVC-006），结果通过事件送达。码率由主进程按分辨率确定，格式固定为 MP4（`FEAT-2/BR-07`）
- **preload 暴露：** `window.exportApi.start({ projectId, resolution, outputPath })`
- **幂等性：** 非幂等；导出锁保证同一时刻只有一个任务；目标文件已存在时拒绝，不覆盖历史导出（`FEAT-2/BR-05`）

**输入：**

| 字段 | 类型 | 必填 | 校验规则 |
| :--- | :--- | :---: | :--- |
| `projectId` | string | 是 | 目标工程 ID |
| `resolution` | Resolution | 是 | 取值 `1280x720`、`1920x1080`、`3840x2160` |
| `outputPath` | string | 是 | 完整输出文件路径，扩展名为 `.mp4`；所在目录满足 §7「路径来源约束」；文件名默认值由界面按「工程名称 + 时间戳」生成（`FEAT-2/BR-06`） |

**输出：** `data: null`（`ok: true` 表示已受理）

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `ERR_EXPORT_LOCKED` | 已有导出任务进行中 | false |
| `ERR_NOT_FOUND` | 工程不存在 | false |
| `ERR_PROJECT_LOCKED` | 工程 `status = RENDERING` | false |
| `ERR_NO_SLOT` | 工程没有卡槽 | false |
| `ERR_EMPTY_SLOT` | 存在没有片段的卡槽；`details: { slotIds: string[] }` | false |
| `ERR_INVALID_CLIPS` | 存在不可访问的片段；`details: { clips: { clipId: string, slotId: string }[] }` | false |
| `ERR_INVALID_DURATION` | 工程总时长 ≤ 0 | false |
| `ERR_INVALID_PARAMS` | `resolution` 不在取值内，或 `outputPath` 扩展名不是 `.mp4` | false |
| `ERR_PATH_NOT_ALLOWED` | `outputPath` 所在目录不满足路径来源约束 | false |
| `ERR_OUTPUT_EXISTS` | 目标文件已存在 | false |
| `ERR_OUTPUT_PATH_NOT_WRITABLE` | 目标目录不存在或不可写；返回前工程已改为 `RENDER_FAILED`，并已推送 `project.statusChanged` 与 `export.failed` | false |
| `ERR_DB_WRITE` | 改写工程状态失败 | true |

除 `ERR_OUTPUT_PATH_NOT_WRITABLE` 外，以上失败时工程状态已退回受理前的状态，导出锁已释放。

---

#### 5.2.2 `export.progress` — Event

- **类型：** Event
- **方向：** main → renderer
- **触发条件：** 渲染进行中，每 500ms 最多推送一次；成功结束时推送一次 `percent = 100`
- **preload 暴露：** `window.exportApi.onProgress(handler)` / `window.exportApi.offProgress(handler)`
- **订阅方：** `editorStore`（应用启动时订阅，运行期间不取消）

**Payload（`ExportProgressEvent`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `projectId` | string | 工程 ID |
| `percent` | number | 整数；渲染中为 `min(已处理时长 / 总时长 × 100, 99)`，100 只在成功时出现 |

---

#### 5.2.3 `export.done` — Event

- **类型：** Event
- **方向：** main → renderer
- **触发条件：** FFmpeg 进程退出码为 0，工程已改为 `EXPORTED`（`FEAT-2/BR-04`）；每个任务只推送一次
- **preload 暴露：** `window.exportApi.onDone(handler)` / `window.exportApi.offDone(handler)`
- **订阅方：** `editorStore`

**Payload（`ExportDoneEvent`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `projectId` | string | 工程 ID |
| `outputPath` | string | 成品文件路径 |

---

#### 5.2.4 `export.failed` — Event

- **类型：** Event
- **方向：** main → renderer
- **触发条件：** 目标目录不可写、临时文件写入失败、FFmpeg 启动失败、FFmpeg 退出码不为 0、应用退出中断导出；工程已改为 `RENDER_FAILED`，部分输出文件已删除；每个任务只推送一次
- **preload 暴露：** `window.exportApi.onFailed(handler)` / `window.exportApi.offFailed(handler)`
- **订阅方：** `editorStore`

**Payload（`ExportFailedEvent`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `projectId` | string | 工程 ID |
| `errorMessage` | string | 失败原因：素材在渲染中被移动或删除时列出这些素材的路径（`FEAT-2` AC-03）；否则为 FFmpeg 错误输出最后 20 行，或「FFmpeg 不可用，请重新安装应用」「无法写入临时文件」「应用退出，导出已中断」、目标目录不可写的目录与原因 |

---

### 5.3 dialog

#### 5.3.1 `dialog.openFiles`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 编辑页添加片段（多选）、重新定位失效片段（单选）时调用；主进程打开系统文件选择对话框，扩展名筛选固定为 `mp4`、`mov`、`m4v`、`mkv`、`avi`、`webm`，并记下返回的全部路径作为路径来源（§7）
- **preload 暴露：** `window.dialogApi.openFiles({ multiple })`
- **幂等性：** 非幂等（每次弹出新的对话框）

**输入：**

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `multiple` | boolean | 是 | `true` 可多选，`false` 单选 |

**输出（`data: string[]`）：** 所选文件的绝对路径；用户关闭对话框未选文件时为空数组，不返回错误

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `ERR_INVALID_PARAMS` | `multiple` 不是布尔值 | false |

---

#### 5.3.2 `dialog.openDirectory`

- **类型：** Command
- **方向：** renderer → main
- **调用语义：** 编辑页导出面板点击「选择…」时调用；主进程打开系统文件夹选择对话框，并记下返回的目录作为导出目录来源（§7）
- **preload 暴露：** `window.dialogApi.openDirectory()`
- **幂等性：** 非幂等

**输入：** 无

**输出（`data: string | null`）：** 所选目录的绝对路径；用户关闭对话框未选择时为 `null`，不返回错误

**错误定义：** 无业务错误

---

### 5.4 config

#### 5.4.1 `config.getExportDefaults`

- **类型：** Query
- **方向：** renderer → main
- **调用语义：** 编辑页进入页面时、打开工程前调用；读取 `electron-store` 中的 `export.defaultResolution`、`export.defaultOutputDir`（`proposal.md` 附录 C）
- **preload 暴露：** `window.configApi.getExportDefaults()`
- **幂等性：** 幂等

**输入：** 无

**输出（`data: ExportDefaults`）：**

```ts
type ExportDefaults = {
  defaultResolution: string  // 配置原值；不在 Resolution 取值内时由界面改用 '1920x1080'
  defaultOutputDir: string   // 未配置时为用户桌面路径
}
```

**错误定义：**

| code | 触发条件 | retryable |
| :--- | :--- | :---: |
| `ERR_CONFIG_READ` | 配置文件无法读取或内容损坏 | false |

读取失败时界面分辨率取 `1920x1080`，保存目录为空，由用户通过 `dialog.openDirectory` 选择。

---

## 6. preload 暴露策略

所有能力通过 `contextBridge.exposeInMainWorld` 暴露，界面进程不持有原始 `ipcRenderer`。

| preload API | 对应 channel | 暴露原因 | 安全限制 |
| :--- | :--- | :--- | :--- |
| `window.projectApi.list()` | `project.list` | 工程列表读取 | — |
| `window.projectApi.create(name)` | `project.create` | 新建工程 | `name` 为字符串 |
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

---

## 7. 安全与校验要求

### 路径来源约束

界面进程不能传入任意路径字符串（`proposal.md` 5.7 决策记录 2）。主进程在本次运行内存中维护允许的路径来源，不满足时返回 `ERR_PATH_NOT_ALLOWED`，不进行任何文件操作：

| 接口 | 允许的来源 |
| :--- | :--- |
| `project.addClips` 的 `filePaths`、`project.relocateClip` 的 `filePath` | ① 本次运行中 `dialog.openFiles` 返回过的路径；② 本次运行中曾记录在本工程片段里、随后被 `project.removeClip` 移除的路径（供撤销时放回） |
| `export.start` 的 `outputPath` 所在目录 | ① 配置项 `export.defaultOutputDir`；② 本次运行中 `dialog.openDirectory` 返回过的目录。比较前两边都规范化：统一为运行平台的路径分隔符、去掉末尾分隔符、解析 `.` 与 `..` |

### 全局安全规则

- 界面进程禁用 `nodeIntegration`，不能直接访问 Node.js、数据库、FFmpeg
- preload 不向界面进程暴露原始 `ipcRenderer`，只转发白名单字段
- 界面进程不传入命令行片段、SQL 片段；FFmpeg 参数由主进程按 `resolution` 生成
- 主进程每个 IPC Handler 入口都校验参数类型、必填项与枚举范围，失败返回 `ERR_INVALID_PARAMS`

---

## 8. 测试关注点

- **参数校验：** 名称为空或全为空白、`toIndex` / `index` 越界或非整数、`filePaths` 为空、`resolution` 不在取值内、`outputPath` 扩展名不是 `.mp4`
- **路径来源：** 未经对话框的文件路径、对话框外的导出目录、规范化后才相同的目录（末尾分隔符、`..`）、撤销移除时放回原路径
- **状态保护：** `RENDERING` 时全部 project 写操作与 `project.delete` 返回 `ERR_PROJECT_LOCKED`；编辑成功后 `EXPORTED` 变为 `DRAFT`，`RENDER_FAILED` 保持不变
- **长任务闭环：** `export.start` → `project.statusChanged`（`RENDERING`）→ `export.progress` → 成功时 100、`EXPORTED`、`export.done`；失败时 `RENDER_FAILED`、`export.failed`；终态事件只推送一次
- **前置校验回退：** 各校验失败后工程状态退回原状态、导出锁释放、不推送事件；目标目录不可写时同时返回错误码并推送失败事件
- **并发锁：** 连续两次 `export.start`，第二次返回 `ERR_EXPORT_LOCKED`
- **添加片段部分失败：** 部分文件无法读取时返回 `clips` 与 `unsupported`；全部无法读取时返回 `ERR_UNSUPPORTED_MEDIA` 且不写入
- **事件订阅：** 页面离开后 `offStatusChanged` 生效；离开编辑页后 `editorStore` 仍收到进度与结果
- **重启恢复：** 启动时 `RENDERING` → `RENDER_FAILED` 的修正不推送事件
- **preload 映射一致性：** 每个 preload API 与对应 channel 的载荷字段一致

# 工程重命名与复制 IPC 接口规约

> 基准接口规范：[video-mixer/ipc.md](../../../specs/features/video-mixer/ipc.md)。本文件只定义本次新增的 channel 与有变化的通用约定，已有 channel 与未列出的约定沿用基准，不重复定义。

## 1. 设计目标与范围

- 目标能力：工程列表页重命名工程、复制工程两项操作的界面进程与主进程通信契约
- 适用进程边界：renderer（React 界面）/ preload（contextBridge 白名单）/ main（Node.js IPC Handler）
- 不在本规约范围内：
  - 主进程内部服务逻辑（名称规整与唯一性校验、副本名称生成、事务）→ 见 `specs/mixer-service-project/spec.md`（SVC-008、SVC-009）
  - 页面组件状态与交互 → 见 `specs/mixer-view-project-list/spec.md`
  - 数据库表结构 → 见 `data-model.md`（本次无结构变更）
  - 在编辑页内重命名或复制、批量操作、自定义副本名称、撤销（`proposal.md` 1.3 不纳入）

## 2. 通用约定

### 2.1 命名约定

沿用基准 `ipc.md`「通用约定」的命名约定，本次新增 channel 按同一规则命名。

- capability 命名：沿用 `project`，不新增 capability
- channel 命名：`capability.action`，本次新增 `project.rename`、`project.copy`
- payload 字段命名：camelCase，与 SVC-008、SVC-009 及页面规范的业务字段一致（`projectId`、`name`），对应 `data-model.md` 的 snake_case 列名

### 2.2 结果包装

沿用基准 `ipc.md`：所有 `ipcRenderer.invoke` 调用返回 `IpcResult<T>`，主进程 IPC Handler 的所有错误路径都以 `{ ok: false, error }` 返回，不向界面进程抛出异常。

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

### 2.3 错误对象约定

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| code | string | 业务错误码 |
| message | string | 给开发者的错误说明，界面不直接展示 |
| details | unknown | 补充上下文，结构见各 channel 错误定义 |
| retryable | boolean | 是否建议界面提供重试入口 |

### 2.3.1 错误码变化

本次不新增错误码。基准错误码总览中以下三条的触发范围扩大到重命名，其余错误码的含义与 retryable 不变：

| 错误码 | 所属 capability | 触发条件 | retryable |
| :--- | :--- | :--- | :---: |
| `ERR_NAME_EMPTY` | project | 新建、重命名时，工程名称去除首尾空白后为空（`FEAT-1/BR-01`） | false |
| `ERR_NAME_DUPLICATE` | project | 新建、重命名时，工程名称与其他工程完全相同（区分大小写）（`FEAT-1/BR-02`） | false |
| `ERR_PROJECT_LOCKED` | project / export | 工程 `status = RENDERING`，拒绝写操作、重命名或重复导出（`FEAT-1/BR-04`） | false |

### 2.4 事件推送约定

本次不新增事件。

- 事件命名规则：沿用基准 `ipc.md`
- 订阅/取消订阅策略：沿用基准 `ipc.md`，本次不新增订阅
- 顺序与去重要求：重命名不改变工程状态，复制产出的副本从 `DRAFT` 开始，两者都不推送 `project.statusChanged`；调用方用 invoke 返回的 `Project` 更新列表

## 3. Capability 索引

| Capability | 说明 | 关联实现规范 |
| :--- | :--- | :--- |
| `project` | 本次新增重命名工程、复制工程 | `specs/mixer-service-project/spec.md`（SVC-008、SVC-009）；调用方 `specs/mixer-view-project-list/spec.md`（E-CARD-03、E-CARD-04、E-RPM-03） |

## 4. Channel 总览表

| Channel | 类型 | 方向 | preload 暴露 | 用途 | 输入 | 输出 |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `project.rename` | Command | renderer -> main | 是 | 重命名工程 | `{ projectId, name }` | `Project` |
| `project.copy` | Command | renderer -> main | 是 | 复制工程（含全部卡槽与片段的路径引用） | `{ projectId }` | `ProjectSummary` |

## 5. Capability 详细定义

### 5.1 project

`Project`、`ProjectSummary` 沿用基准 `ipc.md`「共享类型」，本次不新增类型。

#### 5.1.1 `project.rename`

- **类型：** Command
- **方向：** renderer -> main
- **调用语义：** 工程列表页重命名弹窗点击「重命名」或在输入框按回车时调用（SVC-008，页面事件 E-RPM-03）。界面在名称去除首尾空白后为空时不调用。有副作用：名称有变化时更新 `name` 与 `updatedAt`，`status`、卡槽、片段与已导出的成品文件保持不变（`FEAT-1/BR-05`、`FEAT-1/BR-06`、`FEAT-1/BR-07`）；新名称与当前名称完全相同时直接返回当前工程，不写入、不更新 `updatedAt`（`FEAT-1/BR-03`）
- **preload 暴露：** `window.projectApi.rename(projectId, name)`
- **幂等性：** 幂等（重复提交同一名称，结果相同）
- **输入结构：**

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `projectId` | string | 是 | 目标工程 ID |
| `name` | string | 是 | 新名称；主进程去除首尾空白后不可为空，不与其他工程完全相同（区分大小写） |

- **输出结构（`data: Project`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | string | 工程 ID |
| `name` | string | 去除首尾空白后的名称 |
| `status` | ProjectStatus | 与重命名前一致 |
| `createdAt` | number | Unix 毫秒，不变 |
| `updatedAt` | number | Unix 毫秒；名称有变化时为本次写入时间，名称未变化时为原值，界面据此判断名称是否有变化 |

- **错误定义：**

同时满足多个条件时，按下表自上而下返回第一个命中的错误码（SVC-008 步骤 1～4）。

| code | 触发条件 | retryable | 说明 |
| :--- | :--- | :---: | :--- |
| `ERR_INVALID_PARAMS` | `projectId` 或 `name` 不是字符串 | 否 | 参数校验失败 |
| `ERR_NAME_EMPTY` | `name` 去除首尾空白后为空 | 否 | 名称保持不变（`FEAT-1/BR-01`） |
| `ERR_NOT_FOUND` | 工程不存在 | 否 | |
| `ERR_PROJECT_LOCKED` | 工程 `status = RENDERING` | 否 | 名称保持不变（`FEAT-1/BR-04`）；`DRAFT`、`EXPORTED`、`RENDER_FAILED` 均可重命名 |
| `ERR_NAME_DUPLICATE` | `name` 与其他工程完全相同（区分大小写） | 否 | 不自动改名，名称保持不变（`FEAT-1/BR-02`）；与该工程自己的当前名称相同时不触发（`FEAT-1/BR-03`） |
| `ERR_DB_WRITE` | 写入失败 | 是 | 事务已回滚，名称保持不变 |

#### 5.1.2 `project.copy`

- **类型：** Command
- **方向：** renderer -> main
- **调用语义：** 工程列表页点击工程块的复制按钮时调用（SVC-009，页面事件 E-CARD-04）。有副作用：新增一个 `DRAFT` 状态的副本工程，其卡槽与片段由源工程复制而来，只复制素材路径引用（`FEAT-2/BR-01`、`FEAT-2/BR-02`）；源工程的任何字段都不变（`FEAT-2/BR-05`）。源工程任何 `status`（含 `RENDERING`）都可以复制（`FEAT-2/BR-06`）。副本名称由主进程生成，界面不传入
- **preload 暴露：** `window.projectApi.copy(projectId)`
- **幂等性：** 非幂等（每次调用都生成一个新的副本）
- **输入结构：**

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `projectId` | string | 是 | 源工程 ID |

- **输出结构（`data: ProjectSummary`）：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | string | 副本的新工程 ID |
| `name` | string | 「{源工程名称} 副本」；已被占用时依次取「{源工程名称} 副本 2」「{源工程名称} 副本 3」……第一个未被占用的名称（`FEAT-2/BR-03`） |
| `status` | ProjectStatus | 固定为 `DRAFT`，不继承源工程的 `status`（`FEAT-2/BR-04`） |
| `createdAt` | number | Unix 毫秒，副本的复制时间 |
| `updatedAt` | number | Unix 毫秒，副本的复制完成时间（`FEAT-2/BR-08`） |
| `slotDurationsMs` | number[] | 按副本卡槽 `order` 升序，每项为该卡槽全部片段 `durationMs` 之和；不检测文件可访问性 |

- **错误定义：**

| code | 触发条件 | retryable | 说明 |
| :--- | :--- | :---: | :--- |
| `ERR_INVALID_PARAMS` | `projectId` 不是字符串 | 否 | 参数校验失败 |
| `ERR_NOT_FOUND` | 源工程不存在 | 否 | |
| `ERR_DB_WRITE` | 读取源工程、写入副本任一步失败，或提交失败 | 是 | 事务整体回滚，不保留任何副本数据，源工程保持不变（`FEAT-2/BR-07`） |

副本名称由主进程保证不与任何已有工程重名，因此 `project.copy` 不返回 `ERR_NAME_DUPLICATE`；`project.copy` 对 `RENDERING` 工程同样执行，因此不返回 `ERR_PROJECT_LOCKED`。

## 6. preload 暴露策略

| preload API | 对应 channel | 暴露原因 | 安全限制 |
| :--- | :--- | :--- | :--- |
| `window.projectApi.rename(projectId, name)` | `project.rename` | 工程列表页重命名工程 | `projectId`、`name` 为字符串；只转发这两个字段 |
| `window.projectApi.copy(projectId)` | `project.copy` | 工程列表页复制工程 | `projectId` 为字符串；不接受界面传入副本名称或路径 |

## 7. 安全与校验要求

- main 进程必须执行参数 schema 校验，失败返回 `ERR_INVALID_PARAMS`
- renderer 不得直接访问文件系统、数据库、ffmpeg
- preload 仅暴露白名单方法，不透传原始 ipcRenderer
- `project.rename` 只处理名称文本，不涉及文件操作；已导出的成品文件及其文件名不受影响（`FEAT-1/BR-07`）
- `project.copy` 不接受界面传入的路径，副本片段的 `filePath` 全部取自数据库中源工程的记录，不扩大基准「路径来源约束」的允许来源；`project.copy` 不读取、不校验、不复制本地素材文件（`FEAT-2/BR-02`）

## 8. 测试关注点

- 参数校验：`projectId` 或 `name` 不是字符串返回 `ERR_INVALID_PARAMS`；名称为空或全为空白返回 `ERR_NAME_EMPTY`，名称保持不变
- 重命名成功：返回的 `Project` 中 `name` 为去除首尾空白后的值，`updatedAt` 刷新，`status`、卡槽、片段不变；关闭并重新打开应用后名称保持（`FEAT-1/BR-05`）
- 重命名同名：与其他工程重名（区分大小写）返回 `ERR_NAME_DUPLICATE`；仅大小写不同的名称可以通过；与自己当前名称完全相同时成功返回，`updatedAt` 不变且不写入
- 多个错误条件同时满足时的返回顺序：空名称先于工程不存在，工程不存在先于渲染中，渲染中先于重名
- 状态保护：`RENDERING` 工程重命名返回 `ERR_PROJECT_LOCKED`、名称不变；`DRAFT`、`EXPORTED`、`RENDER_FAILED` 均可重命名且 `status` 保持不变
- 复制成功：副本 `status = DRAFT`，卡槽与片段的数量、顺序、`name`、`filePath`、`fileName`、`durationMs` 与源工程一致，且都是新的 `id`；返回的 `slotDurationsMs` 与副本卡槽一一对应；源工程的全部字段不变
- 副本命名：首次复制得到「{名称} 副本」，再次复制得到「{名称} 副本 2」，「副本」被占用而「副本 2」空闲时按序号取第一个未被占用的名称
- 复制任意状态：`DRAFT`、`RENDERING`、`EXPORTED`、`RENDER_FAILED` 的源工程都能复制，副本一律为 `DRAFT`；源工程含路径已失效的片段时同样复制（`FEAT-2/BR-09`）
- 复制失败回滚：任一步写入失败或提交失败返回 `ERR_DB_WRITE`，数据库中不残留副本的 `projects`、`slots`、`clips` 记录
- 复制不存在的工程：返回 `ERR_NOT_FOUND`，不产生任何数据
- 不推送事件：`project.rename`、`project.copy` 成功后都不推送 `project.statusChanged`
- preload 暴露 API 与 channel 映射一致性：`window.projectApi.rename`、`window.projectApi.copy` 的载荷字段与本规约一致

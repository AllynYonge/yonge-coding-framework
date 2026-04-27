# mixer-service-project 服务实现规范

## 1. 服务概述

* **服务职责：** 负责混剪工程（Project）、卡槽（Slot）、片段（Clip）的全生命周期数据管理，以及工程打开时的片段路径有效性校验
* **服务类型：** API 服务（IPC Handler，由 Renderer 进程通过 contextBridge 调用）
* **业务边界：**
  - 负责：Project / Slot / Clip 的增删改查、名称唯一性校验、路径有效性批量检测、order 字段的维护
  - 不负责：视频渲染与导出（由 mixer-service-export 负责）、文件选择对话框（由 Renderer 直接调用 dialog IPC）
* **关联实现单元 ID：** `mixer-service-project`

---

## 2. 触发与调度

> 服务类型为 IPC API 服务，跳过本节。

---

## 3. 核心业务逻辑

### 3.1 工程管理 (ID: SVC-001)

* **触发条件：** Renderer 通过 IPC 调用工程相关 channel（`project:list`、`project:create`、`project:delete`）
* **前置条件：** SQLite 数据库已初始化，`projects` 表存在

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束 |
|:---:|:---|:---|:---|:---|
| — | **[project:list]** 查询所有工程 | 无 | Array\<Project\>，按 `updated_at` 降序 | 无 |
| 1 | **[project:create]** 校验工程名称非空 | `{ name: string }` | — | `name.trim()` 不可为空；否则返回 `ERR_NAME_EMPTY` |
| 2 | 校验工程名称本地唯一 | `name` | — | 查询 `projects` 表是否存在同名记录；存在则返回 `ERR_NAME_DUPLICATE` |
| 3 | 创建工程记录 | `name` | 新建的 Project | 生成 UUID 作为 `id`；`status = 'DRAFT'`；写入 `created_at` 和 `updated_at` |
| 1 | **[project:delete]** 校验工程存在 | `{ id: string }` | — | `SELECT id FROM projects WHERE id`；不存在则返回 `ERR_NOT_FOUND` |
| 2 | 在事务中级联删除工程及所有关联数据 | `id` | 成功确认 | 同一事务删除 Clip → Slot → Project；不删除本地素材文件 |

**状态变更：**
- `[project:create]` → Project 新增记录，`status = DRAFT`
- `[project:delete]` → Project 记录删除；级联删除关联的 Slot 和 Clip 记录

**业务规则：**
- BR-01：工程名称 `trim()` 后不可为空
- BR-02：工程名称在 `projects` 表中**唯一**，重名时拒绝创建并返回明确错误码
- BR-03：删除工程时**仅删除数据库记录**，不操作本地文件系统中的素材文件

**事务边界：**
- `project:delete` 中，删除 Project、Slot、Clip 三张表的操作在**同一数据库事务**中完成，确保不残留孤立数据

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 获取工程列表 | 查询 | 无 | 按 updated_at 降序的 Project 数组 | — |
| 创建工程 | 创建 | 工程名称 | 新建的 Project 对象 | 名称唯一性校验 |
| 删除工程 | 删除 | 工程 ID | 成功确认 | 级联删除 Slot + Clip |

---

### 3.2 工程打开与路径校验 (ID: SVC-002)

* **触发条件：** Renderer 调用 `project:open`，打开指定工程进入编辑页
* **前置条件：** 工程 ID 存在于 `projects` 表

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束 |
|:---:|:---|:---|:---|:---|
| 1 | 查询工程主记录 | `{ id: string }` | Project | 不存在则返回 `ERR_NOT_FOUND` |
| 2 | 查询该工程下所有 Slot，按 `order` 升序 | `project_id` | Array\<Slot\> | — |
| 3 | 查询所有 Slot 下的 Clip，按 `slot_id` 和 `order` 升序 | `slot_id[]` | Array\<Clip\> | — |
| 4 | **并发**校验每个 Clip 的 `file_path` 是否可访问（`fs.access`） | `file_path[]` | 每个 Clip 附带 `is_valid: boolean` | 并发执行，不串行等待；超时视为失效（单个超时上限 **2s**） |
| 5 | 返回组装后的完整工程数据 | — | `{ project, slots: Slot[], clipsMap: Record<slotId, Clip[]>, invalidCount: number }` | `clipsMap` 使用普通对象而非 `Map`，确保通过 contextBridge IPC 序列化正常传递 |

**状态变更：**
- 无持久化状态变更；`is_valid` 为运行时派生字段，不写入数据库

**业务规则：**
- BR-04：路径校验**并发**执行，不得串行阻塞；超时使用 `Promise.race([fs.access(path), timeout(2000)])` 实现，单个文件超时上限 **2 秒**，超时判定为失效
- BR-05：存在失效片段时**不阻止工程打开**，仅在返回数据中标记 `is_valid = false` 并汇总 `invalidCount`
- BR-06：工程打开时的路径校验结果**不持久化**到数据库，`is_valid` 是运行时派生字段，clips 表中无此列，每次打开重新检测

**事务边界：**
- 全流程为只读查询 + 文件系统检测，无写操作，无事务

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 打开工程（含路径校验） | 查询 | 工程 ID | Project + Slots + Clips（含 is_valid） | 并发检测所有片段路径 |

---

### 3.3 卡槽管理 (ID: SVC-003)

* **触发条件：** Renderer 调用 `project:add-slot`、`project:delete-slot`、`project:move-slot`
* **前置条件：** 目标工程存在；服务层负责校验工程存在性和状态

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束 |
|:---:|:---|:---|:---|:---|
| 1 | **[project:add-slot]** 校验工程状态 | `{ project_id: string }` | — | 查询工程；不存在返回 `ERR_NOT_FOUND`；`status = RENDERING` 返回 `ERR_PROJECT_LOCKED` |
| 2 | 在事务内原子追加新卡槽 | `project_id` | 新建的 Slot | 事务内执行 `SELECT MAX(order) FROM slots WHERE project_id` 再 `INSERT`，防止并发时 order 重复；`name = "卡槽 {当前槽总数+1}"`；同步更新 `projects.updated_at` |
| 1 | **[project:delete-slot]** 通过 `slot_id` 反查工程并校验状态 | `{ slot_id: string }` | — | 查询 Slot → 取 `project_id` → 查工程状态；`RENDERING` 时返回 `ERR_PROJECT_LOCKED`；Slot 不存在返回 `ERR_NOT_FOUND` |
| 2 | 在事务内级联删除并重排 order | `slot_id` | 成功确认 | 同一事务：删除 Clip → 删除 Slot → 对同一工程剩余 Slot 重新按原 order 升序赋值 0,1,2...；更新 `projects.updated_at` |
| 1 | **[project:move-slot]** 通过 `slot_id` 反查工程并校验状态 | `{ slot_id: string, direction: 'up' \| 'down' }` | — | 同上反查；`RENDERING` 返回 `ERR_PROJECT_LOCKED` |
| 2 | 校验移动方向合法性 | `slot.order`, `direction` | — | `direction = 'up'` 且 `order = 0` → `ERR_BOUNDARY`；`direction = 'down'` 且已是最后一个 → `ERR_BOUNDARY` |
| 3 | 在事务内交换两条 Slot 的 order 值，并更新 `projects.updated_at` | `slot_id`, `direction` | 该工程**全部** Slot 列表（按 order 升序） | 同一事务完成；返回全部 Slot 供 Renderer 整体刷新 |

**状态变更：**
- `add-slot` → Slot 新增记录
- `delete-slot` → Slot 及关联 Clip 记录删除；剩余 Slot 的 `order` 字段重排
- `move-slot` → 两条 Slot 记录的 `order` 字段互换

**业务规则：**
- BR-07：卡槽 `order` 字段在同一工程内**从 0 连续编号**，删除后自动重排，不留空洞
- BR-08：卡槽移动到边界位置时（第一个或最后一个），对应方向的移动操作返回错误，不执行
- BR-09：增删卡槽时同步更新所属工程的 `updated_at`

**事务边界：**
- `add-slot`：`SELECT MAX(order)` + `INSERT` + 更新 `projects.updated_at`，在**同一事务**中完成（防并发竞态）
- `delete-slot`：删除 Clip → 删除 Slot → order 重排 → 更新 `projects.updated_at`，在**同一事务**中完成
- `move-slot`：两条 Slot 记录的 order 互换 + 更新 `projects.updated_at`，在**同一事务**中完成

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 添加卡槽 | 创建 | 工程 ID | 新建的 Slot 对象 | 追加到末尾 |
| 删除卡槽 | 删除 | 卡槽 ID | 成功确认 | 级联删除 Clip，并重排 order |
| 移动卡槽 | 更新 | 卡槽 ID + 方向 | 更新后的 Slot 列表 | 边界校验 |

---

### 3.4 片段管理 (ID: SVC-004)

* **触发条件：** Renderer 调用 `project:add-clips`、`project:delete-clip`、`project:move-clip`
* **前置条件：** 目标卡槽存在；服务层负责通过 `slot_id` 或 `clip_id` 反查工程状态

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束 |
|:---:|:---|:---|:---|:---|
| 1 | **[project:add-clips]** 通过 `slot_id` 反查工程并校验状态 | `{ slot_id: string, file_paths: string[] }` | — | Slot 不存在返回 `ERR_NOT_FOUND`；工程 `status = RENDERING` 返回 `ERR_PROJECT_LOCKED` |
| 2 | **并发**解析每个文件的元数据 | `file_paths[]` | `{ file_path, duration_ms }[]` | 使用 `ffprobe` 并发解析（`Promise.all`）；解析失败的文件 `duration_ms = 0`，不阻止添加（BR-13） |
| 3 | 在事务内批量创建 Clip 记录 | 解析结果 + `slot_id` | Array\<Clip\> | 事务内先 `SELECT MAX(order) FROM clips WHERE slot_id`，再批量 INSERT，order 从 `MAX+1` 开始递增（每条 +1）；允许同一 `file_path` 多次添加（BR-11）；更新 `projects.updated_at` |
| 1 | **[project:delete-clip]** 通过 `clip_id` 反查工程并校验状态 | `{ clip_id: string }` | — | 查询 Clip → `slot_id` → `project_id` → 工程状态；`RENDERING` 返回 `ERR_PROJECT_LOCKED`；Clip 不存在返回 `ERR_NOT_FOUND` |
| 2 | 在事务内删除片段并重排 order | `clip_id` | 成功确认 | 同一事务：删除 Clip → 对同一卡槽剩余 Clip 重新赋值 0,1,2...；更新 `projects.updated_at` |
| 1 | **[project:move-clip]** 通过 `clip_id` 反查工程并校验状态 | `{ clip_id: string, direction: 'up' \| 'down' }` | — | 同上反查；`RENDERING` 返回 `ERR_PROJECT_LOCKED` |
| 2 | 校验移动方向合法性 | `clip.order`, `direction` | — | 同 BR-08：边界时返回 `ERR_BOUNDARY` |
| 3 | 在事务内交换两条 Clip 的 order 值，并更新 `projects.updated_at` | `clip_id`, `direction` | 该卡槽**全部** Clip 列表（按 order 升序） | 同一事务完成；返回全部 Clip 供 Renderer 整体刷新 |

**状态变更：**
- `add-clips` → Clip 新增记录（clips 表无 `is_valid` 列，有效性仅在 `project:open` 时运行时派生）
- `delete-clip` → Clip 记录删除；剩余 Clip 的 `order` 字段重排

**业务规则：**
- BR-10：片段使用本地文件**完整时长**，`duration_ms` 在添加时解析并缓存到数据库，后续不重新解析
- BR-11：同一文件路径可被同一卡槽内的**多个片段**引用，不去重
- BR-12：片段 `order` 字段在同一卡槽内从 0 连续编号，删除后自动重排
- BR-13：`ffprobe` 解析 `duration_ms` 失败时，`duration_ms` 记为 **0**，不阻止添加，但在 UI 层显示警告

**事务边界：**
- `add-clips`：步骤 2（`ffprobe` 并发解析）在事务外执行（I/O 操作，失败仅影响单条 duration）；步骤 3（批量 INSERT + `MAX(order)` 读取 + 更新 `updated_at`）在**同一事务**中完成
- `delete-clip`：删除 Clip + 剩余 Clip order 重排 + 更新 `projects.updated_at`，在**同一事务**中完成

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 批量添加片段 | 创建 | 卡槽 ID + 文件路径数组 | 新建的 Clip 数组 | 自动解析 duration_ms |
| 删除片段 | 删除 | 片段 ID | 成功确认 | 重排 order |
| 移动片段 | 更新 | 片段 ID + 方向 | 更新后的 Clip 列表 | 边界校验 |

---

## 4. 错误处理策略

| 错误场景 | 错误类型 | 处理策略 | 影响范围 |
|:---|:---|:---|:---|
| 工程名称为空 | 业务异常 | 返回 `ERR_NAME_EMPTY`，不写入数据库 | 当前创建操作终止 |
| 工程名称重复 | 业务异常 | 返回 `ERR_NAME_DUPLICATE`，Renderer 显示内联错误文案 | 当前创建操作终止 |
| 工程 / 卡槽 / 片段 ID 不存在 | 业务异常 | 返回 `ERR_NOT_FOUND` | 当前操作终止 |
| 卡槽 / 片段移动到边界 | 业务异常 | 返回 `ERR_BOUNDARY`，不执行 order 交换 | 当前移动操作终止 |
| 对 `RENDERING` 状态工程执行写操作 | 业务异常 | 返回 `ERR_PROJECT_LOCKED` | 当前操作终止 |
| SQLite 写操作失败（磁盘满 / 文件损坏） | 系统异常 | 事务回滚，返回 `ERR_DB_WRITE`，Renderer 显示 Toast 错误 | 当前操作终止，已有数据不受影响 |
| `ffprobe` 解析 duration 失败 | 外部依赖异常 | `duration_ms = 0`，继续写入 Clip 记录，附带警告标记 | 单个片段时长显示为空，不阻断批量添加 |
| 片段路径校验（`fs.access`）超时（> 2s） | 系统异常 | 该片段 `is_valid = false`，其他片段继续并发校验 | 单个片段标记失效，不影响工程打开 |

#### 补偿与回滚

- **可补偿操作：** 无（所有写操作均为原子事务，失败时数据库自动回滚）
- **不可逆操作：** 工程删除（级联删除 Project + Slot + Clip）；防护措施：由 UI 层的二次确认弹窗保护，服务层不额外加锁

---

## 5. UML 图

```mermaid
sequenceDiagram
    participant Renderer
    participant IPC as IPC Handler
    participant SVC as mixer-service-project
    participant DB as SQLite
    participant FS as 文件系统(ffprobe/fs.access)

    Note over Renderer,FS: SVC-002: 工程打开流程
    Renderer->>IPC: invoke('project:open', { id })
    IPC->>SVC: open(id)
    SVC->>DB: SELECT project WHERE id
    SVC->>DB: SELECT slots WHERE project_id ORDER BY order
    SVC->>DB: SELECT clips WHERE slot_id IN [...] ORDER BY order
    par 并发校验片段路径
        SVC->>FS: fs.access(clip1.file_path) [timeout 2s]
        SVC->>FS: fs.access(clip2.file_path) [timeout 2s]
        SVC->>FS: fs.access(clipN.file_path) [timeout 2s]
    end
    SVC-->>IPC: { project, slots, clipsMap: Record<slotId,Clip[]>, invalidCount }
    IPC-->>Renderer: 完整工程数据（含各 Clip 的 is_valid）

    Note over Renderer,FS: SVC-004: 批量添加片段流程
    Renderer->>IPC: invoke('project:add-clips', { slot_id, file_paths })
    IPC->>SVC: addClips(slot_id, file_paths)
    par 并发解析 duration（Promise.all，事务外）
        SVC->>FS: ffprobe(file_path_1) → duration_ms
        SVC->>FS: ffprobe(file_path_2) → duration_ms
        SVC->>FS: ffprobe(file_path_N) → duration_ms
    end
    SVC->>DB: BEGIN TRANSACTION
    SVC->>DB: INSERT clips (批量)
    SVC->>DB: UPDATE projects.updated_at
    SVC->>DB: COMMIT
    SVC-->>IPC: Array<Clip>
    IPC-->>Renderer: 新增的 Clip 列表
```

---

## 6. 变更日志

| 版本 | 日期 | 变更类型 | 变更摘要 | 变更人 |
|:---|:---|:---|:---|:---|
| v1.0.0 | 2026-04-16 | 初始发布 | 完成服务实现规范文档 | — |

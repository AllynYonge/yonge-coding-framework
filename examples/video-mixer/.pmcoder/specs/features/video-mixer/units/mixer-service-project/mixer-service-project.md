# mixer-service-project 服务实现规范

## 1. 服务概述

* **服务职责：** 管理混剪工程（`Project`）、卡槽（`Slot`）、片段（`Clip`）的增删改查与排序，重命名工程，复制工程，并在打开工程时检测片段文件是否仍可访问
* **服务类型：** API 服务（由界面进程按需调用，运行在主进程）
* **关联实现单元 ID：** `mixer-service-project`
* **关联上游能力：** [`local-video-mixer-mvp:FEAT-1`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)；[`project-rename-copy:FEAT-1`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)、[`project-rename-copy:FEAT-2`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)

## 2. 触发、调度与全局容错

| 属性 | 规则与参数 |
|:---|:---|
| 触发与调度 | 由调用方按需触发。工程因应用中途退出而停在 `RENDERING` 时，由 `mixer-service-export` 的 SVC-007 在应用启动时改为 `RENDER_FAILED`，本服务不处理 |
| 并发与互斥锁 | 不另设锁，依靠数据库写事务串行化。所有写操作在**写事务内**重新读取工程 `status` 并确认目标卡槽、片段仍然存在，再执行写入；对已有工程及其卡槽、片段执行写入的操作（含重命名、删除），`status = RENDERING` 时一律返回 `ERR_PROJECT_LOCKED`（对应 [`local-video-mixer-mvp:FEAT-1/BR-03`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)、[`project-rename-copy:FEAT-1/BR-04`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)），目标不存在时返回 `ERR_NOT_FOUND`；复制工程（SVC-009）只读取源工程，不限制源工程的 `status`，源工程为 `RENDERING` 时同样执行（[`project-rename-copy:FEAT-2/BR-06`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)）。事务外的异步步骤（文件检测、时长解析）结束后，以事务内的这次校验为准 |
| 超时与重试策略 | 文件可访问性检测：单个文件 **2 秒**内未返回判定为不可访问。时长解析（ffprobe）：单个文件超时 **10 秒**，同时最多运行 **4** 个解析进程，超时或解析失败判定为「不支持的素材」，不重试。数据库写入失败不重试，事务回滚后返回 `ERR_DB_WRITE` |
| 幂等与补偿原则 | 工程、卡槽、片段数据写入本地数据库，应用关闭后重新打开可恢复（[`local-video-mixer-mvp:FEAT-1/BR-07`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）；写操作均为单事务原子操作，失败时自动回滚，无需补偿；删除卡槽、移除片段、删除工程只删除数据库记录，**不删除本地素材文件**（[`local-video-mixer-mvp:FEAT-1/BR-04`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）；可恢复的移除（移除片段、删除空卡槽）由调用方按原位置重新添加实现单步撤销，恢复的对象会得到新的 `id`（[`local-video-mixer-mvp:FEAT-1/BR-09`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)） |

## 3. 核心业务逻辑

本章处理流程表的「处理内容」以「操作名：」开头时，同一张表里不同操作的步骤互不相连，各自从该操作的第一步开始执行。

**文件路径来源约束**（SVC-004 的添加片段、重新定位片段使用）：传入的路径必须满足以下任一条件，否则返回 `ERR_PATH_NOT_ALLOWED`，不写入（`proposal.md` 5.7 决策记录 2）：
- 本次运行中由主进程的系统文件选择对话框返回的路径（主进程记录对话框返回的全部路径）；
- 本次运行中曾记录在本工程片段里、随后被移除的路径（供撤销移除时放回）。

### 3.1 工程管理 (ID: SVC-001)

* **触发条件：** 用户打开工程列表、新建工程或删除工程
* **前置条件：** 本地数据库已初始化

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束（含异常分支与上游 FEAT-x/BR-xx 引用） |
|:---:|:---|:---|:---|:---|
| 1 | 获取工程列表：查询全部工程 | 无 | `Project[]`（`id, name, status, updatedAt`） | 固定按 `updatedAt` 倒序，不提供搜索与其他排序方式（[`local-video-mixer-mvp:FEAT-1/BR-08`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)） |
| 2 | 获取工程列表：汇总每个工程的卡槽时长 | 步骤 1 输出的 `Project.id` | 每个工程附带运行时字段 `slotDurationsMs` | `slotDurationsMs` 按卡槽 `order` 升序，每项为该卡槽全部片段 `durationMs` 之和，没有片段的卡槽为 0，没有卡槽的工程为空数组；只读数据库，不检测文件可访问性 |
| 1 | 新建工程：规整并校验名称 | `name` | 规整后的 `name` | 去除首尾空白；结果为空时返回 `ERR_NAME_EMPTY` |
| 2 | 新建工程：在写事务内校验重名并写入工程记录 | 步骤 1 输出的 `name` | 新建的 `Project` | 与已有工程名称完全相同（区分大小写）时返回 `ERR_NAME_DUPLICATE`，不自动重命名（[`local-video-mixer-mvp:FEAT-1/BR-02`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）；生成唯一 `id`，`status = DRAFT`，写入 `createdAt`、`updatedAt` |
| 1 | 删除工程：在写事务内校验工程状态 | `projectId` | `Project` | 工程不存在时返回 `ERR_NOT_FOUND`；`status = RENDERING` 时返回 `ERR_PROJECT_LOCKED`（[`local-video-mixer-mvp:FEAT-1/BR-03`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）；`DRAFT`、`EXPORTED`、`RENDER_FAILED` 均可删除 |
| 2 | 删除工程：在同一事务内级联删除片段、卡槽、工程记录 | `projectId` | 成功确认 | 只删除数据库记录，不删除本地素材文件与已导出的视频（[`local-video-mixer-mvp:FEAT-1/BR-04`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)） |

**状态变更：**
- `Project` 新增记录，`status = DRAFT`（新建工程）
- `Project` 及其下 `Slot`、`Clip` 记录删除（删除工程）

**事务边界：**
- 新建工程的重名校验与写入在同一写事务中完成，防止并发新建同名工程
- 删除工程的状态校验与三类记录的删除在同一写事务中完成，不残留孤立数据

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 获取工程列表 | 查询 | 无 | `Project[]`（`id, name, status, updatedAt, slotDurationsMs`），按 `updatedAt` 倒序 | 工程列表页使用 |
| 新建工程 | 创建 | `name` | `Project` | 名称唯一 |
| 删除工程 | 删除 | `projectId` | 成功确认 | 渲染中不可删除 |

### 3.5 重命名工程 (ID: SVC-008)

* **触发条件：** 用户在工程列表页确认重命名
* **前置条件：** 本地数据库已初始化

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束（含异常分支与上游 FEAT-x/BR-xx 引用） |
|:---:|:---|:---|:---|:---|
| 1 | SVC-008 规整并校验新名称 | `name` | 规整后的 `name` | 去除首尾空白；结果为空时返回 `ERR_NAME_EMPTY`，工程名称保持不变（[`project-rename-copy:FEAT-1/BR-01`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)） |
| 2 | SVC-008 在写事务内读取工程并校验状态 | `projectId` | `Project` | 工程不存在时返回 `ERR_NOT_FOUND`；`status = RENDERING` 时返回 `ERR_PROJECT_LOCKED`（[`project-rename-copy:FEAT-1/BR-04`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)）；`DRAFT`、`EXPORTED`、`RENDER_FAILED` 均可重命名 |
| 3 | SVC-008 在同一事务内比较新名称与当前名称 | 步骤 1 输出的 `name`、步骤 2 输出的 `Project.name` | 比较结果 | 完全相同（区分大小写）时直接返回步骤 2 输出的 `Project`，不执行步骤 4～5，不更新 `updatedAt`，不返回 `ERR_NAME_DUPLICATE`（[`project-rename-copy:FEAT-1/BR-03`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)） |
| 4 | SVC-008 在同一事务内校验新名称不与其他工程重名 | 步骤 1 输出的 `name`、全部其他工程的 `name` | — | 与其他工程名称完全相同（区分大小写）时返回 `ERR_NAME_DUPLICATE`，不自动改名，工程名称保持不变（[`project-rename-copy:FEAT-1/BR-02`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)） |
| 5 | SVC-008 在同一事务内写入新名称并刷新更新时间 | `projectId`、步骤 1 输出的 `name` | 更新后的 `Project` | 只更新 `Project.name` 与 `Project.updatedAt`，`status`、卡槽、片段保持不变，已导出的成品文件及其文件名不受影响（[`project-rename-copy:FEAT-1/BR-05`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)、[`project-rename-copy:FEAT-1/BR-06`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)、[`project-rename-copy:FEAT-1/BR-07`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-1重命名工程)）；写入失败时事务回滚，返回 `ERR_DB_WRITE` |

**状态变更：**
- `Project`：更新 `name` 与 `updatedAt`，`status` 不变；`Slot`、`Clip` 无变更

**事务边界：**
- 步骤 2～5 在同一写事务中完成，防止并发重命名出现同名工程；步骤 3 命中时不写入

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 重命名工程 | 更新 | `projectId`, `name` | `Project`（`id, name, status, createdAt, updatedAt`） | 名称唯一；渲染中不可重命名；新名称与当前名称相同时不写入 |

### 3.6 复制工程 (ID: SVC-009)

* **触发条件：** 用户在工程列表页复制工程
* **前置条件：** 本地数据库已初始化

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束（含异常分支与上游 FEAT-x/BR-xx 引用） |
|:---:|:---|:---|:---|:---|
| 1 | SVC-009 在写事务内读取源工程及其全部卡槽、片段 | `projectId` | 源 `Project`、`Slot[]`（按 `order` 升序）、`Clip[]`（按所属卡槽与 `order` 升序） | 工程不存在时返回 `ERR_NOT_FOUND`；源工程任何 `status`（含 `RENDERING`）都可复制，本步骤只读取，不修改源工程的任何字段（[`project-rename-copy:FEAT-2/BR-05`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)、[`project-rename-copy:FEAT-2/BR-06`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)） |
| 2 | SVC-009 在同一事务内生成副本名称 | 源 `Project.name`、全部工程的 `name` | 副本 `name` | 先取「{源工程名称} 副本」；该名称已被占用（区分大小写）时，依次取「{源工程名称} 副本 2」「{源工程名称} 副本 3」……，取第一个未被占用的名称（[`project-rename-copy:FEAT-2/BR-03`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)）；生成的名称不与任何已有工程重名，因此不返回 `ERR_NAME_DUPLICATE` |
| 3 | SVC-009 在同一事务内写入副本工程记录 | 步骤 2 输出的 `name` | 副本 `Project` | 生成新的唯一 `id`；`status = DRAFT`，不继承源工程的 `status`（[`project-rename-copy:FEAT-2/BR-04`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)）；`createdAt`、`updatedAt` 均取当前时间（[`project-rename-copy:FEAT-2/BR-08`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)） |
| 4 | SVC-009 在同一事务内写入副本的卡槽记录 | 步骤 1 输出的 `Slot[]`、步骤 3 输出的 `Project.id` | 副本 `Slot[]`，以及源 `Slot.id` 到副本 `Slot.id` 的对应关系 | 每个卡槽生成新的唯一 `id`，复制 `order`、`name`（[`project-rename-copy:FEAT-2/BR-01`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)）；`createdAt`、`updatedAt` 取当前时间 |
| 5 | SVC-009 在同一事务内写入副本的片段记录 | 步骤 1 输出的 `Clip[]`、步骤 4 输出的 `Slot.id` 对应关系 | 副本 `Clip[]` | 每个片段挂到对应的副本卡槽下，生成新的唯一 `id`，复制 `order`、`filePath`、`fileName`、`durationMs`（[`project-rename-copy:FEAT-2/BR-01`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)）；只复制路径引用，不复制本地素材文件（[`project-rename-copy:FEAT-2/BR-02`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)）；源片段的路径已失效时同样复制（[`project-rename-copy:FEAT-2/BR-09`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)）；`createdAt` 取当前时间 |
| 6 | SVC-009 提交事务 | 步骤 3～5 的全部写入 | 提交结果 | 步骤 1 工程不存在时原样返回 `ERR_NOT_FOUND`；步骤 1～5 的其他数据库读写失败，或提交失败时，返回 `ERR_DB_WRITE`；两种情况都回滚事务，不保留任何副本数据，源工程保持不变（[`project-rename-copy:FEAT-2/BR-07`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)） |
| 7 | SVC-009 汇总副本的卡槽时长并返回副本 | 步骤 3～5 输出的副本 `Project`、`Slot[]`、`Clip[]` | 副本 `Project` 及运行时字段 `slotDurationsMs` | `slotDurationsMs` 的汇总规则与 SVC-001「获取工程列表」一致；不检测文件可访问性 |

**状态变更：**
- `Project`：新增副本记录，`status = DRAFT`；源工程无变更
- `Slot`、`Clip`：新增副本工程下的卡槽、片段记录；源工程的卡槽、片段无变更

**事务边界：**
- 步骤 1～6 在同一写事务中完成：读取源工程、生成名称、写入副本在同一事务内，保证复制取到一致的快照，且副本名称不会与并发新建、重命名的工程冲突；任一步失败时整体回滚（[`project-rename-copy:FEAT-2/BR-07`](../../../../../changes/archive/2026-12-28-project-rename-copy/proposal.md#feat-2复制工程)）

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 复制工程 | 创建 | `projectId` | `Project`（副本，`id, name, status, createdAt, updatedAt, slotDurationsMs`） | 任意状态的工程都可复制；副本名称由服务生成 |

### 3.2 打开工程与片段可访问性检测 (ID: SVC-002)

* **触发条件：** 用户从工程列表进入编辑页
* **前置条件：** `projectId` 对应的工程存在

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束（含异常分支与上游 FEAT-x/BR-xx 引用） |
|:---:|:---|:---|:---|:---|
| 1 | 查询工程、卡槽、片段 | `projectId` | `Project`、`Slot[]`（按 `order` 升序）、`Clip[]`（按所属卡槽与 `order` 升序） | 工程不存在时返回 `ERR_NOT_FOUND` |
| 2 | 并发检测每个片段的 `filePath` 是否可访问 | 步骤 1 输出的 `Clip.filePath` | 每个片段附带运行时字段 `isValid` | 「可访问」指文件存在、是普通文件且当前用户可读；超过 2 秒未返回判定为不可访问；存在失效片段时**不阻止打开工程**（`proposal.md` 3.2 异常分支） |
| 3 | 组装并返回完整工程数据 | 步骤 1、2 的输出 | `{ project, slots, clipsBySlot, invalidCount }` | `clipsBySlot` 以 `Slot.id` 为键，没有片段的卡槽对应空数组；`invalidCount` 为 `isValid = false` 的片段总数 |

**状态变更：**
- 无持久化变更；`isValid` 为运行时派生字段，不写入数据库，每次打开工程重新检测

**事务边界：**
- 只读查询加文件系统检测，无事务

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 打开工程 | 查询 | `projectId` | `project`、`slots`、`clipsBySlot`（`Clip` 含 `id, slotId, order, filePath, fileName, durationMs, isValid`）、`invalidCount` | 卡槽状态（`EMPTY` / `FILLED` / `PARTIAL_INVALID` / `ALL_INVALID`）由界面按 `isValid` 派生 |

### 3.3 卡槽管理 (ID: SVC-003)

* **触发条件：** 用户添加、删除、移动卡槽，或撤销刚刚删除的空卡槽
* **前置条件：** 目标工程存在

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束（含异常分支与上游 FEAT-x/BR-xx 引用） |
|:---:|:---|:---|:---|:---|
| 1 | 添加卡槽：在写事务内校验工程可编辑 | `projectId` | `Project` | 见第 2 章「并发与互斥锁」 |
| 2 | 添加卡槽：写入卡槽记录 | `projectId`、可选 `name`、可选插入位置 `index` | 新建的 `Slot` | `index` 合法范围 `0 ～ 当前卡槽数`，越界返回 `ERR_BOUNDARY`；未给 `index` 时追加到末尾；插入时其后卡槽 `order` 依次加 1（撤销删除时使用，[`local-video-mixer-mvp:FEAT-1/BR-09`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）；未给 `name` 时默认「卡槽 N」（N 为添加后的卡槽总数，允许与已有卡槽重名） |
| 1 | 删除卡槽：在写事务内校验工程可编辑、卡槽存在 | `slotId` | `Project`、`Slot` | 见第 2 章「并发与互斥锁」 |
| 2 | 删除卡槽：删除卡槽及其片段记录 | `slotId` | 成功确认 | 不删除本地素材文件（[`local-video-mixer-mvp:FEAT-1/BR-04`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）；剩余卡槽 `order` 从 0 连续编号 |
| 1 | 移动卡槽：在写事务内校验工程可编辑、卡槽存在 | `slotId` | `Project`、`Slot` | 见第 2 章「并发与互斥锁」 |
| 2 | 移动卡槽：把卡槽移到目标位置 | `slotId`、`toIndex` | 工程全部 `Slot`，按 `order` 升序 | `toIndex` 合法范围 `0 ～ 卡槽数 - 1`，越界返回 `ERR_BOUNDARY`；移动后全部卡槽 `order` 从 0 连续编号；上移、下移一位和拖拽到任意位置共用本操作 |
| 末步 | 以上三种操作：同步工程状态与更新时间 | 步骤 1 输出的 `Project` | 更新后的 `Project` | 更新 `Project.updatedAt`；`status = EXPORTED` 时改回 `DRAFT`（`proposal.md` 3.1「已导出 → 草稿：继续编辑」）；`RENDER_FAILED` 保持不变 |

**状态变更：**
- `Slot` 新增、删除记录，或 `order` 重排
- `Project.updatedAt` 更新；`Project.status` 从 `EXPORTED` → `DRAFT`（仅当原状态为 `EXPORTED`）

**事务边界：**
- 每种操作的全部步骤（校验、写入、重排 `order`、同步工程）在同一写事务中完成，防止并发时 `order` 重复或出现空洞

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 添加卡槽 | 创建 | `projectId`, `name?`, `index?` | `Slot`（`id, projectId, order, name`） | `index` 用于撤销删除空卡槽 |
| 删除卡槽 | 删除 | `slotId` | 成功确认 | 级联删除片段记录 |
| 移动卡槽 | 更新 | `slotId`, `toIndex` | `Slot[]` | 按钮移动与拖拽共用 |

### 3.4 片段管理 (ID: SVC-004)

* **触发条件：** 用户向卡槽添加片段、移除片段、调整片段顺序、重新定位失效片段，或撤销刚刚移除的片段
* **前置条件：** 目标卡槽存在；传入的文件路径满足本章开头的「文件路径来源约束」

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束（含异常分支与上游 FEAT-x/BR-xx 引用） |
|:---:|:---|:---|:---|:---|
| 1 | 添加片段：校验输入 | `slotId`、`filePaths[]`、可选 `index` | 待解析的路径列表 | `filePaths` 为空时返回 `ERR_INVALID_PARAMS`；任一路径不满足「文件路径来源约束」时整批返回 `ERR_PATH_NOT_ALLOWED` |
| 2 | 添加片段：并发解析每个文件的时长（事务外） | 步骤 1 的路径列表 | 可用文件的 `fileName`、`durationMs`；不支持的文件列表 | 时长取 ffprobe 输出中容器级时长，换算为毫秒；片段使用文件完整时长（[`local-video-mixer-mvp:FEAT-1/BR-06`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）；解析失败、超时或时长 ≤ 0 的文件列为「不支持的素材」，不添加 |
| 3 | 添加片段：在写事务内校验工程可编辑、卡槽存在，写入片段记录 | 步骤 2 的可用文件、`slotId`、`index` | 新建的 `Clip[]`（`isValid = true`）、不支持的文件列表 | 见第 2 章「并发与互斥锁」；只记录路径引用，不复制文件；同一文件可被同一卡槽的多个片段引用；`index` 合法范围 `0 ～ 当前片段数`，越界返回 `ERR_BOUNDARY`；未给时追加到末尾，给出时插入该位置（撤销移除时使用，[`local-video-mixer-mvp:FEAT-1/BR-09`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）；片段 `order` 从 0 连续编号（[`local-video-mixer-mvp:FEAT-1/BR-05`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）；全部文件都不支持时不写入，返回 `ERR_UNSUPPORTED_MEDIA` 并附列表 |
| 1 | 移除片段：在写事务内校验工程可编辑、片段存在 | `clipId` | `Project`、`Clip` | 见第 2 章「并发与互斥锁」 |
| 2 | 移除片段：删除片段记录，并记下其路径 | `clipId` | 成功确认 | 不删除本地素材文件（[`local-video-mixer-mvp:FEAT-1/BR-04`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）；剩余片段 `order` 从 0 连续编号；被移除片段的 `filePath` 记入「文件路径来源约束」第二条（供撤销） |
| 1 | 移动片段：在写事务内校验工程可编辑、片段存在 | `clipId` | `Project`、`Clip` | 见第 2 章「并发与互斥锁」 |
| 2 | 移动片段：把片段移到卡槽内目标位置 | `clipId`、`toIndex` | 卡槽全部 `Clip`，按 `order` 升序 | `toIndex` 合法范围 `0 ～ 片段数 - 1`，越界返回 `ERR_BOUNDARY`；移动后卡槽内片段 `order` 从 0 连续编号（[`local-video-mixer-mvp:FEAT-1/BR-05`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)） |
| 1 | 重新定位片段：校验新路径可访问并解析时长（事务外） | `clipId`、新的 `filePath` | 新的 `fileName`、`durationMs` | 路径不满足「文件路径来源约束」时返回 `ERR_PATH_NOT_ALLOWED`；不可访问时返回 `ERR_FILE_NOT_ACCESSIBLE`；时长解析失败、超时或 ≤ 0 时返回 `ERR_UNSUPPORTED_MEDIA`；以上情况原记录不变 |
| 2 | 重新定位片段：在写事务内校验工程可编辑、片段存在，更新片段记录 | 步骤 1 的输出 | 更新后的 `Clip`（`isValid = true`） | 见第 2 章「并发与互斥锁」；覆盖 `filePath`、`fileName`、`durationMs`，`order` 不变；用于修复失效片段（`proposal.md` 3.2「修复失效片段」） |
| 末步 | 以上四种操作：同步工程状态与更新时间 | 写事务内读到的 `Project` | 更新后的 `Project` | 更新 `Project.updatedAt`；`status = EXPORTED` 时改回 `DRAFT`（`proposal.md` 3.1）；`RENDER_FAILED` 保持不变 |

**状态变更：**
- `Clip` 新增、删除记录，`order` 重排，或 `filePath`、`fileName`、`durationMs` 更新
- `Project.updatedAt` 更新；`Project.status` 从 `EXPORTED` → `DRAFT`（仅当原状态为 `EXPORTED`）

**事务边界：**
- 时长解析、可访问性检测在事务外执行，不持有事务
- 每种操作的写入步骤与「末步」在同一写事务中完成，并在事务内重新校验工程状态与目标是否存在（见第 2 章）

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 添加片段 | 创建 | `slotId`, `filePaths[]`, `index?` | `Clip[]`（`id, slotId, order, filePath, fileName, durationMs, isValid`）、`unsupported[]`（不支持的文件路径） | `index` 用于撤销移除；恢复的片段得到新 `id` |
| 移除片段 | 删除 | `clipId` | 成功确认 | 不删除素材文件 |
| 移动片段 | 更新 | `clipId`, `toIndex` | `Clip[]` | 按钮移动与拖拽共用 |
| 重新定位片段 | 更新 | `clipId`, `filePath` | `Clip` | 修复失效片段 |

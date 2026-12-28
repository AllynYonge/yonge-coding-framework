# mixer-service-project 服务实现规范(mixer-service-project)（增量）

## 1. 服务概述

```diff
-* **服务职责：** 管理混剪工程（`Project`）、卡槽（`Slot`）、片段（`Clip`）的增删改查与排序，并在打开工程时检测片段文件是否仍可访问
+* **服务职责：** 管理混剪工程（`Project`）、卡槽（`Slot`）、片段（`Clip`）的增删改查与排序，重命名工程，复制工程，并在打开工程时检测片段文件是否仍可访问
@@
-* **关联上游能力：** [`local-video-mixer-mvp:FEAT-1`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)
+* **关联上游能力：** `local-video-mixer-mvp:FEAT-1`；`project-rename-copy:FEAT-1`、`project-rename-copy:FEAT-2`
```

## 2. 触发、调度与全局容错

| 变更 | 属性 | 规则与参数 |
|:---|:---|:---|
| 修改 | 并发与互斥锁 | 不另设锁，依靠数据库写事务串行化。所有写操作在**写事务内**重新读取工程 `status` 并确认目标卡槽、片段仍然存在，再执行写入；对已有工程及其卡槽、片段执行写入的操作（含重命名、删除），`status = RENDERING` 时一律返回 `ERR_PROJECT_LOCKED`（对应 `local-video-mixer-mvp:FEAT-1/BR-03`、`project-rename-copy:FEAT-1/BR-04`），目标不存在时返回 `ERR_NOT_FOUND`；复制工程（SVC-009）只读取源工程，不限制源工程的 `status`，源工程为 `RENDERING` 时同样执行（`project-rename-copy:FEAT-2/BR-06`）。事务外的异步步骤（文件检测、时长解析）结束后，以事务内的这次校验为准 |

## 3. 核心业务逻辑

### 3.1 工程管理 (ID: SVC-001)

| 变更 | 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|:---|
| 修改 | 新建工程 | | | | 名称唯一 |

### 3.5 重命名工程 (ID: SVC-008)（新增）

* **触发条件：** 用户在工程列表页确认重命名
* **前置条件：** 本地数据库已初始化

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束（含异常分支与上游 FEAT-x/BR-xx 引用） |
|:---:|:---|:---|:---|:---|
| 1 | SVC-008 规整并校验新名称 | `name` | 规整后的 `name` | 去除首尾空白；结果为空时返回 `ERR_NAME_EMPTY`，工程名称保持不变（`project-rename-copy:FEAT-1/BR-01`） |
| 2 | SVC-008 在写事务内读取工程并校验状态 | `projectId` | `Project` | 工程不存在时返回 `ERR_NOT_FOUND`；`status = RENDERING` 时返回 `ERR_PROJECT_LOCKED`（`project-rename-copy:FEAT-1/BR-04`）；`DRAFT`、`EXPORTED`、`RENDER_FAILED` 均可重命名 |
| 3 | SVC-008 在同一事务内比较新名称与当前名称 | 步骤 1 输出的 `name`、步骤 2 输出的 `Project.name` | 比较结果 | 完全相同（区分大小写）时直接返回步骤 2 输出的 `Project`，不执行步骤 4～5，不更新 `updatedAt`，不返回 `ERR_NAME_DUPLICATE`（`project-rename-copy:FEAT-1/BR-03`） |
| 4 | SVC-008 在同一事务内校验新名称不与其他工程重名 | 步骤 1 输出的 `name`、全部其他工程的 `name` | — | 与其他工程名称完全相同（区分大小写）时返回 `ERR_NAME_DUPLICATE`，不自动改名，工程名称保持不变（`project-rename-copy:FEAT-1/BR-02`） |
| 5 | SVC-008 在同一事务内写入新名称并刷新更新时间 | `projectId`、步骤 1 输出的 `name` | 更新后的 `Project` | 只更新 `Project.name` 与 `Project.updatedAt`，`status`、卡槽、片段保持不变，已导出的成品文件及其文件名不受影响（`project-rename-copy:FEAT-1/BR-05`、`project-rename-copy:FEAT-1/BR-06`、`project-rename-copy:FEAT-1/BR-07`）；写入失败时事务回滚，返回 `ERR_DB_WRITE` |

**状态变更：**
- `Project`：更新 `name` 与 `updatedAt`，`status` 不变；`Slot`、`Clip` 无变更

**事务边界：**
- 步骤 2～5 在同一写事务中完成，防止并发重命名出现同名工程；步骤 3 命中时不写入

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 重命名工程 | 更新 | `projectId`, `name` | `Project`（`id, name, status, createdAt, updatedAt`） | 名称唯一；渲染中不可重命名；新名称与当前名称相同时不写入 |

### 3.6 复制工程 (ID: SVC-009)（新增）

* **触发条件：** 用户在工程列表页复制工程
* **前置条件：** 本地数据库已初始化

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束（含异常分支与上游 FEAT-x/BR-xx 引用） |
|:---:|:---|:---|:---|:---|
| 1 | SVC-009 在写事务内读取源工程及其全部卡槽、片段 | `projectId` | 源 `Project`、`Slot[]`（按 `order` 升序）、`Clip[]`（按所属卡槽与 `order` 升序） | 工程不存在时返回 `ERR_NOT_FOUND`；源工程任何 `status`（含 `RENDERING`）都可复制，本步骤只读取，不修改源工程的任何字段（`project-rename-copy:FEAT-2/BR-05`、`project-rename-copy:FEAT-2/BR-06`） |
| 2 | SVC-009 在同一事务内生成副本名称 | 源 `Project.name`、全部工程的 `name` | 副本 `name` | 先取「{源工程名称} 副本」；该名称已被占用（区分大小写）时，依次取「{源工程名称} 副本 2」「{源工程名称} 副本 3」……，取第一个未被占用的名称（`project-rename-copy:FEAT-2/BR-03`）；生成的名称不与任何已有工程重名，因此不返回 `ERR_NAME_DUPLICATE` |
| 3 | SVC-009 在同一事务内写入副本工程记录 | 步骤 2 输出的 `name` | 副本 `Project` | 生成新的唯一 `id`；`status = DRAFT`，不继承源工程的 `status`（`project-rename-copy:FEAT-2/BR-04`）；`createdAt`、`updatedAt` 均取当前时间（`project-rename-copy:FEAT-2/BR-08`） |
| 4 | SVC-009 在同一事务内写入副本的卡槽记录 | 步骤 1 输出的 `Slot[]`、步骤 3 输出的 `Project.id` | 副本 `Slot[]`，以及源 `Slot.id` 到副本 `Slot.id` 的对应关系 | 每个卡槽生成新的唯一 `id`，复制 `order`、`name`（`project-rename-copy:FEAT-2/BR-01`）；`createdAt`、`updatedAt` 取当前时间 |
| 5 | SVC-009 在同一事务内写入副本的片段记录 | 步骤 1 输出的 `Clip[]`、步骤 4 输出的 `Slot.id` 对应关系 | 副本 `Clip[]` | 每个片段挂到对应的副本卡槽下，生成新的唯一 `id`，复制 `order`、`filePath`、`fileName`、`durationMs`（`project-rename-copy:FEAT-2/BR-01`）；只复制路径引用，不复制本地素材文件（`project-rename-copy:FEAT-2/BR-02`）；源片段的路径已失效时同样复制（`project-rename-copy:FEAT-2/BR-09`）；`createdAt` 取当前时间 |
| 6 | SVC-009 提交事务 | 步骤 3～5 的全部写入 | 提交结果 | 步骤 1 工程不存在时原样返回 `ERR_NOT_FOUND`；步骤 1～5 的其他数据库读写失败，或提交失败时，返回 `ERR_DB_WRITE`；两种情况都回滚事务，不保留任何副本数据，源工程保持不变（`project-rename-copy:FEAT-2/BR-07`） |
| 7 | SVC-009 汇总副本的卡槽时长并返回副本 | 步骤 3～5 输出的副本 `Project`、`Slot[]`、`Clip[]` | 副本 `Project` 及运行时字段 `slotDurationsMs` | `slotDurationsMs` 的汇总规则与 SVC-001「获取工程列表」一致；不检测文件可访问性 |

**状态变更：**
- `Project`：新增副本记录，`status = DRAFT`；源工程无变更
- `Slot`、`Clip`：新增副本工程下的卡槽、片段记录；源工程的卡槽、片段无变更

**事务边界：**
- 步骤 1～6 在同一写事务中完成：读取源工程、生成名称、写入副本在同一事务内，保证复制取到一致的快照，且副本名称不会与并发新建、重命名的工程冲突；任一步失败时整体回滚（`project-rename-copy:FEAT-2/BR-07`）

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 复制工程 | 创建 | `projectId` | `Project`（副本，`id, name, status, createdAt, updatedAt, slotDurationsMs`） | 任意状态的工程都可复制；副本名称由服务生成 |

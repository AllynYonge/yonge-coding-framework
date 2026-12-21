---
# 数据模型规约

## 文档信息
- **生成日期：** 2026-10-25
- **基于规范：** `proposal.md` · `specs/mixer-view-project-list/spec.md` · `specs/mixer-service-project/spec.md`
- **基准数据模型：** [video-mixer/data-model.md](../../../specs/features/video-mixer/data-model.md)
- **涉及实体：** 1 个（`projects`，修改）
- **结构变更：** 不新增、不删除表、字段、索引；`slots`、`clips` 的字段与索引不变，复制工程时按行生成副本记录

> 存储为本地 SQLite（`mixer.db`）。表字段使用 snake_case，与规范中的业务字段一一对应（如 `updatedAt` ↔ `updated_at`）。

---

## 1. ER 关系图 (Mermaid)

```mermaid
erDiagram
    %% ===== 关系定义 =====
    projects ||--o{ slots : "包含卡槽"
    slots    ||--o{ clips : "包含片段"

    %% ===== 实体定义 =====

    projects {
        string  id         PK  "工程唯一标识 (UUID)，复制工程时副本生成新 id"
        string  name       UK  "工程名称，去除首尾空白后保存，本地唯一，区分大小写，可重命名"
        enum    status         "工程状态 (DRAFT, RENDERING, EXPORTED, RENDER_FAILED) → 见 §3.1"
        integer created_at     "创建时间戳 (Unix ms)，副本取复制时间"
        integer updated_at     "最后更新时间戳 (Unix ms)，卡槽或片段变化、重命名成功、复制完成时更新"
    }
```

`slots`、`clips` 的字段定义不变，见基准数据模型；本文件不重复定义。

---

## 2. 数据字典

### 2.1 projects（混剪工程）

**实体描述：** 一次出片任务的容器，包含有序卡槽结构和工程状态；支持重命名与整体复制。

| 字段名 | 类型 | 约束 | 默认值 | 描述 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT (UUID) | PK, NOT NULL | 创建时生成 | 工程唯一标识；复制工程时副本生成新的 `id` |
| `name` | TEXT | UK, NOT NULL | — | 工程名称；去除首尾空白后保存，结果不可为空（`FEAT-1/BR-01`）；与其他工程完全相同（区分大小写）时拒绝写入，不自动改名（`FEAT-1/BR-02`）；可通过重命名修改，新名称与当前名称完全相同时视为未修改，不写入（`FEAT-1/BR-03`）；复制工程时由服务按「{源工程名称} 副本」「{源工程名称} 副本 2」「{源工程名称} 副本 3」……取第一个未被占用的名称（`FEAT-2/BR-03`） |
| `status` | TEXT (enum) | NOT NULL | `'DRAFT'` | 工程状态 → 见 §3.1；重命名不改变 `status`（`FEAT-1/BR-07`）；复制工程产出的副本固定为 `DRAFT`，不继承源工程的 `status`（`FEAT-2/BR-04`） |
| `created_at` | INTEGER | NOT NULL | 创建时间 | 创建时间戳（Unix 毫秒）；副本取复制时的当前时间 |
| `updated_at` | INTEGER | NOT NULL | 创建时间 | 最后更新时间戳；任一卡槽、片段写操作成功时更新；重命名成功且名称有变化时更新（`FEAT-1/BR-06`）；副本取复制完成时的当前时间（`FEAT-2/BR-08`）；工程列表按它倒序排列 |

**索引建议：**

| 索引名 | 字段 | 类型 | 用途 |
| :--- | :--- | :--- | :--- |
| `pk_projects` | id | PRIMARY KEY | 主键查询 |
| `uk_projects_name` | name | UNIQUE | 新建、重命名的重名校验，复制时副本名称的占用探测（SQLite 默认 BINARY 排序规则，区分大小写） |
| `idx_projects_updated_at` | updated_at DESC | INDEX | 工程列表按更新时间倒序 |
| `idx_projects_status` | status | INDEX | 应用启动时查询 `RENDERING` 工程并修正为 `RENDER_FAILED` |

本次不新增、不修改索引。

**业务约束：**
- 重命名的名称规整、状态校验、重名校验与写入在同一写事务内完成（`mixer-service-project` SVC-008），防止并发重命名出现同名工程
- `status = RENDERING` 时，工程不可重命名，不可删除，其卡槽、片段的写操作被拒绝（`FEAT-1/BR-04`）
- 复制工程可以对任意 `status` 的源工程执行，包括 `RENDERING`；复制只读取源工程，不修改源工程的任何字段（`FEAT-2/BR-05`、`FEAT-2/BR-06`）
- 复制工程时，读取源工程、生成副本名称、写入副本的 `projects`、`slots`、`clips` 记录在同一写事务内完成，任一步失败整体回滚，不保留任何副本记录（`FEAT-2/BR-07`）
- 副本的 `slots` 复制 `order`、`name`；副本的 `clips` 复制 `order`、`file_path`、`file_name`、`duration_ms`；`slots`、`clips` 均生成新的 `id`，`created_at`、`updated_at` 取复制时的当前时间（`FEAT-2/BR-01`）
- 副本的 `clips.file_path` 只复制路径引用，不复制本地素材文件，副本与源工程引用同一批文件（`FEAT-2/BR-02`）；源工程中路径已失效的片段同样复制，副本打开时重新检测（`FEAT-2/BR-09`）

**运行时派生字段（不入库）：**

| 字段 | 来源 | 说明 |
| :--- | :--- | :--- |
| `slot_durations_ms` | 获取工程列表、复制工程返回副本时汇总 | 按卡槽 `order` 升序，每项为该卡槽全部片段 `duration_ms` 之和，没有片段的卡槽为 0，没有卡槽的工程为空数组 |

---

## 3. 枚举值定义

### 3.1 工程状态 (projects.status)

| 枚举值 | 显示名 | 描述 | 可流转至 |
| :--- | :--- | :--- | :--- |
| `DRAFT` | 草稿 | 工程可自由编辑；新建工程与复制工程都产生 `DRAFT` 状态的工程 | `RENDERING`（触发导出） |
| `RENDERING` | 渲染中 | 导出进行中，工程不可编辑、不可重命名、不可删除，可以复制 | `EXPORTED`（渲染成功）· `RENDER_FAILED`（渲染失败、目标目录不可写、应用退出或启动时发现中断）· 触发导出前的状态（导出前置校验失败时回退） |
| `EXPORTED` | 已导出 | 渲染完成，成品文件已保存；工程仍可继续编辑、重命名、复制或再次导出 | `DRAFT`（任一卡槽、片段写操作成功后）· `RENDERING`（再次导出） |
| `RENDER_FAILED` | 渲染失败 | 成品文件未生成；可继续编辑、重命名、复制，编辑后状态保持不变 | `RENDERING`（重新导出） |

重命名不触发任何状态流转。

---

## 4. 关系约束与级联规则

| 主实体 | 从实体 | 关系 | ON DELETE | ON UPDATE | 业务说明 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| projects | slots | 1:N | CASCADE | CASCADE | 删除工程时级联删除全部卡槽；副本的卡槽挂在副本工程下，与源工程的卡槽互相独立，删除副本不影响源工程 |
| slots | clips | 1:N | CASCADE | CASCADE | 删除卡槽或工程时级联删除全部片段；副本的片段挂在副本的卡槽下，与源工程的片段互相独立 |

---

## 5. 设计决策说明

### 5.1 采用软删除的实体
- **无：** 重命名、复制不引入软删除；副本是独立记录，删除副本只删除它自己的 `projects`、`slots`、`clips` 记录，不影响源工程。

### 5.2 反范式化设计
- **有** - `clips.file_name` 与 `clips.duration_ms` 沿用既有的缓存设计，复制时随片段记录原样复制，不重新调用 ffprobe 解析。

### 5.3 扩展字段设计
- **无：** 本次不新增扩展字段。

---

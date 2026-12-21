---
# 数据模型规约

## 文档信息
- **生成日期：** 2026-10-24
- **基于规范：** `proposal.md` · `specs/mixer-view-project-list/spec.md` · `specs/mixer-view-editor/spec.md` · `specs/mixer-service-project/spec.md` · `specs/mixer-service-export/spec.md`
- **实体总数：** 3 个（projects · slots · clips）

> 存储为本地 SQLite（`mixer.db`）。表字段使用 snake_case，与规范中的业务字段一一对应（如 `updatedAt` ↔ `updated_at`、`durationMs` ↔ `duration_ms`）。

---

## 1. ER 关系图 (Mermaid)

```mermaid
erDiagram
    %% ===== 关系定义 =====
    projects ||--o{ slots : "包含卡槽"
    slots    ||--o{ clips : "包含片段"

    %% ===== 实体定义 =====

    projects {
        string  id         PK  "工程唯一标识 (UUID)"
        string  name       UK  "工程名称，去除首尾空白后保存，本地唯一，区分大小写"
        enum    status         "工程状态 (DRAFT, RENDERING, EXPORTED, RENDER_FAILED) → 见 §3.1"
        integer created_at     "创建时间戳 (Unix ms)"
        integer updated_at     "最后更新时间戳 (Unix ms)，卡槽或片段变化时同步更新"
    }

    slots {
        string  id         PK  "卡槽唯一标识 (UUID)"
        string  project_id FK  "所属工程 ID"
        integer order          "工程内位置，从 0 连续编号"
        string  name           "卡槽名称，默认「卡槽 N」，允许重名"
        integer created_at     "创建时间戳 (Unix ms)"
        integer updated_at     "最后更新时间戳 (Unix ms)"
    }

    clips {
        string  id          PK  "片段唯一标识 (UUID)"
        string  slot_id     FK  "所属卡槽 ID"
        integer order           "卡槽内位置，从 0 连续编号"
        string  file_path       "素材文件本地绝对路径，只记录引用，不复制文件"
        string  file_name       "文件名（含扩展名），展示用冗余缓存"
        integer duration_ms     "素材完整时长（毫秒），添加时解析，始终大于 0"
        integer created_at      "创建时间戳 (Unix ms)"
    }
```

工程可以没有卡槽（新建后），卡槽可以没有片段（`EMPTY` 状态），因此两段关系的多端均为可选。

---

## 2. 数据字典

### 2.1 projects（混剪工程）

**实体描述：** 一次出片任务的容器，包含有序卡槽结构和工程状态。

| 字段名 | 类型 | 约束 | 默认值 | 描述 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT (UUID) | PK, NOT NULL | 创建时生成 | 工程唯一标识 |
| `name` | TEXT | UK, NOT NULL | — | 工程名称；去除首尾空白后保存，结果不可为空；与已有工程完全相同（区分大小写）时拒绝写入，不自动重命名（`FEAT-1/BR-02`）；创建后不可修改 |
| `status` | TEXT (enum) | NOT NULL | `'DRAFT'` | 工程状态 → 见 §3.1 |
| `created_at` | INTEGER | NOT NULL | 创建时间 | 创建时间戳（Unix 毫秒） |
| `updated_at` | INTEGER | NOT NULL | 创建时间 | 最后更新时间戳；任一卡槽、片段写操作成功时同步更新；工程列表按它倒序排列（`FEAT-1/BR-08`） |

**索引建议：**

| 索引名 | 字段 | 类型 | 用途 |
| :--- | :--- | :--- | :--- |
| `pk_projects` | id | PRIMARY KEY | 主键查询 |
| `uk_projects_name` | name | UNIQUE | 名称唯一性校验（SQLite 默认 BINARY 排序规则，区分大小写） |
| `idx_projects_updated_at` | updated_at DESC | INDEX | 工程列表按更新时间倒序 |
| `idx_projects_status` | status | INDEX | 应用启动时查询 `RENDERING` 工程并修正为 `RENDER_FAILED` |

**业务约束：**
- 重名校验与写入在同一写事务内完成
- `status = RENDERING` 时，工程及其卡槽、片段的所有写操作被拒绝（`FEAT-1/BR-03`），工程不可删除
- 删除工程只删除数据库记录，不删除本地素材文件与已导出的视频（`FEAT-1/BR-04`）

**运行时派生字段（不入库）：**

| 字段 | 来源 | 说明 |
| :--- | :--- | :--- |
| `slot_durations_ms` | 获取工程列表时汇总 | 按卡槽 `order` 升序，每项为该卡槽全部片段 `duration_ms` 之和，没有片段的卡槽为 0，没有卡槽的工程为空数组 |

---

### 2.2 slots（卡槽）

**实体描述：** 工程内的内容单元，代表成品视频中的一段组合内容，包含多个有序片段。

| 字段名 | 类型 | 约束 | 默认值 | 描述 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT (UUID) | PK, NOT NULL | 创建时生成 | 卡槽唯一标识；撤销删除时重新创建，得到新的 `id` |
| `project_id` | TEXT | FK → projects.id, NOT NULL | — | 所属工程 |
| `order` | INTEGER | NOT NULL | 追加到末尾 | 工程内位置，从 0 连续编号；插入、删除、移动后整体重排 |
| `name` | TEXT | NOT NULL | 「卡槽 N」 | 卡槽名称；未指定时为「卡槽 N」，N 为添加后的卡槽总数；允许与已有卡槽重名；撤销删除时按原名称恢复 |
| `created_at` | INTEGER | NOT NULL | 创建时间 | 创建时间戳（Unix 毫秒） |
| `updated_at` | INTEGER | NOT NULL | 创建时间 | 最后更新时间戳 |

**索引建议：**

| 索引名 | 字段 | 类型 | 用途 |
| :--- | :--- | :--- | :--- |
| `pk_slots` | id | PRIMARY KEY | 主键查询 |
| `idx_slots_project_order` | (project_id, order) | INDEX | 按工程读取有序卡槽（高频） |

**业务约束：**
- 同一工程内 `order` 从 0 连续编号、不重复：由服务在写事务内整体重排保证（见 §5.3）
- 插入位置合法范围 `0 ～ 当前卡槽数`，移动目标位置合法范围 `0 ～ 卡槽数 - 1`

**运行时派生状态（不入库）：** 卡槽状态 `SlotStatus` 由其片段的 `is_valid` 推导 → 见 §3.2

---

### 2.3 clips（片段）

**实体描述：** 卡槽内的素材引用单元，对应一个本地媒体文件，使用该文件的完整时长（`FEAT-1/BR-06`）。

| 字段名 | 类型 | 约束 | 默认值 | 描述 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT (UUID) | PK, NOT NULL | 创建时生成 | 片段唯一标识；撤销移除时重新创建，得到新的 `id` |
| `slot_id` | TEXT | FK → slots.id, NOT NULL | — | 所属卡槽 |
| `order` | INTEGER | NOT NULL | 追加到末尾 | 卡槽内位置，从 0 连续编号（`FEAT-1/BR-05`） |
| `file_path` | TEXT | NOT NULL | — | 素材文件本地绝对路径；只记录引用，不复制文件；只接受系统文件选择对话框返回的路径或本工程刚移除片段的路径（`proposal.md` 5.7 决策记录 2）；重新定位失效片段时覆盖 |
| `file_name` | TEXT | NOT NULL | — | 文件名（含扩展名），从 `file_path` 解析后缓存；重新定位时同步更新 |
| `duration_ms` | INTEGER | NOT NULL, CHECK (duration_ms > 0) | — | 素材完整时长（毫秒），添加或重新定位时取 ffprobe 容器级时长；解析失败、超时或 ≤ 0 的素材不写入 |
| `created_at` | INTEGER | NOT NULL | 创建时间 | 创建时间戳（Unix 毫秒） |

**索引建议：**

| 索引名 | 字段 | 类型 | 用途 |
| :--- | :--- | :--- | :--- |
| `pk_clips` | id | PRIMARY KEY | 主键查询 |
| `idx_clips_slot_order` | (slot_id, order) | INDEX | 按卡槽读取有序片段（高频） |

**业务约束：**
- 同一卡槽内 `order` 从 0 连续编号、不重复：由服务在写事务内整体重排保证（见 §5.3）
- 同一 `file_path` 可在同一卡槽内被多个片段引用，不去重
- 插入位置合法范围 `0 ～ 当前片段数`，移动目标位置合法范围 `0 ～ 片段数 - 1`

**运行时派生字段（不入库）：**

| 字段 | 来源 | 说明 |
| :--- | :--- | :--- |
| `is_valid` | 打开工程时检测 | 文件存在、是普通文件且当前用户可读为 `true`；单个文件 2 秒内未返回判定为 `false`；每次打开工程重新检测 |

---

## 3. 枚举值定义

### 3.1 ProjectStatus（projects.status）

| 枚举值 | 显示名 | 描述 | 可流转至 |
| :--- | :--- | :--- | :--- |
| `DRAFT` | 草稿 | 工程可自由编辑 | → `RENDERING`（触发导出） |
| `RENDERING` | 渲染中 | 导出进行中，工程不可编辑、不可删除 | → `EXPORTED`（渲染成功）· `RENDER_FAILED`（渲染失败、目标目录不可写、应用退出或启动时发现中断）· 触发导出前的状态（导出前置校验失败时回退） |
| `EXPORTED` | 已导出 | 渲染完成，成品文件已保存；工程仍可继续编辑或再次导出 | → `DRAFT`（任一卡槽、片段写操作成功后）· `RENDERING`（再次导出） |
| `RENDER_FAILED` | 渲染失败 | 成品文件未生成；可继续编辑，编辑后状态保持不变 | → `RENDERING`（重新导出） |

### 3.2 SlotStatus（运行时派生，不入库）

| 枚举值 | 显示名 | 推导条件 | 是否阻止导出 |
| :--- | :--- | :--- | :--- |
| `EMPTY` | 空 | 卡槽没有片段 | 是（`FEAT-2/BR-01`） |
| `FILLED` | 已填充 | 至少一个片段，且全部 `is_valid = true` | 否 |
| `PARTIAL_INVALID` | 部分失效 | 同时存在 `is_valid = true` 与 `is_valid = false` 的片段 | 是（`FEAT-2/BR-02`） |
| `ALL_INVALID` | 全部失效 | 至少一个片段，且全部 `is_valid = false` | 是（`FEAT-2/BR-02`） |

---

## 4. 关系约束与级联规则

| 主实体 | 从实体 | 关系 | ON DELETE | ON UPDATE | 业务说明 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| projects | slots | 1:N | CASCADE | CASCADE | 删除工程时级联删除全部卡槽 |
| slots | clips | 1:N | CASCADE | CASCADE | 删除卡槽或工程时级联删除全部片段 |

> 删除工程时，状态校验与 `projects → slots → clips` 的删除在同一写事务中完成，不残留孤立数据。SQLite 需在每个连接上开启 `PRAGMA foreign_keys = ON`，级联规则才会生效。

---

## 5. 设计决策说明

### 5.1 不采用软删除
- **所有实体使用硬删除：** 本地单机应用没有多用户恢复需求；撤销只覆盖最近一次「移除片段」或「删除空卡槽」（`FEAT-1/BR-09`），由调用方按原位置重新插入实现，恢复的对象得到新的 `id`；删除含片段的卡槽、删除工程不可撤销，由界面二次确认保护

### 5.2 反范式化设计
- **有** - `clips.file_name` 可从 `file_path` 解析，为卡槽列表、片段表格的高频渲染缓存；`clips.duration_ms` 在添加时解析并保存，打开工程与汇总列表时长时不再调用 ffprobe

### 5.3 `order` 不设唯一约束
- **结论：** `(project_id, order)`、`(slot_id, order)` 只建普通索引，连续编号由服务在写事务内整体重排保证
- **理由：** 插入到中间位置、拖动到任意位置都需要整体移动一段 `order`；SQLite 的唯一约束按行检查，批量移动会在语句执行中途触发冲突。写操作已由写事务串行化，并在事务内重新校验目标存在，不会产生并发重复

### 5.4 时间戳使用 INTEGER
- SQLite 没有原生时间类型；使用 Unix 毫秒时间戳，避免时区问题，与 JavaScript `Date.now()` 直接对应

### 5.5 运行时状态不入库
- `clips.is_valid`、`SlotStatus`、`slot_durations_ms` 都可以从文件系统或已存数据重新得出，入库会与实际文件状态不一致；导出进度、导出锁只存在于主进程内存，页面关闭或应用重启后不保留（`proposal.md` 5.4）

### 5.6 应用配置不进入数据库
- 导出默认分辨率、默认保存目录、FFmpeg 路径覆盖（`proposal.md` 附录 C）存储在 `electron-store`（`{userData}/config.json`），数据库只保存工程数据

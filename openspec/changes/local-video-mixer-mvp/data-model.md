---
# 数据模型规约

## 文档信息
- **生成日期：** 2026-04-16
- **基于规范：** mixer-view-project-list · mixer-view-editor · mixer-service-project · mixer-service-export
- **实体总数：** 3 个（projects · slots · clips）

---

## 1. ER 关系图 (Mermaid)

```mermaid
erDiagram
    %% ===== 关系定义 =====
    projects ||--|{ slots : "包含卡槽"
    slots    ||--|{ clips : "包含片段"

    %% ===== 实体定义 =====

    projects {
        string  id         PK  "工程唯一标识 (UUID)"
        string  name       UK  "工程名称，本地唯一，不可为空"
        string  status         "工程状态枚举 → 见 §3.1"
        integer created_at     "创建时间戳 (Unix ms)"
        integer updated_at     "最后更新时间戳 (Unix ms)"
    }

    slots {
        string  id         PK  "卡槽唯一标识 (UUID)"
        string  project_id FK  "所属工程 ID"
        integer order          "同一工程内排序序号 (0-based，连续无空洞)"
        string  name           "卡槽名称，默认「卡槽 N」"
        integer created_at     "创建时间戳 (Unix ms)"
        integer updated_at     "最后更新时间戳 (Unix ms)"
    }

    clips {
        string  id          PK  "片段唯一标识 (UUID)"
        string  slot_id     FK  "所属卡槽 ID"
        integer order           "同一卡槽内排序序号 (0-based，连续无空洞)"
        string  file_path       "本地文件绝对路径引用，不复制文件"
        string  file_name       "文件名（含扩展名），展示用，冗余缓存"
        integer duration_ms     "视频时长毫秒数，添加时解析缓存；解析失败时为 0"
        integer created_at      "创建时间戳 (Unix ms)"
    }
```

---

## 2. 数据字典

### 2.1 projects（混剪工程）

**实体描述：** 混剪工程主体，代表一次出片任务的容器，包含有序卡槽结构和工程状态。

| 字段名 | 类型 | 约束 | 默认值 | 描述 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT (UUID) | PK, NOT NULL | — | 工程唯一标识，创建时生成 |
| `name` | TEXT | UNIQUE, NOT NULL | — | 工程名称；`trim()` 后不可为空；本地全局唯一 |
| `status` | TEXT (enum) | NOT NULL | `'DRAFT'` | 工程状态 → 见 §3.1 |
| `created_at` | INTEGER | NOT NULL | — | 创建时间戳（Unix 毫秒） |
| `updated_at` | INTEGER | NOT NULL | — | 最后更新时间戳；每次变更卡槽/片段时同步更新 |

**索引建议：**

| 索引名 | 字段 | 类型 | 用途 |
| :--- | :--- | :--- | :--- |
| `pk_projects` | id | PRIMARY KEY | 主键查询 |
| `uk_projects_name` | name | UNIQUE | 名称唯一性校验 |
| `idx_projects_updated_at` | updated_at DESC | INDEX | 工程列表按更新时间降序排列 |
| `idx_projects_status` | status | INDEX | 启动时查询 RENDERING 状态工程（重启恢复） |

**业务约束：**
- `name` 存入前执行 `trim()`，空字符串拒绝写入
- 应用启动时将所有 `status = 'RENDERING'` 的记录重置为 `'RENDER_FAILED'`（重启恢复逻辑）

---

### 2.2 slots（卡槽）

**实体描述：** 工程内的内容单元，代表成品视频中的一段组合内容，包含多个有序片段。

| 字段名 | 类型 | 约束 | 默认值 | 描述 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT (UUID) | PK, NOT NULL | — | 卡槽唯一标识，创建时生成 |
| `project_id` | TEXT | FK → projects.id, NOT NULL | — | 所属工程；工程删除时级联删除 |
| `order` | INTEGER | NOT NULL | — | 同一工程内排序序号（0-based，连续无空洞）；增删后自动重排 |
| `name` | TEXT | NOT NULL | — | 卡槽名称；默认「卡槽 N」（N = 创建时当前卡槽总数 + 1） |
| `created_at` | INTEGER | NOT NULL | — | 创建时间戳（Unix 毫秒） |
| `updated_at` | INTEGER | NOT NULL | — | 最后更新时间戳 |

**索引建议：**

| 索引名 | 字段 | 类型 | 用途 |
| :--- | :--- | :--- | :--- |
| `pk_slots` | id | PRIMARY KEY | 主键查询 |
| `idx_slots_project_order` | (project_id, order) | INDEX | 工程下卡槽排序查询（高频） |
| `uk_slots_project_order` | (project_id, order) | UNIQUE | 防止同工程下 order 重复（并发安全） |

**业务约束：**
- `(project_id, order)` 联合唯一，写入时在同一事务内通过 `SELECT MAX(order)` 计算，防并发竞态
- 删除卡槽后对同一工程下剩余卡槽重新按原 `order` 升序赋值 0, 1, 2...

---

### 2.3 clips（片段）

**实体描述：** 卡槽内的素材引用单元，对应一个本地媒体文件，使用该文件的完整时长。

| 字段名 | 类型 | 约束 | 默认值 | 描述 |
| :--- | :--- | :--- | :--- | :--- |
| `id` | TEXT (UUID) | PK, NOT NULL | — | 片段唯一标识，创建时生成 |
| `slot_id` | TEXT | FK → slots.id, NOT NULL | — | 所属卡槽；卡槽删除时级联删除 |
| `order` | INTEGER | NOT NULL | — | 同一卡槽内排序序号（0-based，连续无空洞）；增删后自动重排 |
| `file_path` | TEXT | NOT NULL | — | 本地文件绝对路径；仅引用，不复制文件；路径有效性运行时检测，不持久化 |
| `file_name` | TEXT | NOT NULL | — | 文件名（含扩展名），从 `file_path` 解析后缓存，供 UI 展示 |
| `duration_ms` | INTEGER | NOT NULL | `0` | 视频时长（毫秒）；添加时由 `ffprobe` 解析并缓存；解析失败时为 0 |
| `created_at` | INTEGER | NOT NULL | — | 创建时间戳（Unix 毫秒） |

**索引建议：**

| 索引名 | 字段 | 类型 | 用途 |
| :--- | :--- | :--- | :--- |
| `pk_clips` | id | PRIMARY KEY | 主键查询 |
| `idx_clips_slot_order` | (slot_id, order) | INDEX | 卡槽下片段排序查询（高频） |
| `uk_clips_slot_order` | (slot_id, order) | UNIQUE | 防止同卡槽下 order 重复 |

**业务约束：**
- `(slot_id, order)` 联合唯一，写入时在同一事务内通过 `SELECT MAX(order)` 计算
- 同一 `file_path` 可在同一卡槽内被多个片段引用（不去重）
- `file_path` 有效性（`is_valid`）**不存储于此表**，每次打开工程时通过 `fs.access` 并发检测，运行时派生

---

## 3. 枚举值定义

### 3.1 ProjectStatus（projects.status）

| 枚举值 | 显示名 | 描述 | 可流转至 |
| :--- | :--- | :--- | :--- |
| `DRAFT` | 草稿 | 工程可自由编辑 | → `RENDERING` |
| `RENDERING` | 渲染中 | 导出任务进行中，不可编辑 | → `EXPORTED` · `RENDER_FAILED` |
| `EXPORTED` | 已导出 | 渲染完成，文件已保存；工程仍可继续编辑 | → `DRAFT`（继续编辑后） |
| `RENDER_FAILED` | 渲染失败 | 渲染中断，可重新导出 | → `RENDERING` |

> `VALIDATING`（路径校验中）为**运行时中间态**，仅存在于 editorStore 内存，**不写入数据库**。

---

## 4. 关系约束与级联规则

| 主实体 | 从实体 | 关系 | ON DELETE | ON UPDATE | 业务说明 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| projects | slots | 1:N | CASCADE | CASCADE | 工程删除时级联删除所有卡槽 |
| slots | clips | 1:N | CASCADE | CASCADE | 卡槽删除时级联删除所有片段 |

> 三表级联删除（`project → slots → clips`）在**同一数据库事务**中完成，确保不残留孤立数据。

---

## 5. 设计决策说明

### 5.1 不采用软删除

所有实体均使用**硬删除**。原因：
- 本地单机应用，无多用户协作，不存在误删后需跨用户恢复的场景
- 删除工程由 UI 层二次确认弹窗保护
- 软删除会增加所有查询的 `WHERE is_deleted = 0` 过滤负担

### 5.2 时间戳使用 INTEGER 而非 DATETIME

SQLite 无原生时间类型；使用 Unix 毫秒时间戳（INTEGER）存储，避免时区问题，与 JavaScript `Date.now()` 直接对应。

### 5.3 不引入 app_config 表

应用配置（导出默认分辨率、码率、输出目录、FFmpeg 路径覆盖）存储在 `electron-store`（`{userData}/config.json`），不进入 SQLite，保持数据库职责单一。

### 5.4 `file_path` 的冗余 `file_name` 字段

`file_name` 可从 `file_path` 实时解析，但在 UI 高频渲染场景（卡槽列表、片段列表）中避免重复路径解析，属于有控制的反范式冗余。存储开销可忽略。

### 5.5 `duration_ms` 的 0 值语义

`duration_ms = 0` 表示"ffprobe 解析失败"，不代表"时长为零"（实际不存在时长为零的有效视频片段）。UI 层应将 0 显示为「—」而非「0:00:00」，服务层在进度计算前已校验总时长 > 0。

---

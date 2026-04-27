# project-management — 数据模型规范

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| 2026-04-19 | [local-video-mixer-mvp](../../../changes/local-video-mixer-mvp/data-model.md) | 初始建立：projects / slots / clips 三张核心表 |

## 实体关系

```mermaid
erDiagram
    projects ||--|{ slots : "包含卡槽"
    slots    ||--|{ clips : "包含片段"

    projects {
        string  id         PK  "工程唯一标识 (UUID)"
        string  name       UK  "工程名称，本地唯一，不可为空"
        string  status         "工程状态枚举 → ProjectStatus"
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

## 实体定义

### projects（混剪工程）

**实体描述**：混剪工程主体，代表一次出片任务的容器，包含有序卡槽结构和工程状态。

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | TEXT (UUID) | PK, NOT NULL | 工程唯一标识，创建时生成 |
| `name` | TEXT | UNIQUE, NOT NULL | 工程名称；`trim()` 后不可为空；本地全局唯一 |
| `status` | TEXT (enum) | NOT NULL, DEFAULT 'DRAFT' | 工程状态 → 见枚举定义 |
| `created_at` | INTEGER | NOT NULL | 创建时间戳（Unix 毫秒） |
| `updated_at` | INTEGER | NOT NULL | 最后更新时间戳；每次变更卡槽/片段时同步更新 |

### slots（卡槽）

**实体描述**：工程内的内容单元，代表成品视频中的一段组合内容，包含多个有序片段。

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | TEXT (UUID) | PK, NOT NULL | 卡槽唯一标识，创建时生成 |
| `project_id` | TEXT | FK → projects.id, NOT NULL | 所属工程；工程删除时级联删除 |
| `order` | INTEGER | NOT NULL | 同一工程内排序序号（0-based，连续无空洞）；增删后自动重排 |
| `name` | TEXT | NOT NULL | 卡槽名称；默认「卡槽 N」（N = 创建时当前卡槽总数 + 1） |
| `created_at` | INTEGER | NOT NULL | 创建时间戳（Unix 毫秒） |
| `updated_at` | INTEGER | NOT NULL | 最后更新时间戳 |

### clips（片段）

**实体描述**：卡槽内的素材引用单元，对应一个本地媒体文件，使用该文件的完整时长。

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | TEXT (UUID) | PK, NOT NULL | 片段唯一标识，创建时生成 |
| `slot_id` | TEXT | FK → slots.id, NOT NULL | 所属卡槽；卡槽删除时级联删除 |
| `order` | INTEGER | NOT NULL | 同一卡槽内排序序号（0-based，连续无空洞）；增删后自动重排 |
| `file_path` | TEXT | NOT NULL | 本地文件绝对路径；仅引用，不复制文件；路径有效性运行时检测，不持久化 |
| `file_name` | TEXT | NOT NULL | 文件名（含扩展名），从 `file_path` 解析后缓存，供 UI 展示 |
| `duration_ms` | INTEGER | NOT NULL, DEFAULT 0 | 视频时长（毫秒）；添加时由 `ffprobe` 解析并缓存；解析失败时为 0 |
| `created_at` | INTEGER | NOT NULL | 创建时间戳（Unix 毫秒） |

## 枚举定义

### ProjectStatus（projects.status）

| 值 | 含义 |
|----|------|
| `DRAFT` | 草稿，工程可自由编辑 |
| `RENDERING` | 渲染中，导出任务进行中，不可编辑 |
| `EXPORTED` | 已导出，渲染完成，文件已保存；工程仍可继续编辑 |
| `RENDER_FAILED` | 渲染失败，渲染中断，可重新导出 |

> `VALIDATING`（路径校验中）为**运行时中间态**，仅存在于 editorStore 内存，**不写入数据库**。

## 索引与约束

- `projects.id`：PRIMARY KEY
- `projects.name`：UNIQUE（名称唯一性校验）
- `projects.updated_at DESC`：INDEX（工程列表按更新时间降序排列）
- `projects.status`：INDEX（启动时查询 RENDERING 状态工程用于重启恢复）
- `slots.id`：PRIMARY KEY
- `(slots.project_id, slots.order)`：UNIQUE（防止同工程下 order 重复）
- `(slots.project_id, slots.order)`：INDEX（工程下卡槽排序查询，高频）
- `clips.id`：PRIMARY KEY
- `(clips.slot_id, clips.order)`：UNIQUE（防止同卡槽下 order 重复）
- `(clips.slot_id, clips.order)`：INDEX（卡槽下片段排序查询，高频）
- `projects → slots`：ON DELETE CASCADE（工程删除时级联删除所有卡槽）
- `slots → clips`：ON DELETE CASCADE（卡槽删除时级联删除所有片段）
- 三表级联删除（`project → slots → clips`）在**同一数据库事务**中完成，确保不残留孤立数据

## 设计决策

- **硬删除**：所有实体均使用硬删除，无软删除。本地单机应用无多用户协作场景，软删除会增加所有查询的过滤负担
- **INTEGER 时间戳**：使用 Unix 毫秒时间戳（INTEGER）存储，避免时区问题，与 JavaScript `Date.now()` 直接对应
- **`file_name` 冗余字段**：可从 `file_path` 实时解析，但在 UI 高频渲染场景中避免重复路径解析，属于有控制的反范式冗余
- **`duration_ms = 0` 语义**：表示"ffprobe 解析失败"，不代表"时长为零"。UI 层应将 0 显示为「—」
- **`is_valid` 不入库**：路径有效性每次打开工程时重新检测，不持久化，保持数据库职责单一
- **应用配置不入 SQLite**：导出默认参数等存储在 `electron-store`（`{userData}/config.json`），保持数据库职责单一

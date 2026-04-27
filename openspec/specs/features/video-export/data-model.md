# video-export — 数据模型规范

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| 2026-04-19 | [local-video-mixer-mvp](../../../changes/local-video-mixer-mvp/data-model.md) | 初始建立：导出模块使用的实体（projects 状态字段）及运行时状态 |

## 实体关系

本模块不拥有独立的数据库表，复用 `project-management` 模块的 `projects` 表，通过更新 `Project.status` 字段来反映导出状态。

```
projects.status: DRAFT → RENDERING → EXPORTED / RENDER_FAILED / DRAFT(取消)
```

## 实体定义

### projects（导出相关字段）

本模块仅关注 `projects` 表的 `status` 字段：

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | TEXT (UUID) | PK, NOT NULL | 工程唯一标识 |
| `status` | TEXT (enum) | NOT NULL | 工程状态，导出过程中由本模块更新 |
| `updated_at` | INTEGER | NOT NULL | 导出状态变更时同步更新 |

> 完整 `projects` 表定义见 [project-management/data-model.md](../project-management/data-model.md)

## 枚举定义

### ProjectStatus（导出相关流转）

| 值 | 含义 | 由本模块写入 |
|----|------|:----------:|
| `RENDERING` | 渲染中，导出任务进行中，不可编辑 | ✓ |
| `EXPORTED` | 已导出，渲染完成，文件已保存 | ✓ |
| `RENDER_FAILED` | 渲染失败，渲染中断，可重新导出 | ✓ |
| `DRAFT` | 草稿（取消导出后回到此状态） | ✓ |

## 索引与约束

- `projects.status`：INDEX（启动时查询 RENDERING 状态工程用于重启恢复）
- 应用启动时将所有 `status = RENDERING` 的记录重置为 `RENDER_FAILED`（重启恢复逻辑）

## 运行时状态（不持久化）

以下状态仅存在于 Main Process 内存和 Renderer editorStore，不写入数据库：

**Main Process 内存：**

| 变量 | 类型 | 说明 |
|------|------|------|
| `exportLock` | boolean | 是否有导出任务进行中 |
| `cancelRequested` | boolean | 是否已发出取消请求 |
| `activeProcess` | ChildProcess \| null | 当前 FFmpeg 子进程句柄 |

**Renderer editorStore.exportState：**

| 字段 | 类型 | 说明 |
|------|------|------|
| `phase` | `'idle' \| 'queued' \| 'rendering' \| 'done' \| 'failed'` | 导出阶段 |
| `percent` | number | 渲染进度 0–100 |
| `outputPath` | string \| null | 输出路径 |
| `errorMessage` | string \| null | 失败时的错误摘要 |

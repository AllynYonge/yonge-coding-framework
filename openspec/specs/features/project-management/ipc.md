# project-management — IPC 接口规范

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| 2026-04-19 | [local-video-mixer-mvp](../../../changes/local-video-mixer-mvp/ipc.md) | 初始建立：project capability 全部 channel + dialog capability |

## Channel 总览

| Channel | 类型 | 方向 | 用途 |
|---------|------|------|------|
| `project.list` | Query | renderer→main | 获取所有工程（按 updated_at 降序） |
| `project.open` | Query | renderer→main | 打开工程并并发校验所有片段路径 |
| `project.create` | Command | renderer→main | 创建新工程 |
| `project.delete` | Command | renderer→main | 删除工程（级联删除卡槽和片段） |
| `project.addSlot` | Command | renderer→main | 在工程末尾追加新卡槽 |
| `project.deleteSlot` | Command | renderer→main | 删除卡槽及其所有片段 |
| `project.moveSlot` | Command | renderer→main | 上移/下移卡槽 |
| `project.addClips` | Command | renderer→main | 向卡槽批量添加片段（含 ffprobe 解析） |
| `project.deleteClip` | Command | renderer→main | 删除单个片段 |
| `project.moveClip` | Command | renderer→main | 上移/下移片段 |
| `dialog.openFiles` | Command | renderer→main | 打开系统多文件选择对话框（视频文件） |
| `dialog.saveFile` | Command | renderer→main | 打开系统文件保存对话框 |

## 通用约定

所有 `ipcRenderer.invoke` 调用均返回 `IpcResult<T>`：

```typescript
type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError }

type IpcError = {
  code: string        // 业务错误码
  message: string     // 开发者可读错误说明
  details?: unknown   // 补充上下文
  retryable: boolean
}
```

**错误码总览（project capability）：**

| 错误码 | 触发条件 | retryable |
|--------|----------|:---------:|
| `NAME_EMPTY` | 工程名称为空字符串 | false |
| `NAME_DUPLICATE` | 工程名称与已有工程重名 | false |
| `NOT_FOUND` | 工程/卡槽/片段 ID 不存在 | false |
| `PROJECT_LOCKED` | 工程处于 RENDERING 状态，拒绝写操作 | false |
| `BOUNDARY` | 卡槽或片段已在边界，不可继续移动 | false |
| `DB_WRITE_FAILED` | SQLite 写操作失败 | true |
| `DIALOG_CANCELLED` | 用户在系统对话框中点击取消 | false |
| `UNSAFE_PATH` | 文件路径未通过安全校验 | false |

## 接口详细定义

### project.list

**类型**：Query

**请求载荷**：无

**响应载荷**：
```typescript
data: Project[]  // 按 updated_at 降序
```

**错误场景**：
- `DB_WRITE_FAILED`：SQLite 查询异常（retryable: true）

---

### project.open

**类型**：Query

**请求载荷**：
```typescript
{ project_id: string }
```

**响应载荷**：
```typescript
type OpenProjectResult = {
  project: Project
  slots: Slot[]                          // 按 order 升序
  clips_map: Record<string, Clip[]>      // key = slot_id，value 按 order 升序
  invalid_count: number                  // 路径失效的片段总数
}
```

**错误场景**：
- `NOT_FOUND`：project_id 不存在（retryable: false）

---

### project.create

**类型**：Command

**请求载荷**：
```typescript
{ name: string }  // trim() 后不可为空；本地唯一；最长 200 字符
```

**响应载荷**：
```typescript
data: Project  // 完整的新建 Project 对象
```

**错误场景**：
- `NAME_EMPTY`：name.trim() 为空字符串
- `NAME_DUPLICATE`：与已有工程名称相同
- `DB_WRITE_FAILED`：SQLite 写入异常（retryable: true）

---

### project.delete

**类型**：Command

**请求载荷**：
```typescript
{ project_id: string }
```

**响应载荷**：
```typescript
data: void
```

**错误场景**：
- `NOT_FOUND`：project_id 不存在
- `DB_WRITE_FAILED`：事务删除失败（retryable: true）

---

### project.addSlot

**类型**：Command

**请求载荷**：
```typescript
{ project_id: string }
```

**响应载荷**：
```typescript
data: Slot  // 完整的新建 Slot 对象
```

**错误场景**：
- `NOT_FOUND`：project_id 不存在
- `PROJECT_LOCKED`：工程 status = RENDERING
- `DB_WRITE_FAILED`：写入失败（retryable: true）

---

### project.deleteSlot

**类型**：Command

**请求载荷**：
```typescript
{ slot_id: string }
```

**响应载荷**：
```typescript
data: void
```

**错误场景**：
- `NOT_FOUND`：slot_id 不存在
- `PROJECT_LOCKED`：所属工程 status = RENDERING
- `DB_WRITE_FAILED`：事务删除失败（retryable: true）

---

### project.moveSlot

**类型**：Command

**请求载荷**：
```typescript
{ slot_id: string; direction: 'up' | 'down' }
```

**响应载荷**：
```typescript
data: Slot[]  // 该工程下全部卡槽列表（按 order 升序）
```

**错误场景**：
- `NOT_FOUND`：slot_id 不存在
- `PROJECT_LOCKED`：所属工程 status = RENDERING
- `BOUNDARY`：卡槽已在首/尾位置
- `DB_WRITE_FAILED`：事务更新失败（retryable: true）

---

### project.addClips

**类型**：Command

**请求载荷**：
```typescript
{ slot_id: string; file_paths: string[] }  // file_paths 长度 ≥ 1
```

**响应载荷**：
```typescript
data: Clip[]  // 本次新创建的 Clip 列表（按 order 升序）
```

**错误场景**：
- `NOT_FOUND`：slot_id 不存在
- `PROJECT_LOCKED`：所属工程 status = RENDERING
- `UNSAFE_PATH`：file_paths 中存在不安全路径
- `DB_WRITE_FAILED`：批量写入失败（retryable: true）

> ffprobe 解析失败时 `duration_ms = 0`，不返回错误，Clip 记录仍正常创建。

---

### project.deleteClip

**类型**：Command

**请求载荷**：
```typescript
{ clip_id: string }
```

**响应载荷**：
```typescript
data: void
```

**错误场景**：
- `NOT_FOUND`：clip_id 不存在
- `PROJECT_LOCKED`：所属工程 status = RENDERING
- `DB_WRITE_FAILED`：事务删除失败（retryable: true）

---

### project.moveClip

**类型**：Command

**请求载荷**：
```typescript
{ clip_id: string; direction: 'up' | 'down' }
```

**响应载荷**：
```typescript
data: Clip[]  // 该卡槽下全部片段列表（按 order 升序）
```

**错误场景**：
- `NOT_FOUND`：clip_id 不存在
- `PROJECT_LOCKED`：所属工程 status = RENDERING
- `BOUNDARY`：片段已在首/尾位置
- `DB_WRITE_FAILED`：事务更新失败（retryable: true）

---

### dialog.openFiles

**类型**：Command

**请求载荷**：
```typescript
// 可选
{
  filters?: { name: string; extensions: string[] }[]  // 默认：视频文件过滤器
  title?: string  // 默认：'选择素材文件'
}
```

**响应载荷**：
```typescript
data: string[]  // 用户选择的文件绝对路径数组；用户取消时返回 []
```

---

### dialog.saveFile

**类型**：Command

**请求载荷**：
```typescript
// 可选
{
  default_path?: string  // 默认：{Desktop}/{name}_{timestamp}.mp4
  filters?: { name: string; extensions: string[] }[]
  title?: string  // 默认：'选择导出路径'
}
```

**响应载荷**：
```typescript
data: string  // 用户选择的完整保存路径；用户取消时返回 ''
```

## Preload 暴露策略

| Preload API | 对应 Channel | 安全限制 |
|-------------|-------------|----------|
| `window.projectApi.list()` | `project.list` | — |
| `window.projectApi.open(id)` | `project.open` | id 类型校验 |
| `window.projectApi.create(name)` | `project.create` | name 长度限制（≤ 200 字符） |
| `window.projectApi.delete(id)` | `project.delete` | id 类型校验 |
| `window.projectApi.addSlot(id)` | `project.addSlot` | id 类型校验 |
| `window.projectApi.deleteSlot(id)` | `project.deleteSlot` | id 类型校验 |
| `window.projectApi.moveSlot(id, dir)` | `project.moveSlot` | dir 枚举白名单 `['up','down']` |
| `window.projectApi.addClips(id, paths)` | `project.addClips` | paths 数组非空；路径安全校验在 main 侧 |
| `window.projectApi.deleteClip(id)` | `project.deleteClip` | id 类型校验 |
| `window.projectApi.moveClip(id, dir)` | `project.moveClip` | dir 枚举白名单 |
| `window.dialogApi.openFiles(opts?)` | `dialog.openFiles` | — |
| `window.dialogApi.saveFile(opts?)` | `dialog.saveFile` | — |

## 路径安全校验

Main 进程对 `project.addClips` 的 `file_paths` 执行路径安全校验：
- 路径必须是绝对路径（以 `/` 或盘符开头）
- 路径不得包含 `..` 段
- 不合规路径返回 `UNSAFE_PATH` 错误，不进行任何文件操作

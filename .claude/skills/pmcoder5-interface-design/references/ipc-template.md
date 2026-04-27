# IPC 接口规约模板

以下模板用于输出完整的 IPC 规范文档。可按项目复杂度裁剪章节，但应保留章节顺序和主标题。

```md
# [功能/模块名称] IPC 接口规约

## 1. 设计目标与范围

- 目标能力：
- 适用进程边界：renderer / preload / main
- 不在本规约范围内：

## 2. 通用约定

### 2.1 命名约定

- capability 命名：
- channel 命名：
- payload 字段命名：

### 2.2 结果包装

```ts
type IpcSuccess<T> = {
  ok: true
  data: T
}

type IpcFailure = {
  ok: false
  error: {
    code: string
    message: string
    details?: unknown
    retryable?: boolean
  }
}

type IpcResult<T> = IpcSuccess<T> | IpcFailure
```

### 2.3 错误对象约定

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| code | string | 业务错误码 |
| message | string | 给开发者的错误说明 |
| details | unknown | 补充上下文 |
| retryable | boolean | 是否建议前端提供重试 |

### 2.4 事件推送约定

- 事件命名规则：
- 订阅/取消订阅策略：
- 顺序与去重要求：

## 3. Capability 索引

| Capability | 说明 | 关联实现规范 |
| :--- | :--- | :--- |
| project | 项目管理 | [spec path] |
| mixer | 混剪任务 | [spec path] |

## 4. Channel 总览表

| Channel | 类型 | 方向 | preload 暴露 | 用途 | 输入 | 输出 |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| project.list | Query | renderer -> main | 是 | 获取项目列表 | ListProjectsInput | ProjectSummary[] |
| project.create | Command | renderer -> main | 是 | 创建项目 | CreateProjectInput | CreateProjectResult |
| mixer.progress | Event | main -> renderer | 是 | 推送渲染进度 | - | MixerProgressEvent |

## 5. Capability 详细定义

### 5.1 project

#### 5.1.1 `project.list`

- **类型：** Query
- **方向：** renderer -> main
- **调用语义：** 页面初始化或用户刷新时调用，只读，无副作用
- **preload 暴露：** `window.projectApi.list()`
- **幂等性：** 幂等
- **输入结构：**

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| keyword | string | 否 | 搜索关键词 |
| limit | number | 否 | 最大返回数量 |

- **输出结构：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| items | ProjectSummary[] | 项目摘要列表 |

- **错误定义：**

| code | 触发条件 | retryable | 说明 |
| :--- | :--- | :---: | :--- |
| PROJECT_LIST_FAILED | 查询失败 | 是 | 数据库或文件索引异常 |

#### 5.1.2 `project.created`

- **类型：** Event
- **方向：** main -> renderer
- **触发条件：** 项目创建成功后推送
- **payload：**

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| project_id | string | 新项目 ID |
| created_at | string | 创建时间 |

## 6. preload 暴露策略

| preload API | 对应 channel | 暴露原因 | 安全限制 |
| :--- | :--- | :--- | :--- |
| `window.projectApi.list` | `project.list` | 页面初始化读取 | 参数白名单校验 |
| `window.mixerApi.start` | `mixer.start` | 用户点击开始混剪 | 禁止直接传 shell 命令 |

## 7. 安全与校验要求

- main 进程必须执行参数 schema 校验
- renderer 不得直接访问文件系统、数据库、ffmpeg
- preload 仅暴露白名单方法，不透传原始 ipcRenderer
- 敏感路径、外部命令和文件删除操作必须额外校验

## 8. 测试关注点

- 参数校验错误场景
- 长任务进度事件顺序
- 取消任务后的状态一致性
- preload 暴露 API 与 channel 映射一致性
```

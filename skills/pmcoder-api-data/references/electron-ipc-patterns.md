# Electron IPC 设计模式参考

本参考用于帮助设计一致、可维护、可测试的 Electron IPC 接口约定。

## 1. 推荐的三类 channel

### Query

适用于：只读数据获取、无副作用调用。

特征：

- renderer 发起请求，main 返回结果
- 幂等（重复调用结果一致）
- 不触发状态改变

示例：

- `project.list`
- `settings.get`
- `media.probe`

### Command

适用于：创建、更新、删除、启动任务、取消任务等有副作用调用。

特征：

- renderer 发起请求，main 执行业务动作
- 可能返回任务 ID、最新状态或操作结果
- 需明确是否幂等、是否可重试

示例：

- `project.create`
- `mixer.start`
- `mixer.cancel`

### Event

适用于：进度推送、状态变化、后台任务结果通知。

特征：

- main 主动推送到 renderer
- 需定义订阅时机、取消订阅方式、payload 结构
- 需说明是否可能重复、乱序或丢失

示例：

- `mixer.progress`
- `mixer.statusChanged`
- `project.updated`

## 2. 长任务建模模式

凡是涉及 ffmpeg、媒体扫描、批量导入、导出渲染等耗时操作，建议拆为以下完整步骤：

1. `*.start` — 启动任务，返回 `task_id`
2. `*.getStatus` — 查询当前任务状态（可选）
3. `*.progress` — 推送进度事件
4. `*.cancel` — 取消任务（如业务允许）
5. `*.completed` / `*.failed` — 明确终态通知，或在 `statusChanged` 中覆盖

不要把长任务伪装成同步 Query 或一次性 Command，否则 renderer 无法可靠处理加载态、重试和恢复。

## 3. preload 暴露原则

推荐模式：

- preload 层封装白名单 API
- renderer 只调用 `window.xxxApi.method()`
- 不向 renderer 暴露原始 `ipcRenderer`

不推荐：

- renderer 直接发送任意 channel
- renderer 拼接文件路径、shell 命令或 SQL 片段后传给 main

## 4. 错误对象建议

推荐统一结构：

```ts
type IpcError = {
  code: string
  message: string
  details?: unknown
  retryable?: boolean
}
```

建议错误码来源：

- 业务错误：`PROJECT_NOT_FOUND`、`INVALID_TIMELINE`
- 环境错误：`FFMPEG_UNAVAILABLE`、`DB_OPEN_FAILED`
- 权限/安全错误：`ACCESS_DENIED`、`UNSAFE_PATH`
- 状态错误：`TASK_ALREADY_RUNNING`、`TASK_NOT_CANCELLABLE`

## 5. 参数校验建议

main 进程是边界入口，所有输入都应视为不可信：

- 校验必填字段、类型、长度、枚举值
- 校验文件路径是否在允许范围内
- 校验任务状态是否允许当前操作
- 对外部命令参数做白名单限制，而非字符串拼接

## 6. 命名建议

推荐命名格式：

- capability：单数或约定俗成领域名，如 `project`、`mixer`、`settings`
- channel：`capability.action`
- preload API：`window.<capability>Api.<method>`

示例映射：

| Channel | preload API |
| :--- | :--- |
| `project.list` | `window.projectApi.list` |
| `project.create` | `window.projectApi.create` |
| `mixer.start` | `window.mixerApi.start` |

## 7. 与其他文档的边界

IPC 规约回答的是：

- 哪些能力通过进程边界暴露
- 如何调用
- 输入输出结构是什么
- 错误和事件如何统一

它不负责：

- 页面布局和组件交互细节 → 页面实现规范负责
- 主进程内部 service / repository 代码实现 → 服务实现规范负责
- 数据库存储表结构 → 数据模型规范负责

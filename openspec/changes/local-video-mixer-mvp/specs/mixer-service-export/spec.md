# mixer-service-export 服务实现规范

## 1. 服务概述

* **服务职责：** 接收导出请求，构建 FFmpeg 拼接命令，管理 FFmpeg 子进程生命周期，解析渲染进度并推送到 Renderer，完成后更新工程状态
* **服务类型：** API 服务（IPC Handler）+ 异步任务（FFmpeg 子进程）
* **业务边界：**
  - 负责：导出前置校验（空槽 / 失效片段检测）、FFmpeg 命令构建、子进程启动与终止、进度解析与推送、导出结果写回工程状态
  - 不负责：工程数据 CRUD（由 mixer-service-project 负责）、文件对话框（由 Renderer 直接调用 dialog IPC）
* **关联实现单元 ID：** `mixer-service-export`

---

## 2. 触发与调度

> 服务类型为 IPC API 服务（Renderer 主动调用），跳过本节中的 CRON / 队列相关内容。
>
> **并发控制：** Main Process 维护以下内存状态：
> - `exportLock: boolean`（初始 `false`）：是否有导出任务进行中
> - `cancelRequested: boolean`（初始 `false`）：是否已发出取消请求，用于区分"用户取消"与"渲染失败"两条路径
> - `activeProcess: ChildProcess | null`（初始 `null`）：当前 FFmpeg 子进程句柄；任务结束后重置为 `null`
>
> `export:start` 被调用时，**先置 `exportLock = true`，再执行后续校验**（原子性保证：校验通过前锁已占用，防止 TOCTOU 竞态）。若 IPC Handler 入口检查到 `exportLock = true` 则立即返回 `ERR_EXPORT_LOCKED`，后续步骤不执行。任务结束（成功 / 失败 / 取消）后三个状态变量统一重置。
>
> **应用启动恢复：** 服务初始化时，将数据库中所有 `status = RENDERING` 的工程重置为 `RENDER_FAILED`（因为应用重启意味着 FFmpeg 进程已中断），防止用户永久无法重新导出。
>
> **单一实例约束：** 同一时刻仅允许一个导出任务运行，不排队等待。

---

## 3. 核心业务逻辑

### 3.1 导出前置校验 (ID: SVC-005)

* **触发条件：** Renderer 调用 `export:start`，入口即置锁，再执行校验
* **前置条件：** 工程 ID 存在；`exportLock` 由入口原子置位

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束 |
|:---:|:---|:---|:---|:---|
| 1 | **原子置锁**：检查并占用 `exportLock` | — | — | 若 `exportLock` 已为 `true`，立即返回 `ERR_EXPORT_LOCKED`；否则**同步**置为 `true`，后续所有步骤在锁内执行 |
| 2 | 查询工程及其所有卡槽和片段 | `project_id` | Project + Slots + Clips | 工程不存在时释放锁并返回 `ERR_NOT_FOUND` |
| 3 | 校验工程状态 | `project.status` | — | `status = RENDERING` 时释放锁并返回 `ERR_PROJECT_LOCKED`（正常情况下不会出现，因锁已保护） |
| 4a | 校验工程至少有 1 个卡槽 | `slots` | — | `slots.length === 0` 时释放锁并返回 `ERR_EMPTY_SLOT` |
| 4b | 校验每个卡槽至少有 1 个片段 | `slots`, `clips` | — | 存在 Slot 下 `clips.length === 0` 时释放锁并返回 `ERR_EMPTY_SLOT`（附带空卡槽 ID 列表） |
| 5 | 校验所有片段路径有效，并确认 `duration_ms` 有效 | `clips[]` | — | 并发 `fs.access` 检测（超时 2s，同 SVC-002）；存在失效路径返回 `ERR_INVALID_CLIPS`；所有片段 `duration_ms` 之和 ≤ 0 时返回 `ERR_INVALID_DURATION`（防进度计算除零） |
| 6 | 校验导出目标路径可写 | `params.output_path` | — | `params.output_path` 为**完整文件路径**（含文件名，由 Renderer 传入）；检测其所在目录的写权限；失败则释放锁并返回 `ERR_OUTPUT_PATH_NOT_WRITABLE` |
| 7 | 所有校验通过，重置 `cancelRequested = false` | — | — | 继续执行 SVC-006，锁保持占用 |

**状态变更：** 无（纯校验，不修改数据库）

**业务规则：**
- BR-01：`exportLock = true` 时**立即拒绝**新的导出请求，不排队
- BR-02：工程至少包含 **1 个卡槽**，且每个卡槽至少包含 **1 个有效片段**，否则拒绝导出
- BR-03：任意片段 `file_path` 不可访问时，拒绝导出并返回失效片段列表
- BR-04：导出目标路径所在目录必须存在且有**写入权限**

**事务边界：** 纯读操作 + 文件系统检测，无事务

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 启动导出（含前置校验） | 创建 | 工程 ID + 导出参数 | 成功确认 / 错误码（含失败详情） | 异步任务，立即返回 |

---

### 3.2 FFmpeg 导出执行 (ID: SVC-006)

* **触发条件：** SVC-005 前置校验全部通过后自动执行
* **前置条件：** `exportLock = false`（即将置为 true）；所有片段路径有效；目标路径可写

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束 |
|:---:|:---|:---|:---|:---|
| 1 | 置 `exportLock = true`，更新 Project.status = `RENDERING` | `project_id` | — | 写入数据库；向 Renderer push `export:status-change { status: 'rendering' }` |
| 2 | 构建 FFmpeg concat 命令 | Slots + Clips（按 order 排序）、ExportParams | FFmpeg 命令字符串 | 按卡槽顺序、片段顺序拼接；使用 concat demuxer（`-f concat -safe 0`）；分辨率使用 `scale` filter；码率使用 `-b:v`；输出格式固定 MP4（`-c:v libx264`） |
| 3 | 生成临时 concat 文件列表（`concat.txt`） | Clips 的 file_path 列表（按卡槽 order、片段 order 排序） | 临时文件路径 | 写入 `{userData}/tmp/concat_{timestamp}.txt`；文件内容为每行 `file 'path'`，路径中单引号转义为 `'\''`，符合 FFmpeg concat demuxer 转义规则 |
| 4 | 启动 FFmpeg 子进程 | FFmpeg 命令 | `activeProcess: ChildProcess` | `spawn(ffmpegBinaryPath, args)`；将句柄存入 `activeProcess`；FFmpeg 路径优先读取 `FFMPEG_PATH` 环境变量，其次使用 `resources/ffmpeg/{platform}/ffmpeg` 内置路径 |
| 5 | 监听 FFmpeg stderr，解析进度 | stderr 文本流 | `percent: number` | 解析 `time=HH:MM:SS.ms` 字段；`percent = min((当前秒数 / 总秒数) × 100, 99)`（总秒数 = Σ `duration_ms` / 1000，已在 SVC-005 步骤 5 保证 > 0）；使用 leading-edge throttle，每 **500ms** 最多推送一次 `export:progress { percent }`；任务结束时无论 throttle 状态均立即推送最终进度 |
| 6a | **[成功路径]** FFmpeg exit 事件，退出码 = 0，且 `cancelRequested = false` | — | 成功 | 删除临时 concat 文件；更新 `Project.status = EXPORTED`；统一重置 `exportLock = false`、`activeProcess = null`、`cancelRequested = false`；push `export:done { outputPath }` |
| 6b | **[失败路径]** FFmpeg exit 事件，退出码 ≠ 0，且 `cancelRequested = false` | stderr 最后 20 行 | 错误摘要 | 删除临时 concat 文件；更新 `Project.status = RENDER_FAILED`；统一重置三个状态变量；push `export:failed { errorMessage }` |
| 6c | **[取消路径]** FFmpeg exit 事件，`cancelRequested = true`（无论退出码） | — | — | 由 SVC-007 取消流程统一处理，本路径不做任何状态操作；`cancelRequested` 标志位确保三条路径互斥 |

**状态变更：**
- 步骤 1：`Project.status`: `DRAFT` / `EXPORTED` / `RENDER_FAILED` → `RENDERING`
- 步骤 6a：`Project.status`: `RENDERING` → `EXPORTED`
- 步骤 6b：`Project.status`: `RENDERING` → `RENDER_FAILED`

**业务规则：**
- BR-05：导出开始前置 `Project.status = RENDERING` 并同步写入数据库，确保应用重启后仍能感知中断状态（重启恢复逻辑见 §2）
- BR-06：FFmpeg 进度通过解析 stderr 中的 `time=` 字段计算，总时长 = Σ `duration_ms` / 1000 秒，此值在 SVC-005 步骤 5 已校验 > 0；`percent` 最大值钳制为 **99%**，100% 仅在退出码 = 0 时设置
- BR-07：`params.output_path` 为 Renderer 传入的**完整文件路径**（含文件名）；若用户未修改，Renderer 默认填入 `{defaultOutputDir}/{project.name}_{yyyyMMddHHmmss}.mp4`；服务层直接使用该路径，不自行拼接文件名
- BR-08：临时 concat 文件在 FFmpeg 进程 exit 事件触发**之后**再删除（等进程完全退出以释放文件锁），成功、失败、取消三条路径均须清理

**事务边界：**
- 步骤 1（状态更新）：单条 SQL UPDATE，原子操作
- 步骤 6a / 6b（状态更新）：单条 SQL UPDATE，原子操作
- FFmpeg 子进程执行为异步操作，与数据库事务无关

**对外能力概要：**

> 此业务逻辑为内部异步执行，无独立对外 IPC 能力；进度和结果通过 `export:progress` / `export:done` / `export:failed` 事件推送给 Renderer。

---

### 3.3 导出取消 (ID: SVC-007)

* **触发条件：** Renderer 调用 `export:cancel`
* **前置条件：** `exportLock = true`（当前有导出任务进行中）

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束 |
|:---:|:---|:---|:---|:---|
| 1 | 校验当前有进行中的导出任务 | — | — | `exportLock = false` 时返回 `ERR_NO_ACTIVE_EXPORT` |
| 2 | 置 `cancelRequested = true` | — | — | 确保 SVC-006 exit handler 走取消路径，不触发失败路径 |
| 3 | 向 FFmpeg 子进程发送终止信号 | `activeProcess` | — | `activeProcess.kill('SIGTERM')`；若 **3s** 内 exit 事件未触发，则发送 `SIGKILL` |
| 4 | **等待 FFmpeg exit 事件**后再清理临时文件 | 临时文件路径 | — | 在 exit 事件回调中执行删除，避免 Windows 平台文件锁问题；忽略 `ENOENT`（文件不存在）错误；`EBUSY` 等其他错误记录日志但不抛出 |
| 5 | 更新 `Project.status = DRAFT` | `project_id` | — | 取消后回到可编辑状态（BR-09） |
| 6 | 统一重置：`exportLock = false`、`activeProcess = null`、`cancelRequested = false` | — | — | 三个状态变量统一重置，确保服务状态干净 |
| 7 | `invoke` 返回成功，同时 push `export:cancelled {}` 到 Renderer | — | — | `invoke` 在步骤 5-6 完成后（DB 已更新）再返回，Renderer 查询状态时已是 `DRAFT` |

**状态变更：**
- `Project.status`: `RENDERING` → `DRAFT`

**业务规则：**
- BR-09：取消导出后工程回到 `DRAFT` 状态（而非 `RENDER_FAILED`），可继续编辑或重新导出
- BR-10：已部分生成的输出文件（如导出到一半）**不自动删除**，由用户自行处理；`export:cancelled` 事件中附带 `{ outputPath }` 说明残留文件位置

**事务边界：**
- 步骤 5（状态更新）：单条 SQL UPDATE，原子操作；在此之后 `invoke` 才返回

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 取消导出 | 更新 | 无（作用于当前活跃任务） | 成功确认 / ERR_NO_ACTIVE_EXPORT | DB 更新完成后返回，Renderer 无需二次查询状态 |

---

## 4. 错误处理策略

| 错误场景 | 错误类型 | 处理策略 | 影响范围 |
|:---|:---|:---|:---|
| 已有导出任务运行中 | 业务异常 | 返回 `ERR_EXPORT_LOCKED`；Renderer 显示提示「导出任务进行中，请等待完成」 | 当前请求被拒绝，进行中任务不受影响 |
| 工程状态为 RENDERING | 业务异常 | 返回 `ERR_PROJECT_LOCKED` | 当前导出请求拒绝 |
| 存在空卡槽 | 业务异常 | 返回 `ERR_EMPTY_SLOT`（含空槽 ID 列表）；Renderer 高亮对应卡槽 | 当前导出请求拒绝 |
| 存在失效片段路径 | 业务异常 | 返回 `ERR_INVALID_CLIPS`（含失效 Clip ID 列表）；Renderer 高亮对应片段 | 当前导出请求拒绝 |
| 目标路径无写入权限 | 业务异常 | 返回 `ERR_OUTPUT_PATH_NOT_WRITABLE`；Renderer 提示更换路径 | 当前导出请求拒绝 |
| FFmpeg 二进制缺失 / 不可执行 | 系统异常 | `spawn` 抛出 `ENOENT`；立即标记 `Project.status = RENDER_FAILED`；push `export:failed { errorMessage: "FFmpeg 不可用，请重新安装应用" }`；统一重置三个状态变量 | 当前导出任务终止 |
| FFmpeg 渲染过程中途退出（退出码 ≠ 0） | 系统异常 | 解析 stderr 最后 **20 行**作为错误摘要；标记 `RENDER_FAILED`；push 失败事件；重置 `exportLock` | 当前导出任务终止，部分输出文件可能残留 |
| 渲染期间素材文件被删除 | 外部依赖异常 | FFmpeg 进程退出码 ≠ 0，按失败路径处理；错误摘要中包含 "No such file or directory" 提示 | 当前导出任务终止 |
| 取消时 FFmpeg 未在 3s 内响应 SIGTERM | 系统异常 | 发送 `SIGKILL` 强制终止；等待 exit 事件后继续取消流程（步骤 4-7） | 强制终止，Windows 可能产生临时文件 EBUSY，记录日志后跳过 |

#### 补偿与回滚

- **可补偿操作：** 导出失败 → 用户修复问题后可重新触发导出（`RENDER_FAILED` → `RENDERING`）；取消导出 → 状态回到 `DRAFT`，可重新导出
- **不可逆操作：** 已写入磁盘的部分输出文件在取消后不自动删除（BR-10）；用户需手动清理

---

## 5. UML 图

```mermaid
sequenceDiagram
    participant Renderer
    participant IPC as IPC Handler
    participant SVC as mixer-service-export
    participant DB as SQLite
    participant FF as FFmpeg 子进程

    Renderer->>IPC: invoke('export:start', { project_id, params })

    Note over SVC: SVC-005: 原子置锁 + 前置校验
    SVC->>SVC: exportLock = true（原子置位，后续校验失败需释放）
    SVC->>DB: 查询 Project + Slots + Clips
    SVC->>SVC: 校验空槽 / 失效路径 / duration / 目标路径权限
    alt 校验失败
        SVC->>SVC: exportLock = false（释放锁）
        IPC-->>Renderer: error(ERR_xxx, details)
    end
    SVC->>SVC: cancelRequested = false

    Note over SVC: SVC-006: 启动导出
    SVC->>DB: UPDATE project.status = RENDERING
    SVC->>SVC: 构建 FFmpeg concat 命令 + 写入临时文件（路径转义）
    SVC->>FF: spawn(ffmpegBinary, args) → activeProcess
    IPC-->>Renderer: invoke 返回成功（任务已启动，锁已占用）

    loop 进度推送（leading throttle 500ms）
        FF-->>SVC: stderr: time=HH:MM:SS
        SVC-->>Renderer: send('export:progress', { percent })
    end

    FF-->>SVC: exit(code)
    Note over SVC: exit handler：cancelRequested 决定路径

    alt cancelRequested = false 且 exit code = 0（成功）
        SVC->>SVC: 删除临时文件
        SVC->>DB: UPDATE project.status = EXPORTED
        SVC->>SVC: 重置 exportLock/activeProcess/cancelRequested
        SVC-->>Renderer: send('export:done', { outputPath })
    else cancelRequested = false 且 exit code ≠ 0（失败）
        SVC->>SVC: 解析 stderr 最后 20 行
        SVC->>SVC: 删除临时文件
        SVC->>DB: UPDATE project.status = RENDER_FAILED
        SVC->>SVC: 重置三个状态变量
        SVC-->>Renderer: send('export:failed', { errorMessage })
    else cancelRequested = true（取消路径，由 SVC-007 处理）
        Note over SVC: exit handler 不做任何操作，SVC-007 负责清理
    end

    opt 用户取消 (SVC-007)
        Renderer->>IPC: invoke('export:cancel')
        SVC->>SVC: cancelRequested = true（先置标志，再发信号）
        SVC->>FF: kill(SIGTERM)
        alt 3s 内未触发 exit
            SVC->>FF: kill(SIGKILL)
        end
        Note over SVC: 等待 exit 事件后执行清理
        SVC->>SVC: 删除临时文件（exit 后，忽略 ENOENT）
        SVC->>DB: UPDATE project.status = DRAFT
        SVC->>SVC: 重置 exportLock/activeProcess/cancelRequested
        IPC-->>Renderer: invoke 返回成功
        SVC-->>Renderer: send('export:cancelled', { outputPath })
    end
```

---

## 6. 变更日志

| 版本 | 日期 | 变更类型 | 变更摘要 | 变更人 |
|:---|:---|:---|:---|:---|
| v1.0.0 | 2026-04-16 | 初始发布 | 完成服务实现规范文档 | — |

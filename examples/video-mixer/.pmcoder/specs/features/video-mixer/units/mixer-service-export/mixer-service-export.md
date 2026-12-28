# mixer-service-export 服务实现规范

## 1. 服务概述

* **服务职责：** 接收导出请求，完成导出前置校验，调用 FFmpeg 把工程按卡槽与片段顺序规整、拼接并渲染为 MP4，推送渲染进度，并把结果写回工程状态
* **服务类型：** 复合型（API 服务接收导出请求 + 异步任务执行渲染 + 应用启动与退出时的恢复处理，运行在主进程）
* **关联实现单元 ID：** `mixer-service-export`
* **关联上游能力：** [`local-video-mixer-mvp:FEAT-2`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)

## 2. 触发、调度与全局容错

| 属性 | 规则与参数 |
|:---|:---|
| 触发与调度 | 导出由调用方按需触发（SVC-005 → SVC-006）；应用启动与退出时各执行一次恢复处理（SVC-007） |
| 并发与互斥锁 | 主进程内存锁 `exportLock`，同一时刻只允许一个导出任务，不排队。锁只在 SVC-005 步骤 1 占用；从占用起，每一条结束路径（SVC-005 的各个校验失败、SVC-006 的「结束处理」、SVC-007 的退出处理）都必须释放，释放动作不受同一路径上其他动作失败的影响 |
| 超时与重试策略 | 片段文件可访问性检测单个文件 **2 秒**内未返回判定为不可访问；渲染不设总时长上限，本版本不支持取消导出（`proposal.md` 1.3）；FFmpeg 以不覆盖已有文件、不读取标准输入的方式运行，避免因等待确认而挂起；渲染失败不自动重试，由用户修复后重新导出 |
| 幂等与补偿原则 | 每次导出生成独立文件，目标文件已存在时拒绝导出，不覆盖历史导出结果（[`local-video-mixer-mvp:FEAT-2/BR-05`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)）；渲染失败时删除已写出的部分输出文件，保证 `RENDER_FAILED` 表示「成品文件未生成」（`proposal.md` 3.1）；临时滤镜脚本文件在每条结束路径上删除，残留文件由 SVC-007 在启动时清理 |

## 3. 核心业务逻辑

**导出参数取值**（SVC-005、SVC-006 使用）：

| 分辨率 `resolution` | 视频码率（系统自动取值） |
|:---|:---|
| `1280x720` | 4000k |
| `1920x1080`（默认） | 8000k |
| `3840x2160` | 20000k |

- 格式固定为 MP4：视频 H.264，帧率 30fps；音频 AAC，码率 192k（[`local-video-mixer-mvp:FEAT-2/BR-07`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)）。
- 素材规格不一致时逐个规整：画面先等比缩放到恰好覆盖目标分辨率，再居中裁切到目标分辨率；帧率统一为 30fps；没有音轨的片段补等长静音，保证音画同步。

### 3.1 导出受理与前置校验 (ID: SVC-005)

* **触发条件：** 用户在编辑页点击导出
* **前置条件：** `projectId` 对应的工程存在；用户已在编辑页确认 `resolution` 与 `outputPath`

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束（含异常分支与上游 FEAT-x/BR-xx 引用） |
|:---:|:---|:---|:---|:---|
| 1 | 检查并占用导出锁 | 无 | 锁占用结果 | `exportLock` 已被占用时立即返回 `ERR_EXPORT_LOCKED`，后续步骤不执行 |
| 2 | 在写事务内读取工程、卡槽、片段，并把工程状态改为渲染中 | `projectId` | `Project`（含改写前的状态 `prevStatus`）、`Slot[]`、`Clip[]`（按卡槽 `order`、片段 `order` 排列） | 工程不存在时释放锁并返回 `ERR_NOT_FOUND`；`status = RENDERING` 时释放锁并返回 `ERR_PROJECT_LOCKED`；其余状态（`DRAFT`、`EXPORTED`、`RENDER_FAILED`）改为 `RENDERING`，此后工程不可编辑、不可删除（[`local-video-mixer-mvp:FEAT-2/BR-03`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)）；写入失败时释放锁并返回 `ERR_DB_WRITE` |
| 3 | 校验卡槽结构 | 步骤 2 输出的 `Slot[]`、`Clip[]` | — | 没有卡槽返回 `ERR_NO_SLOT`（[`local-video-mixer-mvp:FEAT-1/BR-01`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-1管理卡槽工程)）；存在没有片段的卡槽返回 `ERR_EMPTY_SLOT`，附空卡槽 `slotId` 列表（[`local-video-mixer-mvp:FEAT-2/BR-01`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)）；失败时先执行「回退」（见表后），再返回错误 |
| 4 | 并发检测全部片段文件可访问，计算总时长 | 步骤 2 输出的 `Clip.filePath`、`Clip.durationMs` | 工程总时长 `totalMs` | 「可访问」指文件存在、是普通文件且可读；存在不可访问的片段返回 `ERR_INVALID_CLIPS`，附 `{ clipId, slotId }` 列表（[`local-video-mixer-mvp:FEAT-2/BR-02`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)）；`totalMs ≤ 0` 返回 `ERR_INVALID_DURATION`；失败时先「回退」再返回 |
| 5 | 校验导出参数与目标文件 | `resolution`、`outputPath` | — | `resolution` 不在「导出参数取值」表内，或 `outputPath` 扩展名不是 `.mp4`，返回 `ERR_INVALID_PARAMS`；`outputPath` 所在目录既不是配置项 `export.defaultOutputDir`，也不是本次运行中系统文件夹选择对话框返回的目录，返回 `ERR_PATH_NOT_ALLOWED`（比较前两边路径都规范化：统一为运行平台的分隔符、去掉末尾分隔符、解析 `.` 与 `..`）（`proposal.md` 5.7 决策记录 2）；目标文件已存在返回 `ERR_OUTPUT_EXISTS`（[`local-video-mixer-mvp:FEAT-2/BR-05`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)）；以上失败都先「回退」再返回。`outputPath` 的默认文件名由界面按「工程名称 + 时间戳」生成（[`local-video-mixer-mvp:FEAT-2/BR-06`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)） |
| 6 | 校验目标目录可写 | `outputPath` 所在目录 | — | 目录不存在或不可写时：工程状态改为 `RENDER_FAILED`，释放锁，推送「状态变化」与「导出失败」通知（`errorMessage` 写明目录与原因），返回 `ERR_OUTPUT_PATH_NOT_WRITABLE`（`proposal.md` 3.1 异常分支「导出目标路径无写入权限」） |
| 7 | 受理导出 | 步骤 2、4 的输出 | 「已受理」 | 推送「状态变化」通知（`RENDERING`）；把步骤 2 读到的卡槽、片段数据和 `totalMs` 交给 SVC-006，渲染只使用这份数据；锁保持占用 |

**回退**（步骤 3～5 校验失败时，按顺序执行，前一个动作失败不影响后一个）：
1. 把工程状态写回 `prevStatus`；写入失败时记录日志，工程停在 `RENDERING`，由下次启动时的 SVC-007 修正
2. 释放导出锁

**状态变更：**
- 步骤 2：`Project.status` 从 `DRAFT` / `EXPORTED` / `RENDER_FAILED` → `RENDERING`
- 回退：`Project.status` 从 `RENDERING` → `prevStatus`
- 步骤 6 失败：`Project.status` 从 `RENDERING` → `RENDER_FAILED`

**事务边界：**
- 步骤 2 的读取与状态改写在同一写事务中完成，与 `mixer-service-project` 的写事务互斥，保证渲染开始后工程不再被修改
- 回退、步骤 6 的状态写入各为单条更新

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 开始导出 | 创建 | `projectId`, `resolution`, `outputPath` | 已受理；或错误码：`ERR_EMPTY_SLOT` 附 `slotId[]`，`ERR_INVALID_CLIPS` 附 `{ clipId, slotId }[]` | 立即返回，渲染结果通过通知送达 |

### 3.2 渲染执行与结果回写 (ID: SVC-006)

* **触发条件：** SVC-005 步骤 7 受理导出
* **前置条件：** 导出锁已被本任务占用；工程 `status = RENDERING`；已拿到 SVC-005 读取的卡槽、片段数据与 `totalMs`

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束（含异常分支与上游 FEAT-x/BR-xx 引用） |
|:---:|:---|:---|:---|:---|
| 1 | 生成临时滤镜脚本文件 | 按卡槽 `order`、片段 `order` 排列的片段、`resolution` | 临时滤镜脚本文件路径 | 按「导出参数取值」逐个规整每个片段的画面、帧率与音轨，再按顺序拼接；文件写入应用数据目录下的临时目录；写入失败时执行「结束处理（失败）」，`errorMessage` 为「无法写入临时文件」 |
| 2 | 启动 FFmpeg 子进程 | 片段路径、临时滤镜脚本文件、`resolution` 对应码率、`outputPath` | 运行中的渲染进程 | 可执行文件优先使用配置项 `ffmpeg.binaryPath`，未配置时使用应用内置版本（`proposal.md` 附录 C）；以不覆盖已有文件、不读取标准输入的方式启动；启动失败时执行「结束处理（失败）」，`errorMessage` 为「FFmpeg 不可用，请重新安装应用」 |
| 3 | 解析渲染进度并推送 | FFmpeg 错误输出流中的已处理时长 | `percent` | `percent = min(已处理时长 / totalMs × 100, 99)`；每 **500ms** 最多推送一次「渲染进度」通知（`proposal.md` 附录 B）；100% 只在成功时推送 |
| 4 | 进程退出码为 0 | 渲染进程退出事件 | `outputPath` | 执行「结束处理（成功）」 |
| 5 | 进程退出码不为 0：判断失败原因 | 渲染进程退出事件、错误输出最后 20 行、全部片段路径 | `errorMessage` | 重新检测全部片段文件可访问；有不可访问的片段时，`errorMessage` 列出这些素材的路径（`proposal.md` 3.1 异常分支「渲染中途素材文件被移动或删除」，[`local-video-mixer-mvp:FEAT-2`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频) AC-03）；否则以错误输出最后 20 行作为 `errorMessage`；然后执行「结束处理（失败）」 |

**结束处理**（按顺序执行，前一个动作失败不影响后一个）：

| 顺序 | 成功 | 失败 |
|:---:|:---|:---|
| 1 | 删除临时滤镜脚本文件（文件不存在时忽略） | 同左 |
| 2 | — | 删除 `outputPath` 处已写出的部分文件（文件不存在时忽略） |
| 3 | `Project.status` 改为 `EXPORTED`（[`local-video-mixer-mvp:FEAT-2/BR-04`](../../../../../changes/archive/2026-12-28-local-video-mixer-mvp/proposal.md#feat-2导出视频)） | `Project.status` 改为 `RENDER_FAILED` |
| 4 | 释放导出锁 | 同左 |
| 5 | 推送「状态变化」与「导出完成」通知（附 `outputPath`，进度 100%） | 推送「状态变化」与「导出失败」通知（附 `errorMessage`） |

第 1、2、3 步失败时记录日志并继续；第 3 步写入失败时工程停在 `RENDERING`，由下次启动时的 SVC-007 修正。

**状态变更：**
- 成功：`Project.status` 从 `RENDERING` → `EXPORTED`
- 失败：`Project.status` 从 `RENDERING` → `RENDER_FAILED`

**事务边界：**
- 状态写入为单条更新；渲染进程为异步执行，与数据库事务无关
- 导出锁在 SVC-005 步骤 1 占用、临时滤镜脚本文件在本服务步骤 1 创建，两者都只在「结束处理」或 SVC-007 的退出处理中释放和删除

**对外能力概要：**

| 能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注 |
|:---|:---|:---|:---|:---|
| 状态变化通知 | 事件处理 | 无 | `projectId`, `status` | 工程状态每次变化都推送，工程列表页与编辑页都可订阅 |
| 渲染进度通知 | 事件处理 | 无 | `projectId`, `percent` | 每 500ms 最多一次 |
| 导出完成通知 | 事件处理 | 无 | `projectId`, `outputPath` | — |
| 导出失败通知 | 事件处理 | 无 | `projectId`, `errorMessage` | 素材缺失时列出路径 |

### 3.3 启动恢复与退出处理 (ID: SVC-007)

* **触发条件：** 应用启动完成数据库初始化后、创建界面窗口前（启动恢复完成后才创建窗口，保证界面首次读取到的工程状态已修正）；应用退出前
* **前置条件：** 无

**处理流程：**

| 步骤 | 处理内容 | 输入 | 输出 | 校验/约束（含异常分支与上游 FEAT-x/BR-xx 引用） |
|:---:|:---|:---|:---|:---|
| 1 | 启动恢复：修正中断的工程状态 | 全部 `status = RENDERING` 的工程 | 修正后的工程 | 改为 `RENDER_FAILED`：应用刚启动时不可能有渲染在运行，`RENDERING` 只能是上次中断留下的 |
| 2 | 启动恢复：清理临时目录 | 应用数据目录下的临时目录 | — | 删除其中全部临时滤镜脚本文件；删除失败记录日志并继续 |
| 1 | 退出处理：终止正在运行的渲染 | 运行中的渲染进程（没有时跳过本操作） | — | 结束 FFmpeg 子进程，等待其退出，避免留下孤儿进程继续写文件 |
| 2 | 退出处理：按失败执行收尾 | 当前导出任务 | — | 执行 SVC-006 的「结束处理（失败）」，`errorMessage` 为「应用退出，导出已中断」；状态写入未完成时由下次启动的「启动恢复」修正 |

**状态变更：**
- 启动恢复：`Project.status` 从 `RENDERING` → `RENDER_FAILED`
- 退出处理：`Project.status` 从 `RENDERING` → `RENDER_FAILED`

**事务边界：**
- 启动恢复步骤 1 为单条批量更新

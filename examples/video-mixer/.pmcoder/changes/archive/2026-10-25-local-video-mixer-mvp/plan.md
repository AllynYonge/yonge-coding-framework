# MixCut 本地混剪 MVP — 实现任务清单

> 代码库状态：空白项目，需从零搭建
> 技术栈：Electron ^28 · React ^18 · TypeScript ^5 · electron-vite · Zustand ^4 · better-sqlite3 ^9 · Tailwind CSS ^3 · fluent-ffmpeg · electron-store ^8
> 生成时间：2026-04-17

---

## 1. 工程脚手架

> 空白项目必须先完成工程化基础，后续所有组件均依赖此组。

- [x] 1.1 创建 Electron + React + TypeScript 项目骨架（使用 electron-vite 脚手架，安装全部依赖：Zustand ^4、better-sqlite3 ^9、Tailwind CSS ^3、electron-store ^8、fluent-ffmpeg，按 `src/{main,preload,renderer,shared}` + `resources/ffmpeg/` 创建目录结构） → ../../specs/architecture/project/project-arch-spec.md :: "技术栈"
- [x] 1.2 配置代码质量工具链（ESLint + Prettier + lint-staged + husky pre-commit hook，确保提交前自动格式化与 lint 检查）
- [x] 1.3 配置 electron-builder 打包规则（asar 启用、extraResources 覆盖 `resources/ffmpeg/{platform}/`、mac target dmg universal binary x64+arm64、win target nsis） → ../../specs/architecture/project/project-arch-spec.md :: "构建与打包"
- [x] 1.4 建立 FFmpeg 静态二进制目录结构（`resources/ffmpeg/{win32-x64,darwin-x64,darwin-arm64}/`）并编写 README 说明各平台二进制获取来源与放置方式 → ../../specs/architecture/system/system-arch-spec.md :: "FFmpeg 二进制"
- [x] 1.5 配置 Vitest 单元测试框架（集成 electron-vite，添加 `test` 脚本，配置覆盖率报告）

---

## 2. 共享基础 [依赖: 1]

> 被主进程、渲染进程双向依赖的公共产物，必须先于业务模块完成。

- [x] 2.1 创建共享类型定义（`shared/types/`：Project、Slot、Clip、ProjectStatus、SlotStatus、IpcResult\<T\>、IpcError、ExportParams、ExportState、OpenProjectResult、ExportProgressEvent、ExportDoneEvent、ExportFailedEvent、ExportCancelledEvent） → ipc.md :: "结果包装"
- [x] 2.2 创建 IPC channel 常量（`shared/constants/ipc-channels.ts`，格式 `{domain}:{action}`，覆盖 project/export/dialog 全部 16 个 channel） → ../../specs/architecture/project/project-arch-spec.md :: "IPC 通信约定"
- [x] 2.3 实现全局 Toast 通知组件（`renderer/components/Toast/`，支持 success/error/info 三类，被 NewProjectModal、DeleteConfirmModal、ExportSettingsModal 引用显示非内联错误） → units/mixer-view-project-list/spec.md :: "E-NPM-03", units/mixer-view-editor/spec.md :: "E-ESM-05"
- [x] 2.4 实现公共工具函数（`shared/utils/`：路径安全校验 `isPathSafe`（绝对路径检测 + 禁止 `..` 段）、时长格式化 `formatDuration`（duration\_ms → HH:mm:ss）、时间戳格式化 `formatTimestamp`（ms → MM-DD HH:mm）） → ipc.md :: "路径安全校验", units/mixer-view-editor/spec.md :: "ClipItem（ClipItem）", units/mixer-view-project-list/spec.md :: "ProjectCard（ProjectCard）"

---

## 3. 前端 — 工程列表页（Mock IPC）[依赖: 2]

> 使用 Mock 数据先完成页面，后续 Group 8 再替换为真实 IPC。

- [x] 3.1 实现 projectStore（Zustand：projects、isLoading；actions：loadProjects/createProject/deleteProject；初期使用 Mock 数据，接口与真实 IPC 保持一致） → units/mixer-view-project-list/spec.md :: "关键数据流示意"
- [x] 3.2 实现 AppHeader + EmptyState 组件（AppHeader 含「+ 新建工程」按钮触发 `onNewProject`；EmptyState 含图标文案和 E-EMPTY-01 按钮） → units/mixer-view-project-list/spec.md :: "AppHeader（AppHeader）"
- [x] 3.3 实现 ProjectCard + ProjectGrid（骨架屏三列/两列/单列响应式、状态标签五态显示规则、BR-03 RENDERING 禁用删除按钮、工程名称超 20 字符截断 tooltip） → units/mixer-view-project-list/spec.md :: "ProjectCard（ProjectCard）"
- [x] 3.4 实现 NewProjectModal（BR-01：名称 trim 非空前端拦截、NAME_DUPLICATE 内联红色错误提示、isSubmitting 防重复提交、弹窗开启时重置 Local State） → units/mixer-view-project-list/spec.md :: "NewProjectModal（NewProjectModal）"
- [x] 3.5 实现 DeleteConfirmModal（BR-02：二次确认文案含工程名、isDeleting 防重、确认后 projectStore 移除该工程） → units/mixer-view-project-list/spec.md :: "DeleteConfirmModal（DeleteConfirmModal）"
- [x] 3.6 实现 ProjectListPage（组合以上组件，订阅 projectStore 的 projects/isLoading，管理 deleteTarget 局部状态，成功新建后导航至 /editor/:id） → units/mixer-view-project-list/spec.md :: "组件树与状态归属"

---

## 4. 前端 — 工程编辑页（Mock IPC）[依赖: 2]

> 与列表页并行开发，共享 Group 2 基础。

- [x] 4.1 实现 editorStore（Zustand：project、slots（含 clips 和 slotStatus）、exportState；actions：openProject/addSlot/deleteSlot/moveSlot/addClips/deleteClip/moveClip/startExport/cancelExport；预留 export 事件接收方法 setExportProgress/setExportDone/setExportFailed/setExportCancelled） → units/mixer-view-editor/spec.md :: "关键数据流示意"
- [x] 4.2 实现 EditorHeader（导出按钮五态禁用规则 BR-02/03/06：slots.length===0、存在 EMPTY 槽、存在 PARTIAL/ALL\_INVALID 槽、VALIDATING、RENDERING；RENDERING 时隐藏按钮改显示进度文字） → units/mixer-view-editor/spec.md :: "EditorHeader（EditorHeader）"
- [x] 4.3 实现 SlotList + SlotItem + SlotHeader + AddSlotButton（BR-01 RENDERING/VALIDATING 全局禁用、边界位移按钮（index===0/totalSlots-1）禁用、PARTIAL\_INVALID/ALL\_INVALID 失效警告横幅） → units/mixer-view-editor/spec.md :: "SlotList（SlotList）"
- [x] 4.4 实现 ClipList + ClipItem + AddClipButton（BR-01 禁用逻辑、is\_valid=false 显示警告色边框和覆盖层、duration\_ms 调用 formatDuration 格式化、边界移动按钮禁用） → units/mixer-view-editor/spec.md :: "ClipItem（ClipItem）"
- [x] 4.5 实现 ExportSettingsModal（分辨率三选项/码率三选项下拉、路径只读展示+「选择路径」调用 dialog IPC、isStarting 防重、默认 output\_path = `{desktop}/{project.name}_{timestamp}.mp4`、BR-05 每次独立文件） → units/mixer-view-editor/spec.md :: "ExportSettingsModal（ExportSettingsModal）"
- [x] 4.6 实现 ExportProgressModal（四态渲染：queued/rendering 显示进度条 + 「取消导出」、done 显示路径 + 「关闭」、failed 显示错误摘要 + 「关闭」+「重新导出」；BR-06 关闭按钮在 queued/rendering 禁用） → units/mixer-view-editor/spec.md :: "ExportProgressModal（ExportProgressModal）"
- [x] 4.7 实现 EditorPage（从路由参数读取 project\_id、订阅 editorStore、组件挂载时注册导出事件 onProgress/onDone/onFailed/onCancelled、组件卸载时调用对应 offXxx 防止内存泄漏） → ipc.md :: "订阅生命周期", units/mixer-view-editor/spec.md :: "组件树与状态归属"

---

## 5. 数据层 [依赖: 1, 2]

- [x] 5.1 实现 SQLite 客户端与数据库初始化（`db/client.ts`：连接 `{userData}/mixer.db`、WAL 模式、运行 migrations 建立 projects/slots/clips 三表，字段与系统架构规范一致） → ../../specs/architecture/system/system-arch-spec.md :: "本地数据库"
- [x] 5.2 实现 ProjectRepository（list 按 updated\_at 降序、create 含名称唯一性校验并生成 UUID、findById、delete 同事务级联删除 Clip→Slot→Project） → units/mixer-service-project/spec.md :: "工程管理 (ID: SVC-001)"
- [x] 5.3 实现 SlotRepository（add 同事务 SELECT MAX(order)+INSERT+更新 updated\_at、deleteWithReorder 级联删除+order 重排 0,1,2...、moveOrder 同事务交换 order、findByProjectId 按 order 升序） → units/mixer-service-project/spec.md :: "卡槽管理 (ID: SVC-003)"
- [x] 5.4 实现 ClipRepository（addBatch 同事务 SELECT MAX(order)+批量 INSERT+更新 updated\_at、deleteWithReorder、moveOrder、findBySlotIds 按 slot\_id 和 order 升序） → units/mixer-service-project/spec.md :: "片段管理 (ID: SVC-004)"
- [x] 5.5 测试 ProjectRepository（单元测试模式：CRUD 完整流程、名称唯一性约束 NAME\_DUPLICATE、级联删除后无孤立 Slot/Clip、每次写操作后 updated\_at 更新），可调用 <pmcoder-test-runner> 完成
- [x] 5.6 测试 SlotRepository + ClipRepository（单元测试模式：order 连续重排无空洞、边界位置移动返回错误、级联删除剩余记录 order 重新连续、MAX(order) 防并发竞态），可调用 <pmcoder-test-runner> 完成

---

## 6. FFmpeg 层 [依赖: 1, 2]

- [x] 6.1 实现 FFmpeg 命令构建器（`ffmpeg/builder.ts`：按 slot.order + clip.order 排列 clips、生成 `{userData}/tmp/concat_{timestamp}.txt`、每行 `file 'path'` 并对单引号执行 `'\''` 转义、FFmpeg 参数：`-f concat -safe 0`、`-vf scale=WxH`、`-b:v {bitrate}`、`-c:v libx264`） → units/mixer-service-export/spec.md :: "FFmpeg 导出执行 (ID: SVC-006)"
- [x] 6.2 实现 FFmpeg Runner（`ffmpeg/runner.ts`：从 `FFMPEG_PATH` 环境变量或 `resources/ffmpeg/{platform}/ffmpeg` 读取二进制路径、spawn 子进程存入 activeProcess、解析 stderr `time=HH:MM:SS.ms` 计算 percent = min(当前秒/总秒×100, 99)、leading-edge throttle 500ms 推送 export:progress、exit handler 三路径互斥（cancelRequested 标志）、SIGTERM→3s 未 exit→SIGKILL、exit 后清理 concat.txt 忽略 ENOENT） → units/mixer-service-export/spec.md :: "FFmpeg 导出执行 (ID: SVC-006)"
- [x] 6.3 测试 FFmpeg 命令构建器（单元测试模式：concat.txt 内容按 slot+clip 正确排序、路径含单引号时转义正确、多卡槽多片段顺序验证），可调用 <pmcoder-test-runner> 完成

---

## 7. Main Process + IPC 层 [依赖: 5, 6, 2]

- [x] 7.1 实现 dialog IPC handler（`ipc/dialog.ts`：`dialog.openFiles` 默认过滤器 mp4/mov/avi/mkv、用户取消返回 `[]`；`dialog.saveFile` 默认路径 `{Desktop}/{name}_{timestamp}.mp4`、用户取消返回 `""`） → ipc.md :: "dialog.openFiles"
- [x] 7.2 实现 project IPC handler（`ipc/project.ts`：全部 10 个 channel、集成 isPathSafe 对 addClips.file\_paths 和 export.output\_path 的路径安全校验、project.open 并发 fs.access 超时 2s 使用 Promise.race、ffprobe 并发解析 duration\_ms 失败置 0 不阻断） → ipc.md :: "project", units/mixer-service-project/spec.md :: "工程打开与路径校验 (ID: SVC-002)"
- [x] 7.3 实现 export IPC handler（`ipc/export.ts`：export.start 入口同步置 exportLock=true 后执行 SVC-005 前置校验、校验失败释放锁、通过后执行 SVC-006 启动 FFmpeg 并立即返回 invoke；export.cancel 执行 SVC-007；应用启动时将 DB 中所有 RENDERING 工程重置为 RENDER\_FAILED） → ipc.md :: "export.start", units/mixer-service-export/spec.md :: "导出前置校验 (ID: SVC-005)"
- [x] 7.4 实现 Preload script（`preload/index.ts`：contextBridge 暴露 window.projectApi/exportApi/dialogApi；dir 参数枚举白名单 \['up','down'\]、name 长度限制 ≤ 200 字符等输入校验；export 事件暴露 onProgress/offProgress、onDone/offDone、onFailed/offFailed、onCancelled/offCancelled 配对方法；不暴露原始 ipcRenderer） → ipc.md :: "Preload 暴露策略"
- [x] 7.5 实现 Main Process 入口（`main/index.ts`：创建 BrowserWindow 并禁用 nodeIntegration、注册全部 IPC handler、app ready 后调用 export 服务启动恢复方法、应用配置读取 electron-store） → ../../specs/architecture/system/system-arch-spec.md :: "安全原则"

---

## 8. 集成 [依赖: 3, 4, 7]

- [x] 8.1 配置应用路由（React Router：`/` → ProjectListPage、`/editor/:id` → EditorPage，含路由守卫处理无效 project\_id 跳回首页）
- [x] 8.2 集成 projectStore 与真实 IPC（将 Mock 调用替换为 `window.projectApi.list/create/delete`，接口签名不变，IpcResult 错误处理映射到 Toast）
- [x] 8.3 集成 editorStore 与真实 IPC（将 Mock 替换为 `window.projectApi.*` 和 `window.exportApi.*`；确认 EditorPage 挂载时注册 onProgress/onDone/onFailed/onCancelled 并在卸载时调用 offXxx；verfy exportState 由事件驱动正确切换） → ipc.md :: "订阅生命周期"
- [ ] 8.4 验证全链路功能（在 Electron 中运行完整流程：创建工程 → 进入编辑 → 添加卡槽和片段 → 启动导出 → 观察进度弹窗 → 验证导出成功路径和取消路径；确认 RENDERING 中重启后状态重置为 RENDER\_FAILED）
- [ ] 8.5 验证平台约束（macOS/Windows 双平台：文件路径分隔符 path.join、FFmpeg 二进制自动选择、concat.txt EBUSY 处理记录日志不抛出、系统对话框原生风格） → ../../specs/architecture/system/system-arch-spec.md :: "跨平台策略"

---

## 9. 测试 [依赖: 7]

- [x] 9.1 测试 project IPC handler（单元测试模式：NAME\_EMPTY/NAME\_DUPLICATE 拒绝创建、PROJECT\_LOCKED 对所有写操作生效、BOUNDARY 边界移动不执行 order 交换、UNSAFE\_PATH 路径安全拦截、DB\_WRITE\_FAILED 返回 retryable=true），可调用 <pmcoder-test-runner> 完成 → ipc.md :: "参数校验"
- [x] 9.2 测试 export IPC handler（单元测试模式：两次快速 start 第二次返回 EXPORT\_LOCKED、EMPTY\_SLOT/INVALID\_CLIPS/INVALID\_DURATION/OUTPUT\_PATH\_NOT\_WRITABLE 前置校验各自触发、取消时 export.failed 不触发且 export.cancelled 仅推送一次、重启恢复不触发任何 IPC 事件），可调用 <pmcoder-test-runner> 完成 → ipc.md :: "测试关注点"
- [x] 9.3 测试 Preload contextBridge 映射一致性（单元测试模式：逐一验证所有 preload API 方法与对应 channel 的 payload 字段签名一致，dir 枚举白名单有效过滤非法值），可调用 <pmcoder-test-runner> 完成 → ipc.md :: "Preload 暴露策略"
- [x] 9.4 测试导出事件生命周期（单元测试模式：export.done/failed/cancelled 终态各仅推送一次；offXxx 调用后后续事件不再送达；export.progress throttle 500ms 符合 leading-edge 语义），可调用 <pmcoder-test-runner> 完成 → ipc.md :: "去重要求"

---

## 10. 页面交互人工验证 [依赖: 3, 4]

- [ ] 10.1 验证工程列表页交互流程（启动 dev server，逐项人工检查：列表渲染与骨架屏、新建弹窗名称校验与重名拦截、删除二次确认、RENDERING 状态删除禁用、空状态展示）
- [ ] 10.2 验证工程编辑页交互流程（卡槽增删顺序、片段增删排序、边界按钮禁用、导出弹窗参数设置与路径选择、Mock 导出状态切换检验四态 UI 渲染）

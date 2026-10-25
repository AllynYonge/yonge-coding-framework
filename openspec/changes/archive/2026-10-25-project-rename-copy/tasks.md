# 工程重命名与复制 实现计划
**目标：** 在工程列表页实现重命名工程（CAP-1）与复制工程（CAP-2）：页面交互、`project.rename` 与 `project.copy` 两个 IPC 接口，以及对应的数据层读写
**范围边界：** 包含工程列表页的重命名弹窗、工程块上的重命名与复制按钮、两个 IPC channel 及 preload 暴露、`ProjectRepository` 的重命名与复制方法、对应测试与全链路验证、页面设计还原；不包含编辑页入口、批量操作、自定义副本名称、撤销、素材文件复制，不新增表、字段、索引
**输入依据：** `proposal.md`、`specs/mixer-view-project-list/spec.md`（含 `prototype.html`）、`specs/mixer-service-project/spec.md`、`data-model.md`、`ipc.md`、`testcase.md`；基准 `../../specs/features/video-mixer/ipc.md`、`../../specs/architecture/project/project-arch-spec.md`、`../archive/2026-10-25-local-video-mixer-mvp/tasks.md`
**代码库上下文：** 本仓库是 OpenSpec 规范仓库，不含混剪客户端源码，无法探测实际目录与约定。技术栈与目录取自归档 MVP 的 `tasks.md` 与项目架构规范：Electron ^28、React ^18、TypeScript ^5、Zustand ^4、better-sqlite3 ^9、Tailwind CSS ^3、Vitest；源码按 `src/{main,preload,renderer,shared}` 分层，仓库层位于 `src/main/db/repositories/`，IPC handler 位于 `src/main/ipc/`；页面视觉遵循页面规范上游依据中的 `design-styles/edit-suite/style-spec.md`。所有文件路径需在实施时对照真实代码库核对
**分组策略：** 沿技术层接缝切割并前端优先：共享基础 → 组件 → 页面 → 数据层 → 主进程与 IPC → 页面设计还原。页面规范规定全部后端调用由 `ProjectListPage` 执行、`projectStore` 只保存 `projects`，因此不设 store 任务；页面任务用 mock 的 `window.projectApi` 独立验证。数据层只依赖共享基础，可与组件、页面组并行
**风险/假设：**
- 假设：源码路径、文件名取自归档 MVP 清单推定，实施前核对
- 假设：现有代码的 channel 常量与错误码命名可能与归档 `ipc.md` 不一致（MVP 清单写作 `{domain}:{action}`、`NAME_DUPLICATE`，`ipc.md` 为 `capability.action`、`ERR_NAME_DUPLICATE`），以 `ipc.md` 为准，任务 1.1 先核对现有常量
- 假设：`ProjectSummary` 类型与 `slotDurationsMs` 在现有代码中可能已存在，任务 1.2 已存在则复用
- 风险：渲染进程组件测试依赖 jsdom 与 Testing Library，MVP 只配置了 Vitest，任务 1.3 补齐

## 文件结构/影响面

| 类别 | 文件路径 | 职责说明 |
|------|----------|----------|
| 新增 | `src/renderer/components/RenameProjectModal/RenameProjectModal.tsx` | 重命名工程弹窗 |
| 修改 | `src/shared/constants/ipc-channels.ts` | 新增 `project.rename`、`project.copy` channel 常量 |
| 修改 | `src/shared/types/project.ts` | `rename`、`copy` 的类型签名与 `ProjectSummary` |
| 修改 | `package.json`, `vitest.config.ts` | 渲染进程组件测试环境 |
| 修改 | `src/renderer/components/ProjectCard/ProjectCard.tsx` | 重命名、复制按钮与显示规则 |
| 修改 | `src/renderer/components/ProjectGrid/ProjectGrid.tsx` | 透传新增属性与事件 |
| 修改 | `src/renderer/pages/ProjectListPage.tsx` | 重命名与复制的状态、调用与结果处理 |
| 修改 | `src/main/db/repositories/project.ts` | `rename`、`copy` 方法 |
| 修改 | `src/main/ipc/project.ts` | `project.rename`、`project.copy` handler |
| 修改 | `src/preload/index.ts` | `window.projectApi.rename`、`copy` 白名单转发 |
| 测试 | `src/renderer/components/RenameProjectModal/RenameProjectModal.test.tsx` | 弹窗状态与键盘、输入法行为 |
| 测试 | `src/renderer/components/ProjectCard/ProjectCard.rename-copy.test.tsx` | 按钮显示与启用状态 |
| 测试 | `src/renderer/pages/ProjectListPage.rename.test.tsx` | 重命名流程与异常 |
| 测试 | `src/renderer/pages/ProjectListPage.copy.test.tsx` | 复制流程与异常 |
| 测试 | `src/main/db/repositories/project.rename.test.ts` | 重命名数据层行为与边界 |
| 测试 | `src/main/db/repositories/project.copy.test.ts` | 复制数据层行为、边界与回滚 |
| 测试 | `src/main/ipc/project.rename-copy.test.ts` | 两个 channel 的契约与错误码 |
| 测试 | `src/preload/index.rename-copy.test.ts` | preload 白名单转发 |
| 验证入口 | `npx vitest run <测试文件>` | 运行单个测试文件 |
| 验证入口 | `npm run dev` | 启动应用做全链路验证 |

## 1. 共享基础

涉及文件：`src/shared/constants/ipc-channels.ts`, `src/shared/types/project.ts`, `package.json`, `vitest.config.ts`
完成标志：两个新 channel 常量与 `rename`、`copy` 类型签名可被主进程、preload、渲染进程引用；渲染进程组件测试可以运行

- [ ] 1.1 添加 `project.rename`、`project.copy` 两个 IPC channel 常量（沿用现有常量文件的命名风格，与 `ipc.md` 的 `capability.action` 命名保持一致；先核对现有常量与 `ipc.md` 是否一致）
  文件：`src/shared/constants/ipc-channels.ts`
  依赖：无（可并行）
  引用：ipc.md :: "Channel 总览表"
- [ ] 1.2 添加 `rename(projectId, name)`、`copy(projectId)` 的类型签名（分别返回 `IpcResult<Project>`、`IpcResult<ProjectSummary>`；`ProjectSummary` 为 `Project` 加 `slotDurationsMs: number[]`，已存在则复用；`window.projectApi` 的全局类型声明在其现有位置补充）
  文件：`src/shared/types/project.ts`
  依赖：无（可并行）
  引用：ipc.md :: "project.rename", ipc.md :: "project.copy"
- [ ] 1.3 配置渲染进程组件测试环境（现有 Vitest 配置缺少时补充 `jsdom` 环境、`@testing-library/react`、`@testing-library/user-event`；已具备则只确认配置可用）
  文件：`package.json`, `vitest.config.ts`
  依赖：无（可并行）
  引用：testcase.md :: "TC-001.FT.3"
  验证：运行 `npx vitest run`，预期现有测试全部通过；失败时检查 `environment` 配置与测试依赖版本

## 2. 工程列表页组件 (mixer-view-project-list) [依赖: 1]

涉及文件：`src/renderer/components/RenameProjectModal/RenameProjectModal.tsx`, `src/renderer/components/ProjectCard/ProjectCard.tsx`, `src/renderer/components/ProjectGrid/ProjectGrid.tsx`
完成标志：`RenameProjectModal` 与带重命名、复制按钮的 `ProjectCard` 在组件测试中符合规范的状态矩阵

- [ ] 2.1 实现 RenameProjectModal（标题固定「重命名工程」；输入框预填 `project.name` 并全选聚焦；`renameError` 不为空时输入框 `aria-invalid="true"` 并在下方显示该文案；`isRenaming = true` 时输入框、「取消」禁用，「重命名」禁用且文案为「重命名中…」；回车触发确认，弹窗内 `Esc` 与「取消」触发取消；输入法组字期间回车与 `Esc` 交给输入法；失去焦点不触发任何操作；每次打开重置局部 `name`；Emits：`nameInput()`、`confirm(name)`、`cancel()`；对外提供 `focusInput(selectAll)`）
  文件：`src/renderer/components/RenameProjectModal/RenameProjectModal.tsx`
  依赖：无（可并行）
  引用：specs/mixer-view-project-list/spec.md :: "RenameProjectModal.title", specs/mixer-view-project-list/spec.md :: "RenameProjectModal.nameInput", specs/mixer-view-project-list/spec.md :: "RenameProjectModal.nameError", specs/mixer-view-project-list/spec.md :: "RenameProjectModal.cancel", specs/mixer-view-project-list/spec.md :: "RenameProjectModal.confirm", specs/mixer-view-project-list/prototype.html :: "PAGE-001-002@default", specs/mixer-view-project-list/prototype.html :: "PAGE-001-002@name-duplicate"
- [ ] 2.2 实现 ProjectCard 的重命名、复制图标按钮与 ProjectGrid 的属性、事件透传（按钮与工程块按钮并列，不嵌套；只在工程块悬停或内部有焦点时显示，隐藏时只做视觉隐藏，保持可用 Tab 聚焦；重命名按钮在 `status = RENDERING` 时禁用，悬停提示「渲染中的工程不能重命名」挂在按钮外层元素上；复制按钮只在 `isCopying = true` 时禁用，任何 `status` 都可点击；Props 增加 `isSubmitting`、`isCopying`，Emits 增加 `requestRename(project)`、`copy(projectId)`；对外提供 `focusRename()`）
  文件：`src/renderer/components/ProjectCard/ProjectCard.tsx`, `src/renderer/components/ProjectGrid/ProjectGrid.tsx`
  依赖：无（可并行）
  引用：specs/mixer-view-project-list/spec.md :: "ProjectCard.rename", specs/mixer-view-project-list/spec.md :: "ProjectCard.copy", specs/mixer-view-project-list/spec.md :: "焦点控制", specs/mixer-view-project-list/prototype.html :: "PAGE-001@loaded", specs/mixer-view-project-list/prototype.html :: "PAGE-001@rendering-locked"
- [ ] 2.3 测试 RenameProjectModal（单元测试模式：初始状态与每次打开重置 TC-ST.6、名称出错状态及输入后清除 TC-ST.7、提交中状态 TC-ST.8、回车确认 / `Esc` 取消 / 输入法组字 / 失去焦点 TC-001.FT.3；输入法组字用 `compositionstart`、`compositionupdate`、`compositionend` 事件模拟）
  文件：`src/renderer/components/RenameProjectModal/RenameProjectModal.test.tsx`
  依赖：2.1
  引用：testcase.md :: "TC-ST.6", testcase.md :: "TC-ST.7", testcase.md :: "TC-ST.8", testcase.md :: "TC-001.FT.3"
  技能：pmcoder-test-runner
  验证：运行 `npx vitest run src/renderer/components/RenameProjectModal/RenameProjectModal.test.tsx`，预期所有相关断言通过；失败时检查输入法事件模拟、焦点与 `aria-invalid` 断言、禁用状态断言
- [ ] 2.4 测试 ProjectCard 重命名与复制按钮（单元测试模式：悬停、焦点显示与隐藏、隐藏时可 Tab 聚焦 TC-ST.1；按 `status` 启用或禁用重命名及禁用提示，含 `status` 属性由 `RENDERING` 变为 `EXPORTED` 后按钮恢复可点击 TC-ST.2；按 `isCopying` 启用或禁用复制 TC-ST.3）
  文件：`src/renderer/components/ProjectCard/ProjectCard.rename-copy.test.tsx`
  依赖：2.2
  引用：testcase.md :: "TC-ST.1", testcase.md :: "TC-ST.2", testcase.md :: "TC-ST.3"
  技能：pmcoder-test-runner
  验证：运行 `npx vitest run src/renderer/components/ProjectCard/ProjectCard.rename-copy.test.tsx`，预期所有相关断言通过；失败时检查悬停与焦点样式断言、按钮与工程块按钮的兄弟结构、提示挂载元素

## 3. 工程列表页 (mixer-view-project-list) [依赖: 1, 2]

涉及文件：`src/renderer/pages/ProjectListPage.tsx`
完成标志：在 mock 的 `window.projectApi` 下，重命名与复制的成功、失败路径与状态栏反馈、焦点移动符合页面规范

- [ ] 3.1 实现 ProjectListPage 的重命名与复制（局部状态 `renameTarget`、`renameError`、`isRenaming`、`isCopying`；E-CARD-03 设置 `renameTarget` 打开弹窗；E-RPM-01 在 `renameError` 不为空时清空；E-RPM-02 关闭弹窗并让焦点回到该工程块的重命名按钮；E-RPM-03 先在名称去除首尾空白后为空时设 `renameError` 为「工程名称不能为空」且不调用后端，否则先设 `isRenaming = true` 再调用 `window.projectApi.rename`，成功时更新 `projects` 并按 `updatedAt` 倒序重排、关闭弹窗、返回的 `updatedAt` 与 `renameTarget.updatedAt` 不同才设成功「已重命名为「{name}」」、焦点移到该工程块，失败时按 `ERR_NAME_DUPLICATE`、`ERR_NAME_EMPTY`、`ERR_PROJECT_LOCKED`、`ERR_NOT_FOUND`、其他错误分别处理；E-CARD-04 先设 `isCopying = true` 再调用 `window.projectApi.copy`，成功时把副本插入 `projects` 最前并设成功「已复制工程「{副本名称}」」，`ERR_NOT_FOUND` 时移除该工程并提示「工程已不存在」，其他错误提示「复制工程失败，请重试」；进入页面时重置 `renameTarget`、`isRenaming`、`isCopying`；打开重命名弹窗时重置 `isRenaming`、`renameError` 并让焦点移到输入框全选；新增调用沿用 `sessionId` 过期结果丢弃规则）
  文件：`src/renderer/pages/ProjectListPage.tsx`
  依赖：无（可并行）
  引用：specs/mixer-view-project-list/spec.md :: "E-CARD-03", specs/mixer-view-project-list/spec.md :: "E-CARD-04", specs/mixer-view-project-list/spec.md :: "E-RPM-01", specs/mixer-view-project-list/spec.md :: "E-RPM-02", specs/mixer-view-project-list/spec.md :: "E-RPM-03", specs/mixer-view-project-list/spec.md :: "进入页面（含从编辑页返回）", specs/mixer-view-project-list/spec.md :: "重命名工程弹窗打开时", specs/mixer-view-project-list/spec.md :: "焦点控制"
- [ ] 3.2 测试 ProjectListPage 重命名流程（E2E 测试模式：mock `window.projectApi.rename`；改名成功后排序、状态栏与焦点 TC-001.FT.1 步骤 1～3、取消重命名 TC-001.FT.4、名称未修改 TC-001.FT.5、名称为空 TC-001.ET.1、重名 TC-001.ET.2、渲染中 TC-001.ET.3、工程已不存在 TC-001.ET.4、写入失败 TC-001.ET.5）
  文件：`src/renderer/pages/ProjectListPage.rename.test.tsx`
  依赖：3.1
  引用：specs/mixer-view-project-list/spec.md :: "E-RPM-03", testcase.md :: "TC-001.FT.1", testcase.md :: "TC-001.FT.4", testcase.md :: "TC-001.FT.5", testcase.md :: "TC-001.ET.1", testcase.md :: "TC-001.ET.2", testcase.md :: "TC-001.ET.3", testcase.md :: "TC-001.ET.4", testcase.md :: "TC-001.ET.5"
  技能：pmcoder-test-runner
  验证：运行 `npx vitest run src/renderer/pages/ProjectListPage.rename.test.tsx`，预期所有相关断言通过；失败时检查 `window.projectApi` mock 的返回值与错误码、`updatedAt` 比较、焦点断言
- [ ] 3.3 测试 ProjectListPage 复制流程（E2E 测试模式：mock `window.projectApi.copy`；复制成功后副本位置与状态栏 TC-002.FT.1 步骤 1～2、TC-002.FT.2 的状态栏文案、渲染中的工程可复制 TC-002.FT.4 步骤 1、工程已不存在 TC-002.ET.1、写入失败后列表不变 TC-002.ET.2、复制进行中重复触发 TC-002.ET.3、复制成功反馈 TC-ST.4）
  文件：`src/renderer/pages/ProjectListPage.copy.test.tsx`
  依赖：3.1
  引用：specs/mixer-view-project-list/spec.md :: "E-CARD-04", testcase.md :: "TC-002.FT.1", testcase.md :: "TC-002.FT.2", testcase.md :: "TC-002.FT.4", testcase.md :: "TC-002.ET.1", testcase.md :: "TC-002.ET.2", testcase.md :: "TC-002.ET.3", testcase.md :: "TC-ST.4"
  技能：pmcoder-test-runner
  验证：运行 `npx vitest run src/renderer/pages/ProjectListPage.copy.test.tsx`，预期所有相关断言通过；失败时检查挂起中的 mock 调用、`isCopying` 对全部复制按钮的影响、状态栏文案中的副本名称

## 4. 数据层 (mixer-service-project) [依赖: 1]

涉及文件：`src/main/db/repositories/project.ts`
完成标志：`ProjectRepository.rename` 与 `ProjectRepository.copy` 在内存 SQLite 下通过全部数据层用例，复制失败时不留任何副本记录

- [ ] 4.1 实现 ProjectRepository.rename（写事务内依次执行：规整名称，为空返回 `ERR_NAME_EMPTY`；读取工程，不存在返回 `ERR_NOT_FOUND`，`status = RENDERING` 返回 `ERR_PROJECT_LOCKED`；规整后与当前名称完全相同（区分大小写）时直接返回当前工程，不写入、不更新 `updated_at`；与其他工程重名（区分大小写）返回 `ERR_NAME_DUPLICATE`；只更新 `name` 与 `updated_at`，`status`、卡槽、片段不变；写入失败回滚并返回 `ERR_DB_WRITE`）
  文件：`src/main/db/repositories/project.ts`
  依赖：无（可并行）
  引用：specs/mixer-service-project/spec.md :: "重命名工程 (ID: SVC-008)", specs/mixer-service-project/spec.md :: "并发与互斥锁", data-model.md :: "uk_projects_name"
- [ ] 4.2 实现 ProjectRepository.copy（单个写事务内依次执行：读取源工程及其全部卡槽、片段，不存在返回 `ERR_NOT_FOUND`，不限制源工程 `status`；生成副本名称「{源工程名称} 副本」，已被占用时序号从 2 递增，取第一个未被占用的名称；写入副本工程（新 `id`，`status = DRAFT`，`created_at`、`updated_at` 取当前时间）；写入副本卡槽（新 `id`，复制 `order`、`name`）；写入副本片段（新 `id`，复制 `order`、`file_path`、`file_name`、`duration_ms`，不检测文件、不复制素材文件）；提交；其余读写或提交失败整体回滚并返回 `ERR_DB_WRITE`；汇总副本的 `slotDurationsMs`，规则与获取工程列表一致）
  文件：`src/main/db/repositories/project.ts`
  依赖：4.1
  引用：specs/mixer-service-project/spec.md :: "复制工程 (ID: SVC-009)", data-model.md :: "业务约束", data-model.md :: "运行时派生字段"
- [ ] 4.3 测试 ProjectRepository.rename（单元测试模式，内存 SQLite：名称空白规整、唯一性与大小写边界 TC-BT.1、已导出与渲染失败的工程状态不变 TC-001.FT.2、名称未修改时不写入 TC-001.FT.5、空名称与重名后数据不变 TC-001.ET.1 与 TC-001.ET.2、写入失败回滚 TC-001.ET.5）
  文件：`src/main/db/repositories/project.rename.test.ts`
  依赖：4.1
  引用：testcase.md :: "TC-BT.1", testcase.md :: "TC-001.FT.2", testcase.md :: "TC-001.FT.5", testcase.md :: "TC-001.ET.1", testcase.md :: "TC-001.ET.2", testcase.md :: "TC-001.ET.5"
  技能：pmcoder-test-runner
  验证：运行 `npx vitest run src/main/db/repositories/project.rename.test.ts`，预期所有相关断言通过；失败时检查内存数据库初始化、`updated_at` 断言、写入失败的注入点
- [ ] 4.4 测试 ProjectRepository.copy（单元测试模式，内存 SQLite：副本名称序号取值 TC-BT.2、卡槽数与片段数及时长汇总边界 TC-BT.3、完整复制与源工程不变 TC-002.FT.1、复制已导出与渲染失败的工程 TC-002.FT.3、删除副本只影响自身 TC-002.FT.5、含失效路径的片段同样复制 TC-002.FT.6、任一步写入失败整体回滚 TC-002.ET.2）
  文件：`src/main/db/repositories/project.copy.test.ts`
  依赖：4.2
  引用：testcase.md :: "TC-BT.2", testcase.md :: "TC-BT.3", testcase.md :: "TC-002.FT.1", testcase.md :: "TC-002.FT.3", testcase.md :: "TC-002.FT.5", testcase.md :: "TC-002.FT.6", testcase.md :: "TC-002.ET.2"
  技能：pmcoder-test-runner
  验证：运行 `npx vitest run src/main/db/repositories/project.copy.test.ts`，预期所有相关断言通过；失败时检查三张表行数断言、新 `id` 断言、失败注入点（第 2 个卡槽、第 4 个片段、提交）

## 5. 主进程与 IPC [依赖: 1, 3, 4]

涉及文件：`src/main/ipc/project.ts`, `src/preload/index.ts`
完成标志：渲染进程通过 `window.projectApi.rename`、`copy` 调用主进程，错误码与规约一致，成功后不推送 `project.statusChanged`

- [ ] 5.1 实现 project.rename、project.copy 的 IPC handler（入口校验参数类型，失败返回 `ERR_INVALID_PARAMS`；调用 `ProjectRepository.rename`、`copy`；所有错误路径以 `{ ok: false, error: { code, message, retryable } }` 返回，`ERR_DB_WRITE` 的 `retryable` 为 `true`，其余为 `false`；`project.copy` 只接收 `projectId`，对 `RENDERING` 工程同样执行；两个 channel 成功后都不推送 `project.statusChanged`）
  文件：`src/main/ipc/project.ts`
  依赖：无（可并行）
  引用：ipc.md :: "project.rename", ipc.md :: "project.copy", ipc.md :: "错误码变化", ipc.md :: "安全与校验要求"
- [ ] 5.2 实现 preload 的 rename、copy 暴露（`rename(projectId, name)` 只转发 `projectId`、`name`；`copy(projectId)` 只转发 `projectId`，丢弃多余参数；不暴露原始 `ipcRenderer`）
  文件：`src/preload/index.ts`
  依赖：无（可并行）
  引用：ipc.md :: "preload 暴露策略"
- [ ] 5.3 测试 project.rename、project.copy 的 IPC handler（API 集成测试模式，内存 SQLite，`webContents.send` 打桩：重命名正常流程 TC-IT.1 步骤 1～3 与 5、参数校验与错误码返回顺序 TC-IT.2、并发同名 TC-IT.3、复制正常流程 TC-IT.4 步骤 1～3 与 5、错误码与回滚 TC-IT.5、渲染中源工程与并发复制 TC-IT.6；同一进程内的并发用两次同时发起的调用模拟，断言一成功一 `ERR_NAME_DUPLICATE`）
  文件：`src/main/ipc/project.rename-copy.test.ts`
  依赖：5.1
  引用：ipc.md :: "测试关注点", testcase.md :: "TC-IT.1", testcase.md :: "TC-IT.2", testcase.md :: "TC-IT.3", testcase.md :: "TC-IT.4", testcase.md :: "TC-IT.5", testcase.md :: "TC-IT.6"
  技能：pmcoder-test-runner
  验证：运行 `npx vitest run src/main/ipc/project.rename-copy.test.ts`，预期所有相关断言通过；失败时检查错误码返回顺序、`retryable` 取值、`webContents.send` 调用记录、并发调用的先后提交
- [ ] 5.4 测试 preload 的 rename、copy 映射（单元测试模式：只暴露白名单方法、没有原始 `ipcRenderer`，`rename` 与 `copy` 的载荷字段与规约一致，多余参数被丢弃，对应 TC-IT.1 步骤 4 与 TC-IT.4 步骤 4）
  文件：`src/preload/index.rename-copy.test.ts`
  依赖：5.2
  引用：ipc.md :: "preload 暴露策略", testcase.md :: "TC-IT.1", testcase.md :: "TC-IT.4"
  技能：pmcoder-test-runner
  验证：运行 `npx vitest run src/preload/index.rename-copy.test.ts`，预期所有相关断言通过；失败时检查 `contextBridge` 打桩、`ipcRenderer.invoke` 的入参断言
- [ ] 5.5 验证重命名与复制全链路（在 Electron 中运行完整流程，覆盖渲染进程、preload、主进程与数据库）
  文件：`src/renderer/pages/ProjectListPage.tsx`, `src/main/ipc/project.ts`, `src/preload/index.ts`
  依赖：5.3, 5.4
  引用：testcase.md :: "TC-001.FT.1", testcase.md :: "TC-001.FT.2", testcase.md :: "TC-002.FT.1", testcase.md :: "TC-002.FT.4", testcase.md :: "TC-002.FT.5", testcase.md :: "TC-002.FT.6", testcase.md :: "TC-ST.5"
  验证：运行 `npm run dev` 启动应用，准备含 `DRAFT`、`EXPORTED`、`RENDERING` 工程各 1 个且含卡槽与片段的数据，依次执行：① 重命名 `DRAFT` 工程后退出并重启应用，列表第 1 位仍为新名称，用 `sqlite3` 查询 `projects` 表，`name` 已更新，`status` 与该工程的 `slots`、`clips` 行数不变（TC-001.FT.1）；② 重命名 `EXPORTED` 工程，成品文件名与内容不变（TC-001.FT.2）；③ 复制含 3 个卡槽 6 个片段的工程，`projects` 增加 1 行、`slots` 增加 3 行、`clips` 增加 6 行，副本状态为 `DRAFT`，素材目录没有新增文件，打开副本后卡槽与片段与源工程一致，源工程字段不变（TC-002.FT.1）；④ 复制 `RENDERING` 工程成功，导出继续并正常结束（TC-002.FT.4）；⑤ 删除副本后源工程的卡槽、片段与素材文件完整（TC-002.FT.5）；⑥ 复制含路径失效片段的工程，副本打开时该片段标记失效（TC-002.FT.6）；⑦ 打开删除确认弹窗时，下层工程块的重命名、复制、删除按钮仍显示（TC-ST.5）；预期全部符合；失败时检查 preload 暴露、handler 注册、渲染进程调用的 channel 名、`ipc.md` 与现有错误码常量是否一致

## 6. 页面设计还原 [依赖: 2, 3]

涉及文件：`src/renderer/components/RenameProjectModal/RenameProjectModal.tsx`, `src/renderer/components/ProjectCard/ProjectCard.tsx`, `src/renderer/pages/ProjectListPage.tsx`
完成标志：每个页面在每个画面对应的状态下，与原型内容区域看不出差别

- [ ] 6.1 还原工程列表页页面设计
  文件：`src/renderer/components/RenameProjectModal/RenameProjectModal.tsx`, `src/renderer/components/ProjectCard/ProjectCard.tsx`, `src/renderer/pages/ProjectListPage.tsx`
  依赖：无（可并行）
  引用：specs/mixer-view-project-list/prototype.html :: "PAGE-001@loaded", specs/mixer-view-project-list/prototype.html :: "PAGE-001@copied", specs/mixer-view-project-list/prototype.html :: "PAGE-001@rendering-locked", specs/mixer-view-project-list/prototype.html :: "PAGE-001-001@default", specs/mixer-view-project-list/prototype.html :: "PAGE-001-002@default", specs/mixer-view-project-list/prototype.html :: "PAGE-001-002@name-duplicate"
  验证：启动开发服务器，分别在 1920、1440、1280 宽度下打开页面，切换到每个画面对应的状态，与原型中同一画面的 `.vw-screen` 内容区域截图对比；预期布局、间距、颜色、字体、字号、圆角、阴影、图标、控件形态与画面一致；失败时检查页面是否使用了原型同一视觉依据中的主题类及容器查询断点

## 待确认问题/阻塞项

- `[assumption]` 源码路径与文件名取自归档 MVP 清单与项目架构规范，本仓库无客户端源码可核对；实施前对照真实代码库修正 `文件：` 字段
- `[assumption]` 归档 MVP 清单中 channel 命名写作 `{domain}:{action}`、错误码写作 `NAME_DUPLICATE` 等，归档 `ipc.md` 为 `capability.action` 与 `ERR_NAME_DUPLICATE`；本计划以 `ipc.md` 为准，任务 1.1、5.5 的验证覆盖现有常量是否一致
- `[warning]` 归档 MVP 清单 7.4 记录 `project.create` 的 preload 对 `name` 有长度限制（≤ 200 字符），本次 `ipc.md` 与 `project.rename` 规约没有定义长度上限；任务 5.2 按 `ipc.md` 实现，不限长度。需要与新建工程保持一致时，先在规范中补充上限
- `[assumption]` 渲染进程页面交互测试（任务 3.2、3.3）用 Vitest、Testing Library 与 mock 的 `window.projectApi` 实现，标注为 E2E 测试模式；项目已有 Playwright 等端到端框架时改用该框架

## 执行建议

- 任务 1.1、1.2、1.3 互相独立，可并行；组 4 只依赖组 1，可与组 2、组 3 并行推进
- 组 2 内 2.1 与 2.2 并行，随后 2.3 与 2.4 并行；组 3 内 3.1 完成后 3.2 与 3.3 并行
- 组 4 内 4.1 与 4.2 修改同一文件，必须顺序执行；4.3 与 4.4 在各自实现任务完成后并行
- 组 5 内 5.1 与 5.2 并行，5.3 与 5.4 并行；5.5 在组 3、组 4 与 5.3、5.4 全部完成后执行

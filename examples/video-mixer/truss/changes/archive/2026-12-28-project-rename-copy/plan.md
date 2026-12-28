# 工程重命名与复制 实现计划

**目标** 在工程列表中重命名和复制工程，保留副本的卡槽结构与素材引用
**范围边界** 工程列表页的重命名弹窗与复制入口、工程数据服务的重命名与复制、新增 IPC channel 与错误码触发范围
**输入依据** proposal.md 的能力与业务规则、api.md 的新增 channel 与通用约定变化、data-model.md 的名称唯一约束、两个单元的实现规范增量与页面原型

## 1. 契约与数据层

- [x] 1.1 扩展 IPC 契约与共享类型
  文件：src/shared/types/project.ts, src/shared/constants/ipc-channels.ts
  依赖：无
  引用：api.md :: "project.rename", api.md :: "project.copy", api.md :: "错误码变化"
  验证：类型检查通过，新增两个 channel 与错误码触发范围与契约一致。
- [x] 1.2 实现工程重命名与复制的数据层操作
  文件：src/main/db/repositories/project.ts
  依赖：无
  引用：units/mixer-service-project/spec.md :: "SVC-008", units/mixer-service-project/spec.md :: "SVC-009", data-model.md :: "uk_projects_name"
  验证：运行服务单元测试，覆盖名称规整、重名校验、渲染中拒绝与整体回滚。

## 2. 页面与交互 [依赖: 1]

- [x] 2.1 实现重命名弹窗与工程块的入口按钮
  文件：src/renderer/components/RenameProjectModal/RenameProjectModal.tsx, src/renderer/components/ProjectCard/ProjectCard.tsx
  依赖：无
  引用：units/mixer-view-project-list/spec.md :: "RenameProjectModal", units/mixer-view-project-list/spec.md :: "E-RPM-03", units/mixer-view-project-list/prototype.html :: "PAGE-001-001@default", units/mixer-view-project-list/prototype.html :: "PAGE-001-002@default", units/mixer-view-project-list/prototype.html :: "PAGE-001-002@name-duplicate", units/mixer-view-project-list/prototype.html :: "PAGE-001@copied", units/mixer-view-project-list/prototype.html :: "PAGE-001@loaded", units/mixer-view-project-list/prototype.html :: "PAGE-001@rendering-locked"
  验证：运行组件测试，悬停显示入口按钮、渲染中禁用重命名、重名提示与复制反馈按原型画面呈现。

## 3. 集成与验收 [依赖: 2]

- [x] 3.1 打通页面与 IPC 的重命名和复制流程
  文件：src/renderer/pages/ProjectListPage.tsx, src/main/ipc/project.ts
  依赖：无
  引用：api.md :: "错误码变化", testcase.md :: "TC-001.FT.1", testcase.md :: "TC-001.FT.2", testcase.md :: "TC-001.FT.3", testcase.md :: "TC-001.FT.4", testcase.md :: "TC-001.FT.5", testcase.md :: "TC-002.FT.1", testcase.md :: "TC-002.FT.2", testcase.md :: "TC-002.FT.3", testcase.md :: "TC-002.FT.4", testcase.md :: "TC-002.FT.5", testcase.md :: "TC-002.FT.6", testcase.md :: "TC-001.ET.1", testcase.md :: "TC-001.ET.2", testcase.md :: "TC-001.ET.3", testcase.md :: "TC-001.ET.4", testcase.md :: "TC-001.ET.5", testcase.md :: "TC-002.ET.1", testcase.md :: "TC-002.ET.2", testcase.md :: "TC-002.ET.3", testcase.md :: "TC-ST.1", testcase.md :: "TC-ST.2", testcase.md :: "TC-ST.3", testcase.md :: "TC-ST.4", testcase.md :: "TC-ST.5", testcase.md :: "TC-ST.6", testcase.md :: "TC-ST.7", testcase.md :: "TC-ST.8", testcase.md :: "TC-BT.1", testcase.md :: "TC-BT.2", testcase.md :: "TC-BT.3", testcase.md :: "TC-IT.1", testcase.md :: "TC-IT.2", testcase.md :: "TC-IT.3", testcase.md :: "TC-IT.4", testcase.md :: "TC-IT.5", testcase.md :: "TC-IT.6"
  验证：运行回归用例，重命名与复制在草稿、已导出、渲染失败与渲染中四种状态下行为符合用例。

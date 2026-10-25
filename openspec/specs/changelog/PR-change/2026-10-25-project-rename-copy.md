# 变更记录：project-rename-copy

> 日期：2026-10-25

## 变更概要

在本地混剪客户端的工程列表页增加重命名工程与复制工程两项能力。重命名沿用新建工程的名称规则，渲染中的工程不可重命名；复制一次生成草稿状态的副本，包含源工程的全部卡槽与片段路径引用，不复制素材文件，任意状态的工程都可复制，复制整体成功或整体失败。

> 来源：[changes/archive/2026-10-25-project-rename-copy/proposal.md](../../../changes/archive/2026-10-25-project-rename-copy/proposal.md)

## 架构变更说明

本次变更没有项目架构或系统架构影响，不涉及架构文件的更新。

## 功能模块变更说明

### video-mixer（更新）

**涉及功能实现单元**：

| 实现单元 ID | 类型 | 操作 | 变更说明 | 变更参考 |
|-------------|------|------|----------|----------|
| `mixer-view-project-list` | view | 更新 | 工程列表页新增重命名工程弹窗、工程块上的重命名与复制按钮，新增复制成功、渲染中的工程块、重命名工程、重命名工程重名四个状态画面 | [changes/archive/2026-10-25-project-rename-copy/specs/mixer-view-project-list/spec.md](../../../changes/archive/2026-10-25-project-rename-copy/specs/mixer-view-project-list/spec.md) |
| `mixer-service-project` | service | 更新 | 工程数据服务新增重命名工程（SVC-008）与复制工程（SVC-009） | [changes/archive/2026-10-25-project-rename-copy/specs/mixer-service-project/spec.md](../../../changes/archive/2026-10-25-project-rename-copy/specs/mixer-service-project/spec.md) |

## 文件变更

| 文件 | 操作 | 内容说明 |
|------|------|----------|
| [changes/archive/2026-10-25-project-rename-copy/ipc.md](../../../changes/archive/2026-10-25-project-rename-copy/ipc.md) | 新建 | 新增 `project.rename`、`project.copy` 两个 Command；`ERR_NAME_EMPTY`、`ERR_NAME_DUPLICATE`、`ERR_PROJECT_LOCKED` 的触发范围扩大到重命名 |
| [changes/archive/2026-10-25-project-rename-copy/data-model.md](../../../changes/archive/2026-10-25-project-rename-copy/data-model.md) | 新建 | `projects` 的名称可重命名，副本生成新 `id` 且固定为 `DRAFT`；无表、字段、索引的结构变更 |
| [changes/archive/2026-10-25-project-rename-copy/testcase.md](../../../changes/archive/2026-10-25-project-rename-copy/testcase.md) | 新建 | 36 个测试用例：FT 11、ET 8、ST 8、BT 3、IT 6 |
| [changes/archive/2026-10-25-project-rename-copy/tasks.md](../../../changes/archive/2026-10-25-project-rename-copy/tasks.md) | 新建 | 实现任务清单（0/20 任务已完成） |

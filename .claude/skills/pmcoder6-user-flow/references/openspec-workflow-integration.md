# 工作流协同与技能组合

本技能可独立使用，也可集成如下工作流进行协同使用。

## 集成 OpenSpec 工作流

### 默认路径约定

| 简称 | 默认路径 |
|------|----------|
| 架构规范目录 | `openspec/specs/architecture/` |
| 项目架构文档 | `{架构规范目录}/project/project-arch-spec.md` |
| 系统架构文档 | `{架构规范目录}/system/system-arch-spec.md` |
| 功能模块目录 | `openspec/specs/features/{module}/`（module 使用语义化 kebab-case，如 `project-management`、`video-export`） |
| 功能模块文件 | `{功能模块目录}/requirement.md`、`feature-arch.md`、`ipc.md`/`api.md`、`data-model.md` |
| 功能索引 | `openspec/specs/features/feature-index.md` |
| 变更规范目录 | `openspec/changes/{PR name}/specs/{unit-id}/spec.md`（unit-id 格式：`{domain}-{dev-type}-{feature}`） |
| 变更日志目录 | `openspec/specs/changelog/PR-change/` |
| 变更日志索引 | `openspec/specs/changelog/PR-change-index.md` |
| 实现任务清单目录 | `openspec/changes/{PR name}/` |

### 上下游环节的技能关联

- **上游**：pmcoder1-requirement-proposal（输入：业务需求文档（BRD）；提供业务流程和用户角色背景）
- **上游**：pmcoder3a-frontend-impl-spec（路径 A；输入：页面实现规范文档；提供页面清单、组件交互和状态规则）
- **上游**：pmcoder3b-backend-impl-spec（路径 B；输入：服务实现规范文档；提供外部触发点和业务逻辑）
- **下游**：pmcoder7-writing-testcase（输入：用户操作流规约；输出：基于场景步骤和异常处理的测试用例）
- **下游**：pmcoder8-writing-plans（输入：用户操作流规约；输出：以操作流作为验收标准参考的任务清单）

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

- **上游**：pmcoder3a-frontend-impl-spec（输入：功能架构规范文档；输出：页面实现规范文档，提供组件 Props、CRUD 操作和状态规则）
- **上游**：pmcoder3b-backend-impl-spec（输入：功能架构规范文档；输出：服务实现规范文档，提供处理流程的输入/输出数据、状态变更和业务规则）
- **下游**：pmcoder5-interface-design（输入：数据模型规范；输出：API 接口规约，消费数据模型实体推导资源和字段结构）
- **下游**：pmcoder7-writing-testcase（输入：数据模型规范；输出：测试用例规约，消费数据模型约束生成边界测试用例）
- **下游**：pmcoder8-writing-plans（输入：数据模型规范；输出：实现任务清单，消费数据模型作为共享基础设施规划前置任务组）

# 工作流协同与技能组合

本技能运行于 OpenSpec 工作流内，与如下工作流协同使用。

## 集成 OpenSpec 工作流

### 默认路径约定

| 简称 | 默认路径 |
|------|----------|
| 架构规范目录 | `openspec/specs/architecture/` |
| 项目架构文档 | `{架构规范目录}/project/project-arch-spec.md` |
| 系统架构文档 | `{架构规范目录}/system/system-arch-spec.md` |
| 功能模块目录 | `openspec/specs/features/{module}/`（module 使用语义化 kebab-case，如 `project-management`、`video-export`） |
| 功能模块文件 | `{功能模块目录}/requirement.md`、`feature-arch.md`、`ipc.md`/`api.md`、`data-model.md` |
| 变更数据模型规约 | `openspec/changes/{PR name}/data-model.md` |
| 功能索引 | `openspec/specs/features/feature-index.md` |
| 变更规范目录 | `openspec/changes/{PR name}/specs/{unit-id}/spec.md`（unit-id 格式：`{domain}-{dev-type}-{feature}`） |
| 变更日志目录 | `openspec/specs/changelog/PR-change/` |
| 变更日志索引 | `openspec/specs/changelog/PR-change-index.md` |
| 实现任务清单目录 | `openspec/changes/{PR name}/` |

### 上下游环节的技能关联

- **上游**：pmcoder-write-implspec（输入：业务与方案设计文档；输出：技术实现规范文档。view 规范提供「页面数据需求」「状态模型」「操作与时序」三章；service 规范提供处理流程的输入/输出数据与状态变更）
- **下游**：pmcoder-write-api（输入：数据模型规约；输出：API 接口规约，消费数据模型实体推导资源和字段结构）
- **下游**：pmcoder-write-testcase（输入：数据模型规约；输出：测试用例规约，消费数据模型约束生成边界测试用例）
- **下游**：pmcoder-write-plans（输入：数据模型规约；输出：实现任务清单，消费数据模型作为共享基础设施规划前置任务组）

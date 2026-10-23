# 工作流协同与技能组合

本技能可独立使用，也可集成如下工作流进行协同使用。

## 集成 OpenSpec 工作流

### 默认路径约定

| 简称 | 默认路径 |
|------|----------|
| 架构规范目录 | `openspec/specs/architecture/` |
| 项目架构文档 | `{架构规范目录}/project/project-arch-spec.md` |
| 系统架构文档 | `{架构规范目录}/system/system-arch-spec.md` |
| 系统架构决策(ADR) | `{架构规范目录}/system/adr/` |
| 功能模块目录 | `openspec/specs/features/{module}/`（module 使用语义化 kebab-case，如 `project-management`、`video-export`） |
| 功能模块文件 | `{功能模块目录}/requirement.md`、`feature-arch.md`、`ipc.md`/`api.md`、`data-model.md` |
| 功能索引 | `openspec/specs/features/feature-index.md` |
| 变更规范目录 | `openspec/changes/{PR name}/specs/{unit-id}/spec.md`（unit-id 格式：`{domain}-{dev-type}-{feature}`） |
| 变更日志目录 | `openspec/specs/changelog/PR-change/` |
| 变更日志索引 | `openspec/specs/changelog/PR-change-index.md` |
| 实现任务清单目录 | `openspec/changes/{PR name}/` |

### 上下游环节的技能关联

- **上游**：pmcoder-writing-prd（输入：用户需求；输出：业务与方案设计文档，`proposal` 工作流 Step 3.1 前置检查缺失系统架构文档时指引到本技能）
- **上游**：pmcoder-poc（输入：技术可行性报告，默认路径 `openspec/specs/poc/{主题}/poc-report.md`；性能、规模、集成与成本的验证结论作为架构选型和 ADR「参考」章节的依据，判定为不成立的技术不作为选型候选）
- **下游**：pmcoder-writing-prd（输入：系统架构规范；提供服务边界和集成模式作为第五章功能拆解与架构方案的约束）
- **下游**：pmcoder-write-implspec（输入：系统架构规范；提供跨服务通信和部署约定）

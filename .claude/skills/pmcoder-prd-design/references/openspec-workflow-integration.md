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

### 上下游技能关联

| 方向 | 技能 | 输入/输出 |
|------|------|-----------|
| **上游** | `pmcoder-poc` | 输入：技术可行性报告；能力受限项作为 Step 4 版本范围与业务规则的调整依据 |
| **本技能产出** | `pmcoder-prd-design` | 输出：业务与方案设计文档（含实现单元拆解） |
| **下游** | `pmcoder-poc` | 输入：Step 3 选定方案；「关键风险」作为技术假设来源，4.1 前置检查时指引 |
| **下游** | `pmcoder-tech-spec` | 输入：业务与方案设计文档；输出：技术实现规范文档（view / service） |
| **下游** | `pmcoder-data-model` | 输入：技术实现规范文档；输出：数据模型规约 |
| **下游** | `pmcoder-interface-design` | 输入：技术实现规范 + 数据模型；输出：接口规约 |
| **下游** | `pmcoder-writing-plans` | 输入：规范文档集；输出：实现计划/任务清单 |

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
| 变更规范目录 | `openspec/changes/{PR name}/specs/{unit-id}/spec.md`（unit-id 格式：`{domain}-{dev-type}-{feature}`）；view 单元另有同目录的 `prototype.html` |
| 变更日志目录 | `openspec/specs/changelog/PR-change/` |
| 变更日志索引 | `openspec/specs/changelog/PR-change-index.md` |
| 实现任务清单目录 | `openspec/changes/{PR name}/` |

### 上下游技能关联

| 方向 | 技能 | 输入/输出 |
|------|------|-----------|
| **上游** | `pmcoder-prd-design` | 输入：业务与方案设计文档（含实现单元拆解和架构概要） |
| **本技能产出** | `pmcoder-tech-spec` | 输出：技术实现规范文档（view 类型为 `spec.md` + `prototype.html`；service 类型为 `spec.md`） |
| **下游** | `pmcoder-data-model` | 输入：view 规范 §2 页面数据需求、service 规范；输出：数据模型规约 |
| **下游** | `pmcoder-interface-design` | 输入：view 规范 §7 操作与时序、service 规范 + 数据模型；输出：接口规约 |
| **下游** | `pmcoder-writing-plans` | 输入：规范文档集；输出：实现计划/任务清单 |
| **下游** | `openspec-sync-specs` | 输入：`prototype.html`；输出：功能模块下的原型副本与 `ui-wireframe.md` 原型索引 |

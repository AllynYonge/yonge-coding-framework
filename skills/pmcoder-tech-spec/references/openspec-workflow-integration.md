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
| 实现单元当前规范 | `{功能模块目录}/units/{unit-id}/spec.md`（已上线单元的完整规范，增量规范的基准）；`view` 单元原型在 `{功能模块目录}/prototypes/{unit-id}.html` |
| 功能索引 | `openspec/specs/features/feature-index.md` |
| 变更规范目录 | `openspec/changes/{PR-name}/specs/{unit-id}/spec.md`（unit-id 格式：`{domain}-{dev-type}-{feature}`）；`view` 单元另有同目录的 `prototype.html` |
| 变更日志目录 | `openspec/specs/changelog/PR-change/` |
| 变更日志索引 | `openspec/specs/changelog/PR-change-index.md` |
| 实现任务清单目录 | `openspec/changes/{PR-name}/` |

### 上下游技能关联

| 方向 | 技能 | 输入/输出 |
|------|------|-----------|
| **上游** | `pmcoder-prd-design` | 输入：`proposal.md`（业务与方案设计文档，含实现单元拆解和架构概要） |
| **本技能产出** | `pmcoder-tech-spec` | 输出：技术实现规范文档（页面规范为 `spec.md` + `prototype.html`；服务规范为 `spec.md`） |
| **下游** | `pmcoder-data-model` | 输入：页面规范「页面数据需求」章、服务规范；输出：数据模型规约 |
| **下游** | `pmcoder-interface-design` | 输入：页面规范「操作与时序」章、服务规范 + 数据模型；输出：接口规约 |
| **下游** | `pmcoder-writing-testcase` | 输入：页面规范与服务规范；输出：测试用例规约 |
| **下游** | `pmcoder-writing-plans` | 输入：规范文档集；输出：实现计划/任务清单 |
| **下游** | `openspec-archive-change` | 输入：`spec.md` 与 `prototype.html`；输出：用 `scripts/merge-spec.mjs` 合并进 `units/{unit-id}/spec.md`，同步模块文件与 `ui-wireframe.md` 原型索引 |

下游技能读到标题以「（增量）」结尾的 `spec.md` 时，运行 `node <本技能目录>/scripts/merge-spec.mjs <实现单元目录>` 取得合并后的完整规范作为上下文；增量本身就是本次变更的范围。

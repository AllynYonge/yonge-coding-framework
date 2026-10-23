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
| 产品方案 | `openspec/changes/{PR name}/product-brief.md`（`product-brief` 模板的产出，不写入 `proposal.md`） |

### 上下游技能关联

| 方向 | 技能 | 输入/输出 |
|------|------|-----------|
| **上游** | `pmcoder-grilling` | 输入：经用户确认的需求说明或产品方案；按「明确需求型」进入 `proposal` 工作流 Step 3，「技术侧待确认」并入文档 6.1 待验证技术前提 |
| **上游** | `pmcoder-poc` | 回流：技术可行性报告中的能力受限项，按 `references/doc-revision.md` 修订文档，调整版本范围与业务规则 |
| **本技能产出** | `pmcoder-prd-design` | 输出：业务与方案设计文档（含实现单元）；指定 `product-brief` 模板时输出产品方案，不含实现单元，下游技术实现规范不直接使用 |
| **下游** | `pmcoder-poc` | 输入：业务与方案设计文档 6.1 待验证技术前提 |
| **协同** | `pmcoder-proto-design` | 输入：文档 5.5 页面架构与相关能力的交互意图；输出：pencil 关键页面设计稿（`references/pencil-design.md`「生成关键页面设计」），之后用 `--sync` 与文档双向同步；页面与设计规范的对齐由 `pmcoder-proto-design --align-spec` 完成 |
| **下游** | `pmcoder-tech-spec` | 输入：业务与方案设计文档；输出：技术实现规范文档（view / service） |
| **下游** | `pmcoder-data-model` | 输入：技术实现规范文档；输出：数据模型规约 |
| **下游** | `pmcoder-interface-design` | 输入：技术实现规范 + 数据模型；输出：接口规约 |
| **下游** | `pmcoder-writing-plans` | 输入：规范文档集；输出：实现计划/任务清单 |
| **下游** | `pmcoder-writing-testcase` | 输入：第四章各能力的业务规则（BR）与验收要点（AC）；输出：测试用例规约 |
| **下游** | `openspec-sync-specs` / `openspec-archive-change` | 输入：`proposal.md` 第五章的「实现单元」「架构影响分析」等小节；小节标题名称 Never 改动 |
| **下游** | `openspec-archive-change` | 输入：`minor-change` 模板产出的 `proposal.md`（schema `my-spec-minor`）；变更目录没有 `specs/{unit-id}/` 的实现单元，归档时依据代码和 5.1「变更说明」补写实现单元规范 |

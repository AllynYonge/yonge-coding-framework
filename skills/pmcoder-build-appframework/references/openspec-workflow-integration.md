# 工作流协同与技能组合

本技能可独立使用，也可集成如下工作流进行协同使用。

## 集成 OpenSpec 工作流

### 默认路径约定

| 简称 | 默认路径 |
|------|----------|
| 架构规范目录 | `openspec/specs/architecture/` |
| 项目架构文档 | `{架构规范目录}/project/project-arch-spec.md` |
| 项目架构决策(ADR) | `{架构规范目录}/project/adr/` |

### 上下游环节的技能关联

- **上游**：pmcoder-write-prd（输入：用户需求；输出：业务与方案设计文档，`proposal` 工作流 Step 3.1 前置检查缺失项目架构文档时指引到本技能）
- **上游**：pmcoder-poc（输入：技术可行性报告，默认路径 `openspec/specs/poc/{主题}/poc-report.md`；选型结论与证据作为技术选型和 ADR「参考」章节的依据，判定为不成立的技术不作为选型候选）
- **下游**：pmcoder-write-prd（输入：项目架构规范；提供技术约束和模块划分作为第五章功能拆解与架构方案的基础）
- **下游**：pmcoder-write-implspec（输入：项目架构规范；提供目录结构和分层约定）

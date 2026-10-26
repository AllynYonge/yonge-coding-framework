# 工作流协同与技能组合

本技能可独立使用，也可集成如下工作流进行协同使用。

## 集成 OpenSpec 工作流

### 默认路径约定

| 简称 | 默认路径 |
|------|----------|
| 架构规范目录 | `openspec/specs/architecture/` |
| 项目架构文档 | `{架构规范目录}/project/project-arch-spec.md` |
| 测试执行报告 | `openspec/changes/{PR name}/test-report.md` |

### 上下游环节的技能关联

- **上游**：pmcoder-write-testcase（输入：结构化测试用例规约；本技能消费规约生成可执行测试代码）
- **上游**：pmcoder-write-plans（输入：任务清单中的测试任务；本技能作为测试任务的执行者）
- **下游**：无（本技能为工作流终点）

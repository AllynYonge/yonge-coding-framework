# 工作流协同与技能组合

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
| 测试用例规约 | `openspec/changes/{PR name}/testcase.md`（本技能产出，每个变更一份，覆盖全部实现单元及跨单元的集成测试） |
| 变更日志目录 | `openspec/specs/changelog/PR-change/` |
| 变更日志索引 | `openspec/specs/changelog/PR-change-index.md` |
| 实现任务清单目录 | `openspec/changes/{PR name}/` |

### 上下游环节的技能关联

- **上游**：pmcoder-write-implspec（输入：技术实现规范文档。view 规范的「用户操作」与「页面生命周期与系统事件」、service 规范的「核心业务逻辑」处理流程与「触发、调度与全局容错」，→ 用户场景与 FT/ET 来源；view 规范「界面元素」的显示规则与「状态画面」，→ ST 来源；service 规范的「核心业务逻辑」，→ IT 来源）
- **上游**：pmcoder-write-datamodel（输入：数据模型规范；提供字段约束和实体关系，→ BT 来源）
- **上游**：pmcoder-write-api（输入：接口规约；提供接口定义和业务规则，→ IT 来源）
- **下游**：pmcoder-write-plans（输入：测试用例规约；输出：消费测试场景和验收标准生成测试任务清单）
- **下游**：pmcoder-test-runner（输入：结构化测试用例规约；输出：可执行测试代码）

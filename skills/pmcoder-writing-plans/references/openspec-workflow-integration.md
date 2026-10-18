# 工作流协同与技能组合

本技能可独立使用，也可集成如下工作流进行协同使用。

## 输出格式与 OpenSpec 兼容性

本技能输出的计划文档包含：计划头部、文件结构/影响面表格、任务组（含 `## N.` 与 `- [ ] N.M` 格式及结构化子字段）、待确认问题/阻塞项、执行建议。

- `## N.` 与 `- [ ] N.M` 格式保持不变，是 apply 阶段解析任务组与进度的唯一依据
- 单条任务下的缩进子字段（`文件：`、`依赖：`、`引用：`、`技能：`、`验证：`）为子代理派发与并行判定的结构化契约，不影响 `- [ ] N.M` 的进度解析
- 计划头部、文件结构表格、组级辅助字段（涉及文件/完成标志）为辅助内容，不影响解析
- 输出路径规则不变：OpenSpec 工作流下保存至 `openspec/changes/{PR-name}/tasks.md`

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

- **上游**：pmcoder-prd-design（输出：业务与方案设计文档，第五章提供实现单元拆解、架构方案和设计决策）
- **上游**：pmcoder-tech-spec（输入：技术实现规范文档；提供组件、页面、服务逻辑的详细设计）
- **上游**：pmcoder-data-model（输入：数据模型规范；提供实体定义、关系和约束）
- **上游**：pmcoder-interface-design（输入：接口规约；提供端点定义和请求响应格式）
- **上游**：pmcoder-writing-testcase（输入：测试用例规约；提供测试场景和验收标准作为高优先级输入）
- **下游**：openspec-subagent-apply-change / openspec-apply-change（消费 `tasks.md` 执行变更实现：以 `## N.` 作为组级代码质量审查 `BASE_SHA..HEAD` 的边界，以 `- [ ] N.M` 作为单个实施子代理的派发单元，读取单条任务下的 `文件：` 与 `依赖：` 字段判定组内并行派发批次）
- **下游**：pmcoder-test-runner（消费任务清单中的测试任务执行测试代码实现）

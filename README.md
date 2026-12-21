# Yonge Coding Framework

PMCoder 是一组可以独立使用的 AI 研发技能。描述你要的结果，`pmcoder` 会结合现有代码、测试和项目约定，判断还缺什么。你也可以直接点名某个技能。

- **直接完成**：分析、讨论、局部修改和验证可以在当前会话结束。
- **持续跟踪**：需要跨会话推进、协作或保留变更历史时，用本地 Markdown 管理变更。唯一必需的工作文档是 `tasks.md`。
- **长期维护**：代码、测试、使用说明、架构决策与业务规范按项目自身的结构维护。

[从一个真实任务开始](docs/quickstart.md) · [工作方式、脚本与回归测试](docs/pmcoder-workflow.md)

## 如何接入

将所需的 `skills/<技能名>/` 整个目录注册到编码工具支持的技能目录，例如 `.agents/skills/` 或 `.claude/skills/`。保留各技能的 `patterns/`、`references/`、`templates/`、`agents/` 和 `scripts/`。使用导航时同时注册 `pmcoder`。只有需要跟踪变更或执行专业脚本时才安装对应工具。

### 跟踪本地变更

1. 使用 Node.js 24 及以上，注册 [pmcoder-write-plans](skills/pmcoder-write-plans/SKILL.md)，在其 `scripts/` 目录执行 `npm ci`。按需注册实施与归档技能。
2. 直接说“跟踪这个任务”。计划写入 `openspec/changes/<name>/tasks.md`。默认目录沿用现有布局，无需初始化。更换工作区时统一设置项目环境变量 `PMCODER_ROOT`，详见[跟踪与恢复](docs/pmcoder-workflow.md#跟踪和恢复)。
3. 按需在对应技能的 `scripts/` 目录运行 `npm ci`。环境自检使用 [pmcoder](skills/pmcoder/scripts/doctor.mjs) 的 `node doctor.mjs --root "<目标项目>"`；业务增量合并、规范校验和原型构建使用 [pmcoder-write-implspec](skills/pmcoder-write-implspec/scripts/)。业务归档和代码库初始化共用 [pmcoder-archive-change 的模板](skills/pmcoder-archive-change/templates/archive/)。

自检报告列出必需项、可选工具及修复建议。Chromium 用于页面布局检查，Pencil 用于设计稿，Python 和 `uv` 用于 POC 与项目检索。按选用的技能配置。

## 使用示例

| 你可以这样说 | 预期结果 |
|---|---|
| `pmcoder 分析这个项目为什么难维护，给出重构方案` | 核对调用链，给出设计、迁移和验证方案，在讨论边界内结束 |
| `采用方案，跟踪实施进度` | 记录必要的 `design.md` 与 `tasks.md`，按计划实施、验证和复核 |
| `修复 YAML 配置读取错误并跑回归` | 修改代码，补回归测试，报告结果 |
| `pmcoder status` | 只读查询已完成项、阻塞原因及下一步 |
| `继续 --change <name>` | 核对当前目标、计划和实际证据，继续未完成的工作 |
| `验收并归档` | 核实授权范围和交付结果，更新必要的长期资产，保存变更历史 |

## 能力入口

| 目标 | 技能 |
|---|---|
| 判断下一步、读取项目事实 | [pmcoder](skills/pmcoder/SKILL.md)、[project-context](skills/project-context/SKILL.md) |
| 查找、提炼与更新工程模式 | [pmcoder-engineering](skills/pmcoder-engineering/SKILL.md) · [运行关系与手动用法](docs/pmcoder-workflow.md#整个架构的运行关系) |
| 变更方案、技术假设验证 | [pmcoder-shape-change](skills/pmcoder-shape-change/SKILL.md)、[pmcoder-poc](skills/pmcoder-poc/SKILL.md) |
| 产品探索与业务需求 | [pmcoder-grilling](skills/pmcoder-grilling/SKILL.md)、[pmcoder-write-prd](skills/pmcoder-write-prd/SKILL.md) |
| 工程骨架、系统架构、已有项目文档 | [pmcoder-build-appframework](skills/pmcoder-build-appframework/SKILL.md)、[pmcoder-design-sys-arch](skills/pmcoder-design-sys-arch/SKILL.md)、[pmcoder-init-codebase](skills/pmcoder-init-codebase/SKILL.md) |
| 设计系统、视觉稿、页面与服务规范 | [design-style-generator](skills/design-style-generator/SKILL.md)、[pmcoder-design-proto](skills/pmcoder-design-proto/SKILL.md)、[pmcoder-write-implspec](skills/pmcoder-write-implspec/SKILL.md) |
| 接口、数据、测试设计 | [pmcoder-write-api](skills/pmcoder-write-api/SKILL.md)、[pmcoder-write-datamodel](skills/pmcoder-write-datamodel/SKILL.md)、[pmcoder-write-testcase](skills/pmcoder-write-testcase/SKILL.md) |
| 计划、实施、自动化测试 | [pmcoder-write-plans](skills/pmcoder-write-plans/SKILL.md)、[pmcoder-subagent-apply-change](skills/pmcoder-subagent-apply-change/SKILL.md)、[pmcoder-test-runner](skills/pmcoder-test-runner/SKILL.md) |
| 审查、简化与体验验证 | [code-review](skills/code-review/SKILL.md)、[simplify](skills/simplify/SKILL.md)、[review-and-simplify-changes](skills/review-and-simplify-changes/SKILL.md)、[qa](skills/qa/SKILL.md) |
| 隔离、归档、分支收尾 | [pmcoder-using-git-worktrees](skills/pmcoder-using-git-worktrees/SKILL.md)、[pmcoder-archive-change](skills/pmcoder-archive-change/SKILL.md)、[pmcoder-cleanup-development-branch](skills/pmcoder-cleanup-development-branch/SKILL.md) |

新增专业能力时，在独立技能中说明适用场景、所需信息、执行方式与完成条件。把专用模板和示例放在技能目录，共用校验和构建工具由调用方复用。导航通过技能描述发现能力。

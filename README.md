# Yonge Coding Framework

PMCoder 由底层**目录级自包含的原子能力池**与上层 **`pmcoder` 编排器**构成，支持三种互不干扰的开发驱动方式：

- **直接点名技能（自定工作流）**：单独调用任意原子技能，无变更目录或固定上游强绑，交付单点产物后即停。
- **匹配预设流程**：定型研发任务（如新增实现单元或改变对外契约的功能与模块迭代，支持全链路推进或按授权停在指定阶段）交由 `pmcoder` 按 `skills/pmcoder/workflows/<preset>.md` 推进。
- **缺口智能组合**：其他任意开发任务交由 `pmcoder` 对照现有代码与产物按缺口动态抽取 0～N 个原子技能拼装执行；单会话可闭环的任务直接改代码验证，跨会话任务仅需一份 `tasks.md` 跟踪。

[从一个真实任务开始](docs/quickstart.md) · [工作方式、脚本与回归测试](docs/pmcoder-workflow.md) · [视频混剪示例的规范与归档](examples/video-mixer/openspec/)

框架研发资料：[项目架构](openspec/specs/architecture/project/project-arch-spec.md) · [系统架构](openspec/specs/architecture/system/system-arch-spec.md) · [功能索引](openspec/specs/features/feature-index.md) · [变更记录](openspec/specs/changelog/PR-change-index.md)

## 如何接入与迁移

每个 `skills/<技能名>/` 均为独立的自包含目录，可按需单个或全量迁移到任意项目的 `.agents/skills/`、`.claude/skills/` 或用户全局技能目录，无需复制仓库顶层文件：

```sh
# 方式 1：一键拷贝或软链部署到目标项目（自动跳过 node_modules，保留目标项目已有其他技能）
node skills/pmcoder/scripts/sync-skills.mjs --deploy "<目标项目路径>" --mode copy
node skills/pmcoder/scripts/sync-skills.mjs --deploy "<目标项目路径>" --mode symlink --skills pmcoder,pmcoder-write-plans,code-review

# 方式 2：直接复制单个或多个技能目录，或通过技能安装工具指向本仓 skills/
cp -R skills/pmcoder-write-prd "<目标项目>/.agents/skills/"
```

### 运行环境与脚本依赖

1. 使用 Node.js 24 及以上。大多数技能与 [doctor.mjs](skills/pmcoder/scripts/doctor.mjs)、[sync-skills.mjs](skills/pmcoder/scripts/sync-skills.mjs)、`workspace.mjs list|create` 均零第三方依赖，开箱即用。
2. 带有 `scripts/package.json` 的技能按各自声明安装依赖。可执行一键命令或单技能安装：
   ```sh
   node "<pmcoder 目录>/scripts/sync-skills.mjs" --install
   # 或针对单个技能独立安装：
   npm install --no-package-lock --no-audit --no-fund --prefix "<技能目录>/scripts"
   ```
3. 跟踪本地变更时，计划写入 `openspec/changes/<name>/tasks.md`；更换工作区目录时统一设置环境变量 `PMCODER_ROOT`，详见[跟踪与恢复](docs/pmcoder-workflow.md#跟踪和恢复)。环境自检运行 `node "<pmcoder 目录>/scripts/doctor.mjs" --root "<目标项目>"`。

Chromium 用于页面布局检查，Pencil 用于画布视觉稿，Python 和 `uv` 用于 POC 与项目知识库检索，按实际选用的技能配置。

## 使用示例

| 你可以这样说 | 预期结果 |
|---|---|
| `pmcoder 分析这个项目为什么难维护，给出重构方案` | 核对调用链与契约，给出技术方案与验证方式，在讨论边界内结束 |
| `采用方案，跟踪实施进度` | 建立变更目录与 `tasks.md`，按批次实施、验证和独立复核 |
| `修复 YAML 配置读取错误并跑回归` | 单会话直接改代码、补回归测试并报告结果 |
| `帮我设计订单导出接口`（直呼 `pmcoder-write-api`） | 仅产出接口规约并停止，由用户自主决定下一步 |
| `pmcoder status` | 只读查询已完成项、阻塞原因及下一步 |
| `搜索排序下次再优化，先记一下` | 查重并保存项目待办，回到当前任务 |
| `pmcoder 把这类接口改造固化成一条预设流程` | 按扩展规范生成 `workflows/<preset>.md`、更新路由表并校验通过 |

## 能力入口

| 目标 | 技能 |
|---|---|
| 编排导航、扩展管理、项目事实与知识库 | [pmcoder](skills/pmcoder/SKILL.md)、[project-context](skills/project-context/SKILL.md) |
| 查找、提炼与更新工程模式 | [pmcoder-engineering](skills/pmcoder-engineering/SKILL.md) · [手动用法](docs/pmcoder-workflow.md#工程模式的使用与迭代) |
| 记录、检索、整理与核销项目待办 | [pmcoder-todo](skills/pmcoder-todo/SKILL.md) |
| 需求与方案追问、技术可行性实测 | [pmcoder-grilling](skills/pmcoder-grilling/SKILL.md)、[pmcoder-poc](skills/pmcoder-poc/SKILL.md) |
| 业务与方案设计文档 | [pmcoder-write-prd](skills/pmcoder-write-prd/SKILL.md) |
| 工程骨架、系统架构、既有项目文档 | [pmcoder-build-appframework](skills/pmcoder-build-appframework/SKILL.md)、[pmcoder-design-sys-arch](skills/pmcoder-design-sys-arch/SKILL.md)、[pmcoder-init-codebase](skills/pmcoder-init-codebase/SKILL.md) |
| 设计系统、视觉稿与单元实现规范（页面 / 服务 / 模块） | [design-style-generator](skills/design-style-generator/SKILL.md)、[pmcoder-design-proto](skills/pmcoder-design-proto/SKILL.md)、[pmcoder-write-implspec](skills/pmcoder-write-implspec/SKILL.md) |
| 接口、数据、测试规约设计 | [pmcoder-write-api](skills/pmcoder-write-api/SKILL.md)、[pmcoder-write-datamodel](skills/pmcoder-write-datamodel/SKILL.md)、[pmcoder-write-testcase](skills/pmcoder-write-testcase/SKILL.md) |
| 计划、实施、自动化测试 | [pmcoder-write-plans](skills/pmcoder-write-plans/SKILL.md)、[pmcoder-subagent-apply-change](skills/pmcoder-subagent-apply-change/SKILL.md)、[pmcoder-test-runner](skills/pmcoder-test-runner/SKILL.md) |
| 代码审查、精简重构与体验验证 | [code-review](skills/code-review/SKILL.md)、[simplify](skills/simplify/SKILL.md)、[qa](skills/qa/SKILL.md) |
| 工作树隔离、归档、分支收尾 | [pmcoder-using-git-worktrees](skills/pmcoder-using-git-worktrees/SKILL.md)、[pmcoder-archive-change](skills/pmcoder-archive-change/SKILL.md)、[pmcoder-cleanup-development-branch](skills/pmcoder-cleanup-development-branch/SKILL.md) |

## 扩展原子技能与预设流程

既可按 [扩展规范](skills/pmcoder/references/extending.md) 手工新增原子技能或 `skills/pmcoder/workflows/<preset>.md` 预设流程，也可直接向 `pmcoder` 提出扩展需求，由其按规范落盘并运行 `sync-skills.mjs --check` 自动校验软链、入口登记与技能引用完整性。

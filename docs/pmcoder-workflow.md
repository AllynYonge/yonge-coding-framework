# PMCoder 工作方式与脚本参考

## 从目标到结果

只需要一份产物时，直接点名[对应技能](../README.md#能力入口)。需要推进多个环节时，告诉 [pmcoder](../skills/pmcoder/SKILL.md) 目标和本轮交付范围。已有文档或代码可以直接交给它接续。

| 场景 | 可选依据 | 验证重点 |
|---|---|---|
| 脚本修复 | 报错、现有测试 | 复现与回归 |
| 内部重构与跨模块迁移 | `tasks.md` 顶部共享约束、既有主规范锚点与工程契约模式 | 接口兼容、迁移、恢复 |
| CLI、代码库、底座组件与 Agent（预设 `spec-driven-feature`） | `module` 单元实现规范（`spec.md`）、工程契约模式 | 对外入口、不变式、错误与退出语义 |
| 业务功能（预设 `spec-driven-feature`） | `proposal.md`、页面/服务/模块规范、原型、数据与接口规约 | 业务规则、调用契约、交互、主规范同步 |
| 技术验证 | 假设、阈值与实验记录 | 真实依赖、样本和结果可复核 |

查看[框架运行关系图](../openspec/specs/architecture/system/system-arch-spec.md#整个架构的运行关系)或按[功能索引](../openspec/specs/features/feature-index.md)查找各技能的职责与实现入口。

## 工程模式的使用与迭代

遇到可复用的工程问题，可以直接调用 [pmcoder-engineering](../skills/pmcoder-engineering/SKILL.md)。例如，写入中断后需要安全重试时，可查阅 [safe-retry](../skills/pmcoder-engineering/patterns/execution/safe-retry.md)。

| 手动请求 | 预期行为 |
|---|---|
| `查找工程模式：写入后中断，怎样避免重复生效？` | 返回适用模式及本次可执行的验证建议 |
| `复盘本次任务` | 只给出已有覆盖、缺口及建议 |
| `提炼工程模式` | 从实测材料提炼可复用方法，已有覆盖时结束 |
| `更新工程模式 safe-retry，依据本次复验结果` | 核实证据，修订对应模式并报告依据和复验结果 |

## 迭代与演进工作流框架

把遇到的问题、复现材料或参考方案交给 `pmcoder`。确认方案与影响范围后，按[框架迭代与扩展规范](../skills/pmcoder/references/extending.md)实施。手动维护时可查阅[项目架构](../openspec/specs/architecture/project/project-arch-spec.md)和[编排与交接规则](../openspec/specs/features/framework-orchestration/feature-arch.md)，完成后运行[维护者回归](#维护者回归)。

## 跟踪和恢复

[项目待办](../skills/pmcoder-todo/SKILL.md) 存在工作区的 `todos/`。开发前按目标查找相关事项，明确延期时随手记录，交付后按验证结果核销。要求「开始处理某条待办」时，`pmcoder` 读取待办原文并接续相关变更或选择开发路径。

[本地工作区](../skills/pmcoder-write-plans/scripts/workspace.mjs) 从项目根目录运行。`PMCODER_ROOT` 指向项目内的工作区子目录，默认 `openspec`。更名时将原目录整体移到新位置，在项目环境中设置一次该变量，所有会话沿用。目标、交付承诺与验证依据写在 `tasks.md` 或其引用的设计中。

[规划技能](../skills/pmcoder-write-plans/SKILL.md)统一维护格式、示例和校验工具。将 `PLANS` 设为已安装的 `pmcoder-write-plans` 目录，`list` 与 `create` 零依赖直接可用；运行 `status` / `archive` 前先按需安装依赖（`node "<pmcoder 目录>/scripts/sync-skills.mjs" --install` 或 `npm install --no-package-lock --prefix "$PLANS/scripts"`）。

```sh
node "$PLANS/scripts/workspace.mjs" list
node "$PLANS/scripts/workspace.mjs" create "<name>"
# 在返回的 changeRoot 下编写 tasks.md 后查询
node "$PLANS/scripts/workspace.mjs" status "<name>"
```

引用活跃增量规范时，脚本自动探测同级安装的 `pmcoder-write-implspec`；异目录安装时追加 `--implspec-dir "<pmcoder-write-implspec 目录>"`。

[计划示例](../skills/pmcoder-write-plans/references/examples.md)包含普通和分组格式。任务检查报告 `ok`、`errors`、`total`、`done` 和 `groups`，并计算可并行批次 `ready` 与等待原因 `blocked`。仅在已声明写入文件和前置依赖时允许并行。`coverage.unmapped` 列出未引用的用例，`sceneCoverage` 按原型列出画面引用和遗漏。批次选择、阻塞处置、复审及跨会话证据见 [执行协议](../skills/pmcoder-subagent-apply-change/references/execution.md)。

## 资产同步和归档

验收后，告诉 [pmcoder-archive-change](../skills/pmcoder-archive-change/SKILL.md) 要归档的变更名。它会核对任务、独立审查和验证证据，将已完成的变更移入 `changes/archive/`，更新 `specs/` 中的规范与索引。公开用法发生变化时同步更新使用文档。

新项目从 `specs/index.md` 查阅规范。按业务选择目录和文件名，每个单元在索引中直链一份主规范。架构和共享规则按需组织，历史集中记入变更日志。已有功能索引的项目可原位使用。参见[归属与索引约定](../skills/pmcoder-archive-change/references/artifact-scope.md#长期规范的组织与定位)。

若中途停止，提供变更名或归档路径并说「继续中断的归档」。需要只读检查时使用 `--validation-only`。各阶段如何恢复见[项目资产管理](../openspec/specs/features/project-assets/feature-arch.md)。

## 工具位置

下表命令使用 Node.js 24，随所属技能目录独立迁移。依赖安装见[运行环境与脚本依赖](../README.md#运行环境与脚本依赖)。

| 工具 | 所在技能 | 用途 |
|---|---|---|
| `doctor.mjs [--root <项目>]` | `pmcoder/scripts/` | 零依赖检查运行环境、工作区、已安装技能与依赖就绪状态 |
| `sync-skills.mjs [--check\|--install\|--deploy\|--test]` | `pmcoder/scripts/` | 零依赖软链同步、预设与引用校验、一键独立装依赖、跨项目部署与全仓回归 |
| `check-proposal.mjs` | `pmcoder-write-prd/scripts/` | 基于 Markdown AST 校验业务与方案设计文档的结构、编号覆盖与残留标记 |
| `workspace.mjs`、`check-tasks.mjs` | `pmcoder-write-plans/scripts/` | 管理变更生命周期、归档外链重写、校验任务依赖/引用/覆盖并计算并行批次 |
| [todo.mjs](../skills/pmcoder-todo/references/commands.md) | `pmcoder-todo/scripts/` | 查询、维护项目待办及变更关联，支持完成、取消与重启 |
| `check-view-format.mjs`、`check-service-format.mjs`、`check-module-format.mjs` | `pmcoder-write-implspec/scripts/` | 检查页面、服务与模块单元规范结构、增量与规则引用 |
| `build-view-prototype.mjs`、`check-view-layout.mjs` | `pmcoder-write-implspec/scripts/` | 构建高保真原型，实测多画面与多视口布局 |
| `merge-unit-spec.mjs`、`rule-refs.mjs` | `pmcoder-write-implspec/scripts/` | 合并单元增量、定位业务规则、报告受影响活跃增量 |
| [check-baseline.mjs](../skills/pmcoder-init-codebase/scripts/check-baseline.mjs) `[--root <工作区>] [单元 ID ...]` | `pmcoder-init-codebase/scripts/` | 按初始化清单检查索引链接、唯一基准及类型格式。省略 ID 时检查全部活跃单元 |
| `check-specs.mjs [--root <工作区>]` | `pmcoder-archive-change/scripts/` | 基于 Markdown AST 校验主规范与归档目录的站内链接、标题锚点与索引一致性 |

[生产组件渲染](../skills/pmcoder-write-implspec/references/production.md) 与 [POC](../skills/pmcoder-poc/SKILL.md) 使用各自的工具和输入。业务主规范模板由归档和代码库初始化共用，位于 [pmcoder-archive-change/templates/](../skills/pmcoder-archive-change/templates/)。

## 维护者回归

在框架仓库根目录运行一条命令即可自动补齐各技能独立依赖并跑完全量回归（浏览器测试需要可用的 Chrome/Chromium，POC 测试需要 `uv` 与 Python，配置单测需要 `bun`）：

```sh
node skills/pmcoder/scripts/sync-skills.mjs
node skills/pmcoder/scripts/sync-skills.mjs --test
```

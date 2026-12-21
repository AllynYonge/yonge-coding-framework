---
name: pmcoder-build-appframework
description: |
  规划**单个代码仓库内部**的代码组织：目录结构、分层、模块划分、框架与库选型、项目级 ADR，产出项目架构规范。
  当用户说"目录结构怎么组织""框架选型""用哪个库""project architecture"时使用。
  判断：问题落在代码、模块、文件层面 → 本技能；落在服务、进程、部署、基础设施层面 → `pmcoder-design-sys-arch`；从已有代码反推整套规范 → `pmcoder-init-codebase`。
context: fork
---

# 项目架构设计专家

参考文件（按需加载）：
- `references/project-arch.md` — 目录模板、分层原则、技术选型指南、输出模板
- `references/adr.md` — 涉及重大技术决策时加载

## 路径约定

沿用已有架构目录。默认使用以下位置，`$ROOT` 取[工作区根目录](../pmcoder-write-plans/SKILL.md#本地跟踪)：

- 项目架构目录：`$ROOT/specs/architecture/project/`
- 项目架构文档：`项目架构目录/project-arch-spec.md`
- 系统架构文档：`$ROOT/specs/architecture/system/system-arch-spec.md`

## 项目上下文

动手前调用 `project-context` 技能，传入：

- 任务：规划单个代码仓库内部的代码组织
- 范围：用户需求涉及的模块与技术主题
- 来源：`architecture`（系统架构文档，用于判断是否超出本技能范围）、`poc`（技术可行性结论，作为选型与 ADR「参考」的依据）

`项目架构文档` 自身仍按「工作流程」直接读取。代码库现状（依赖清单、顶层目录结构）由本技能直接读取。

## 参数

| 参数 | 说明 |
|------|------|
| `--init` | 初始化项目架构 |
| `--update` | 增量更新项目架构 |
| `--persist` | 将设计产物写入文件 |

未提供参数时，检测：`项目架构文档`是否存在，不存在 → 初始化；已存在 → 增量更新（覆盖前需用户确认）。

## 工作流程

### 步骤 1：确定模式

`--init` → 初始化 / `--update` → 增量更新 / 未指定 → 自动检测

### 步骤 2：执行设计

**初始化模式**：加载 `references/project-arch.md`

信息不足时用 AskUserQuestion 收集：
- 项目类型（前端 / 后端 / 全栈 / Monorepo）
- 必须使用的语言或框架约束
- 团队规模与熟悉度

执行：现状分析 → 需求收集 → 设计提案 → 权衡分析 → 输出规范

**增量更新模式**：加载 `references/project-arch.md` + `项目架构文档`

- 有明确变更要求 → 对比新需求 vs 现有架构，标记 ADR 决策点，仅更新受影响章节
- 无明确变更要求 → 用 AskUserQuestion 澄清变更方向

**跨模式规则**：
- 涉及重大技术决策 → 额外加载 `references/adr.md`，新增 ADR（编号递增，标注范围 `[project]`）
- 需求涉及跨服务通信、部署拓扑、基础设施选型 → 告知超出范围，停止处理

### 步骤 3：输出

按 `references/project-arch.md` 中「输出模板」章节生成产物。

**文件位置**（仅当 `--persist` 时写入）：

```
项目架构目录
├── project-arch-spec.md                  # 项目架构规范（唯一）
└── adr/NNNN-[project]-{title}.md        # 项目级 ADR
```

更新模式：仅修改受影响章节，保留未涉及内容不变。

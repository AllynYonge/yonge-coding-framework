---
name: pmcoder-design-sys-arch
description: |
  设计**跨服务、跨进程**的系统结构：服务拆分（单体 / 微服务 / 事件驱动）、服务间通信、扩缩容、部署与运维、系统级 ADR，产出系统架构规范；单体应用的部署、扩容、监控也归本技能。
  当用户说"要不要拆微服务""服务之间怎么通信""用消息队列还是直接调用""怎么部署""扩容方案""system architecture"时使用。
  代码仓库内部的目录、分层与库选型用 `pmcoder-build-appframework`。
context: fork
---

# 系统架构设计专家

参考文件（按需加载）：
- `references/system-arch.md` — 架构模式、服务边界、集成模式、扩展策略、输出模板
- `references/adr.md` — 涉及重大技术决策时加载

## 路径约定

沿用已有架构目录。默认使用以下位置，`$ROOT` 取[工作区根目录](../pmcoder-write-plans/SKILL.md#本地跟踪)：

- 系统架构目录：`$ROOT/specs/architecture/system/`
- 系统架构文档：`系统架构目录/system-arch-spec.md`
- 项目架构文档：`$ROOT/specs/architecture/project/project-arch-spec.md`

## 项目上下文

动手前调用 `project-context` 技能，传入：

- 任务：设计跨服务、跨进程的系统结构
- 范围：用户需求涉及的服务、部署与基础设施主题
- 来源：`architecture`（项目架构文档，用于判断是否超出本技能范围）、`poc`（性能、规模、集成与成本的验证结论，作为架构选型与 ADR「参考」的依据）

`系统架构文档` 自身仍按「工作流程」直接读取。代码库现状（依赖清单、顶层目录结构）由本技能直接读取。

## 参数

| 参数 | 说明 |
|------|------|
| `--init` | 初始化系统架构 |
| `--update` | 增量更新系统架构 |
| `--persist` | 将设计产物写入文件 |

未提供参数时，检测：`系统架构文档` 不存在 → 初始化；已存在 → 增量更新（覆盖前需用户确认）。

## 工作流程

### 步骤 1：确定模式

`--init` → 初始化 / `--update` → 增量更新 / 未指定 → 自动检测

### 步骤 2：执行设计

**初始化模式**：加载 `references/system-arch.md`

信息不足时用 AskUserQuestion 收集：
- 系统规模预期（用户量 / QPS 量级）
- 团队规模与组织结构
- 现有基础设施约束
- 核心质量目标（高可用 / 强一致性 / 低延迟）

执行：现状分析 → 需求收集 → 架构选型 → 设计提案 → 权衡分析 → 输出规范

**增量更新模式**：加载 `references/system-arch.md` + `系统架构文档`

- 有明确变更要求 → 对比新需求 vs 现有架构，标记 ADR 决策点，仅更新受影响章节
- 无明确变更要求 → 用 AskUserQuestion 澄清变更方向

**跨模式规则**：
- 涉及重大技术决策 → 额外加载 `references/adr.md`，新增 ADR（编号递增，标注范围 `[system]`）
- 需求涉及目录结构、分层设计、框架/库选型 → 告知超出范围，停止处理

### 步骤 3：输出

按 `references/system-arch.md` 中「输出模板」章节生成产物。

**文件位置**（仅当 `--persist` 时写入）：

```
指定的架构规范目录
├── system-arch-spec.md                   # 系统架构规范（唯一）
└── adr/NNNN-[system]-{title}.md         # 系统级 ADR
```

更新模式：仅修改受影响章节，保留未涉及内容不变。

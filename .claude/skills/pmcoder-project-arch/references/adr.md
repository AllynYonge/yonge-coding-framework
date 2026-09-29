# 项目级架构决策记录（ADR）指南

> 本指南专用于 **项目架构（project-arch）** 范畴的 ADR，聚焦单个 repo 内部的代码组织决策。

## 什么是项目级 ADR

项目级 ADR 记录**单个代码仓库内部**的重要架构决策——目录结构、分层模式、框架/库选型、模块划分等——及其上下文和后果。

## 何时需要创建 ADR

**必须创建 ADR 的场景**：
- 应用框架选型（React vs Vue、NestJS vs FastAPI 等）
- 编程语言选择（TypeScript vs JavaScript 等）
- 分层模式变更（三层 → 洋葱架构、引入 DDD 等）
- 模块组织策略变更（按功能 vs 按技术层、Monorepo 策略等）
- 状态管理方案选型（Redux vs Zustand、Pinia vs Vuex 等）
- ORM / 数据访问层选型（Prisma vs TypeORM、Drizzle 等）
- 包管理 / 构建工具选型（pnpm vs npm、Vite vs Webpack 等）
- 测试策略选型（Jest vs Vitest、Testing Library vs Enzyme 等）
- 影响多模块的代码约定变更

**不需要 ADR 的场景**：
- 日常代码重构（不改变分层 / 模块结构）
- Bug 修复
- 小型功能添加（不引入新依赖或新模式）
- 临时性解决方案
- 跨服务通信、部署策略、基础设施选型（属于系统级 ADR）

## ADR 模板

### 标准模板

```markdown
# ADR-NNNN: [project] [决策标题]

## 状态

[Proposed | Accepted | Deprecated | Superseded by ADR-XXXX]

## 上下文

[描述导致此决策的背景和问题]
- 当前代码组织存在什么问题？
- 有哪些技术约束（团队熟悉度、已有依赖、性能要求）？
- 影响哪些模块 / 目录？

## 决策

[描述选择的方案]
- 我们决定采用什么方案？
- 为什么选择这个方案？

## 备选方案

### 方案 A: [名称]
**描述**：[简述]
**优点**：
- [优点1]
- [优点2]

**缺点**：
- [缺点1]
- [缺点2]

### 方案 B: [名称]
**描述**：[简述]
**优点**：
- [优点1]

**缺点**：
- [缺点1]

## 评估维度

| 维度 | 方案 A | 方案 B |
|------|--------|--------|
| 团队熟悉度 | | |
| 学习曲线 | | |
| 生态 / 社区 | | |
| 长期维护性 | | |
| 与现有代码兼容性 | | |

## 后果

### 正面影响
- [影响1]
- [影响2]

### 负面影响
- [影响1]
- [影响2]

### 风险与缓解
| 风险 | 缓解措施 |
|------|----------|
| [风险1] | [措施1] |

## 参考

- [技术可行性报告中对应假设的判定与证据（如有）]
- [相关文档链接]
- [技术博客]

## 日期

[YYYY-MM-DD]

## 作者

[姓名/团队]
```

### 简化模板（适用于小型决策）

```markdown
# ADR-NNNN: [project] [决策标题]

**状态**: [Proposed | Accepted | Deprecated]
**日期**: [YYYY-MM-DD]

## 背景
[1-2 句描述问题]

## 决策
[1-2 句描述选择]

## 理由
- [原因1]
- [原因2]

## 后果
- [正面影响]
- [需要注意的事项]
```

## 编号与命名规范

### 文件命名

```
项目架构关键决策(ADR)目录
├── 0001-[project]-use-typescript.md
├── 0002-[project]-adopt-nextjs-app-router.md
├── 0005-[project]-use-pnpm-monorepo.md
└── 0007-[project]-adopt-onion-architecture.md
```

### 编号规则

- 使用 4 位数字编号：0001, 0002, ...
- 编号全局递增（与系统级 ADR 共享编号空间，避免冲突）
- 编号只增不减（废弃的 ADR 保留编号）
- 被替代的 ADR 添加 "Superseded by" 标记

### 标题规范

| 决策类型 | 示例 |
|----------|------|
| 框架选型 | Use Next.js App Router for Frontend |
| 语言选型 | Use TypeScript for All Code |
| 分层决策 | Adopt Onion Architecture for Backend |
| 模块组织 | Organize Code by Feature Domain |
| 依赖选型 | Use Prisma as ORM Layer |
| 构建工具 | Use Vite for Build Tooling |
| 测试策略 | Use Vitest with Testing Library |

## 状态管理

```
Proposed ──▶ Accepted ──▶ Deprecated
                │
                └─────────▶ Superseded by ADR-XXXX
```

| 状态 | 说明 |
|------|------|
| **Proposed** | 提议中，待讨论 |
| **Accepted** | 已接受，正在执行 |
| **Deprecated** | 已废弃，不再适用 |
| **Superseded** | 被新 ADR 替代 |

## ADR 最佳实践

1. **及时记录**：决策时就写，不要事后补
2. **保持简洁**：说清楚问题和选择即可
3. **记录"为什么"**：最重要的是决策理由
4. **聚焦代码层面**：只记录影响 repo 内代码组织的决策；服务拆分、部署拓扑等系统级决策由 `[system]` ADR 覆盖
5. **版本控制**：ADR 放入代码仓库
6. **定期回顾**：检查过时的 ADR 并更新状态

# 系统级架构决策记录（ADR）指南

> 本指南专用于 **系统架构（system-arch）** 范畴的 ADR，聚焦跨服务/跨进程的整体系统结构决策。
> 单 repo 内部的代码组织决策请参考 `pmcoder-build-appframework` 技能。

## 什么是系统级 ADR

系统级 ADR 记录**跨服务/跨进程**的重要架构决策——架构模式、服务拆分、通信方案、部署策略、扩缩容方案、基础设施选型等——及其上下文和后果。单体应用的部署/扩容/监控决策也属此范畴。

## 何时需要创建 ADR

**必须创建 ADR 的场景**：
- 架构模式选择（单体 vs 微服务 vs 事件驱动 vs 混合）
- 服务拆分 / 合并决策
- 服务间通信方案选型（REST vs gRPC vs 消息队列 vs 事件流）
- 数据库引擎 / 存储方案选型（PostgreSQL vs MongoDB、S3 vs 本地存储等）
- 部署策略变更（容器化、K8s 编排、多区域部署等）
- 扩缩容策略（水平扩展、读写分离、分片、缓存层等）
- 安全策略变更（认证方案、API Gateway、零信任等）
- 基础设施选型（云厂商、消息中间件、监控方案等）
- 影响多团队 / 多服务的技术决定

**不需要 ADR 的场景**：
- 日常运维操作
- 单次故障修复
- 配置调整（不改变架构模式）
- 单 repo 内的目录结构、分层设计、框架/库选型（属于项目级 ADR）

## ADR 模板

### 标准模板

```markdown
# ADR-NNNN: [system] [决策标题]

## 状态

[Proposed | Accepted | Deprecated | Superseded by ADR-XXXX]

## 上下文

[描述导致此决策的背景和问题]
- 当前系统架构存在什么问题？
- 有哪些约束条件（规模、预算、团队、合规）？
- 影响哪些服务 / 组件？
- 涉及哪些利益相关者 / 团队？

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
| 可用性影响 | | |
| 性能 / 延迟 | | |
| 运维复杂度 | | |
| 成本（基础设施 + 开发） | | |
| 数据一致性 | | |
| 可扩展性 | | |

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

### 受影响的服务
| 服务 | 影响描述 | 改动程度 |
|------|----------|----------|
| [服务名] | [影响说明] | 高/中/低 |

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
# ADR-NNNN: [system] [决策标题]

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
系统架构决策(ADR)目录
├── 0003-[system]-use-postgresql-as-primary-database.md
├── 0004-[system]-implement-jwt-authentication.md
├── 0006-[system]-adopt-event-driven-for-orders.md
└── 0008-[system]-deploy-on-kubernetes.md
```

### 编号规则

- 使用 4 位数字编号：0001, 0002, ...
- 编号全局递增（与项目级 ADR 共享编号空间，避免冲突）
- 编号只增不减（废弃的 ADR 保留编号）
- 被替代的 ADR 添加 "Superseded by" 标记

### 标题规范

| 决策类型 | 示例 |
|----------|------|
| 架构模式 | Adopt Microservices Architecture |
| 服务拆分 | Extract Order Service from Monolith |
| 通信方案 | Use gRPC for Internal Service Communication |
| 存储选型 | Use PostgreSQL as Primary Database |
| 部署策略 | Deploy on Kubernetes with Helm Charts |
| 扩展策略 | Implement Read Replicas for User Service |
| 安全策略 | Implement JWT Authentication via API Gateway |
| 基础设施 | Use Kafka for Event Streaming |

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
4. **聚焦系统层面**：只记录影响服务间关系、部署拓扑、基础设施的决策；框架/库选型、目录结构等代码层面决策由 `[project]` ADR 覆盖
5. **标注影响范围**：明确列出受影响的服务和改动程度
6. **版本控制**：ADR 放入代码仓库
7. **定期回顾**：检查过时的 ADR 并更新状态

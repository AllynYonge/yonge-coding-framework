# 项目架构规范

> 由 2026-10-25-local-video-mixer-mvp 归档首次创建，其余章节待补充。
> 来源：[changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md#5.6 架构影响分析](../../../changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md#56-架构影响分析)

## 变更历史

| 日期 | 来源变更 | 变更说明 |
|------|----------|----------|
| 2026-10-25 | [local-video-mixer-mvp](../../../changes/archive/2026-10-25-local-video-mixer-mvp/proposal.md) | 首次创建：技术栈新增 `electron-store`；目录结构补充 `project.ts`、`slot.ts`、`clip.ts` |

## §1 技术栈

| 类别 | 选型 | 版本 |
|------|------|------|
| 应用配置 | electron-store | ^8 |

## §2 目录结构

```text
src/main/db/repositories/
├── project.ts
├── slot.ts
└── clip.ts
```

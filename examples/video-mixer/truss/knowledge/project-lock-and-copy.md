---
doc_type: knowledge
title: 渲染中工程的写操作统一在事务内拒绝
domain: engineering
tags: [pattern, constraint]
component: [mixer-service-project, mixer-service-export]
framework: [better-sqlite3]
status: active
created: 2026-12-28
updated: 2026-12-28
paths: [truss/specs/data-model.md]
evidence: [truss/specs/data-model.md]
dependencies: {}
---

# 渲染中工程的写操作统一在事务内拒绝

## 背景

导出把工程状态改为 `RENDERING` 后渲染在后台继续，编辑页同时仍可读取工程。此时若允许写操作，渲染使用的卡槽与片段数据会与数据库不一致。

## 要点

- 写操作在写事务内重新读取 `Project.status`，为 `RENDERING` 时返回 `ERR_PROJECT_LOCKED`，不依赖界面禁用按钮。
- 复制工程只读取源工程并写入副本，不改变源工程，`RENDERING` 状态下同样执行。
- 打开工程只读，`isValid` 与 `slotDurationsMs` 为运行时派生字段，不写入数据库。

## 适用边界

导出任务自身的状态回写（`RENDERING` → `EXPORTED` / `RENDER_FAILED`）不受该限制，由导出服务的结束处理完成。

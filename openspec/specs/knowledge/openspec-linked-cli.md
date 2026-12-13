---
doc_type: knowledge
title: "核对本地 OpenSpec CLI 与 PMCoder 定制能力"
domain: engineering
tags: [pitfall, best-practice]
component: [OpenSpec, PMCoder]
language: typescript
status: active
created: 2026-12-13
---

## 背景

本地链接的 CLI 从 `package.json` 读取版本号，从 `dist/` 执行命令。切换分支或合并后，两处可能对应不同提交。PMCoder 使用 `yonge` 分支提供的工件目录和归档产出。

## 要点

确认命令实际指向的仓库和分支。使用满足 `package.json` 中 `engines.node` 的 Node 版本，按锁文件安装依赖，再运行 `pnpm build`。构建会清空 `dist/`，须在测试前完成。

## 示例

在已配置的项目中运行 `openspec instructions create --json`，确认能返回项目根目录。选择一个活跃的 PMCoder 变更，分别检查 `openspec instructions proposal --change "<name>" --json` 的顶层 `schemaDir` 和 `openspec instructions archive --change "<name>" --json` 的 `archive.mode`、`archive.outputs`。模式应为 `outputs`，目录应指向本次变更使用的 schema。

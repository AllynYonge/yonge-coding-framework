# Changelog

本文件记录 Truss 的正式版本发布基线与对外可见变更。

## [1.0.0] - 2027-01-03

Truss 首个正式版本，提供面向编程 Agent 的按需专业方法、实时原文检索与确定性交付验收。

### 核心能力

- **CLI 与四大宿主原生接入**：支持 Node.js 24+，提供 `init`、`doctor`、`tool`、`context`、`change`、`impact`、`check` 七组顶层命令；支持 `codex`、`claude`、`pi`、`opencode` 四种宿主的自动识别、交互式选装、全局技能池（`--global`）、目录软链（`--link`）及受管指引防覆盖保护。
- **7 大领域、16 个随包专业技能与 16 个公开工具**：内置主技能 `truss` 与覆盖 `product`、`architecture`、`design`、`contracts`、`testing`、`review`、`quality` 的 16 个独立可分发专业技能，支持基于 `metadata.attach` 的阶段挂载与 `truss tool <id> <name>` 公开脚本直出。
- **统一变更模型与灵活 Schema 体系**：
  - `change.md` 作为单一事实源统一管理目标、起始基线、产物依赖快照、发布登记与验收证据；
  - 默认 `schema: auto`，随包提供 `feature`、`api-change`、`ui-change`、`data-migration`、`bugfix` 五套场景预设与通用模板 `default`，支持命名模板、固定文件清单、`auto.required` / `auto.rules` 项目护栏以及 `metadata.artifacts` 自定义产物注册。
- **规范增量合并与原子发布事务**：支持通过 `change stage` 登记整份业务规则与新增实现单元；`change publish` 先在隔离目录完整预演链接改写、单元与原型增量合并、规则写入及全库校验，通过后原子落盘并支持中断按原名恢复。
- **确定性影响分析、证据版本与独立复核**：`truss impact` 与 `truss check` 基于实际 Git 改动、基线与当前双版本 `truss/config.yaml` 计算必检项；按输入指纹与日志哈希缓存和复用证据，对公共契约与高影响变更强制 `reviewVersion` 绑定的独立复核回执；通过两层文件锁保障并发安全。
- **实时原文检索与知识防漂移**：`truss context` 无索引缓存实时扫描生效规范、项目知识、POC 报告、存量文档与历史变更；自动核对知识条目的 `evidence` 文件存在性与 `package.json` 依赖版本，在检索、变更验收与发布阶段输出非阻断漂移提示（`needsReview`、`affectedKnowledge`、`staleKnowledge`）。
- **内置设计系统与视觉 QA 工具链**：随包提供 `design-styles` 构建、字体本地化、本地预览、网页交互 QA（`web-qa`）、排版/色觉检测（`style-detect`）以及页面单元规范原型构建与多视口布局测量（`build-view-prototype`、`check-view-layout`）。
- **1.0.0 完整文档体系**：按「入门 → 场景指南 → 参考手册 → 原理与扩展」四层建立文档中心（[docs/README.md](docs/README.md)），并配套文档站内链接与代码清单一致性校验测试。

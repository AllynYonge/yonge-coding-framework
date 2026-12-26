---
name: pmcoder
description: 根据自然语言目标选择专业方法，查询项目约束与任务，按实际变更执行影响分析和交付验收。
---

按用户目标和授权范围行动。普通小修直接实现并验证。用 `pmcoder skill` 查找动作，按需读取 `pmcoder skill <id>` 的 inputs 和 method。单项设计交付指定产物与验证依据，完整规范驱动开发选 sdd。

用 `pmcoder context [query] --path <path>` 定位有效约束和经验，按需省略路径。核对原文、调用方和适用条件，遇到 needsReview 重新验证依据。结构引用项目原生契约。

持续跟踪用 `pmcoder task create <name> --goal <目标>`。用 `pmcoder task list` 查进度，用户指定续做时用 `pmcoder task show <name>` 核实目标和证据。候选设计放在任务目录，待生效规则用 `pmcoder task stage <name> --spec <file.md>` 准备草稿。

交付改动前用 `pmcoder impact` 核实影响与 unresolved，用 `pmcoder check` 读取已有证据，`pmcoder check --run` 执行授权检查。跟踪任务时给 impact 和 check 追加 `--task <name>`。高影响或用户指定复核时加 `--review` 执行检查，按 independent-review 方法交独立复核者核验本次 reviewVersion。检查通过后用 `pmcoder task finish <name>` 发布跟踪任务，核对生效原文。报告实测结果与缺口。

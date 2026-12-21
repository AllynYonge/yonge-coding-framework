---
name: pmcoder-engineering
description: |
  根据工程问题查找、组合和改进可复用模式。设计、规划、实施与验收需要专业判断时按需使用；验证发现可复用经验、反例或规则缺口时自动复盘。也可直接说“查找工程模式”“复盘本次任务”“提炼工程模式”或“更新工程模式 <ID>”。
---

# 工程模式

## 选用

1. 从当前操作、失败条件和要保护的结果提取问题。结合 `project-context` 提供的实际代码、已确认决策和项目经验。只查找或讨论时保持只读。
2. 优先对照下方「模式索引」按适用条件匹配，点名 ID 时直接定位对应文件，只读命中项；索引未命中但用户显式点名某个 ID 时，再在 `patterns/` 根目录及下一层分类目录按文件名补查一次。文件名去掉 `.md` 即稳定 ID，跨分类唯一；若同一 ID 命中多处，列出路径并暂停更新。无匹配就沿用项目依据，点名的模式缺失需说明。
3. 合并适用要求，去重并核对项目约束。影响结果的冲突先指出依据和待决项。向调用方交付「模式 ID → 本次决定 → 可复现的验证与预期」。按需写入已有设计或任务正文；文件引用字段只指向项目内获准引用的资料。

## 模式索引

| 模式 ID | 适用条件 | 文件 |
|---|---|---|
| `safe-retry` | 操作含数据写入且可能在生效后、确认前中断，重试会产生重复副作用 | [patterns/execution/safe-retry.md](patterns/execution/safe-retry.md) |
| `library-extension-contract` | 修改公共库公开 API、插件/扩展发现机制或多依赖方使用的基础框架 | [patterns/contracts/library-extension-contract.md](patterns/contracts/library-extension-contract.md) |
| `cli-automation-contract` | 设计或改造命令行工具、校验脚本及面向自动化代理/CI 调用的入口程序 | [patterns/contracts/cli-automation-contract.md](patterns/contracts/cli-automation-contract.md) |
| `agent-workflow-contract` | 设计或改造 AI Agent 技能、多技能编排工作流及提示词与脚本协作边界 | [patterns/contracts/agent-workflow-contract.md](patterns/contracts/agent-workflow-contract.md) |

## 迭代

- **自动**：实际验证或复验后，若发现方法遗漏、误用、反例或可迁移的新解法，由当前主代理就同一证据复盘一次。普通成功、只读任务和模式维护本身不触发写入。
- **手动**：收到“复盘本次任务”时给出结论和建议；“提炼工程模式”或“更新工程模式 <ID>”对指定材料执行下列步骤。未指定材料时使用当前任务的实际证据。

1. **核实**：还原触发条件、原判断、实际结果与复验依据。只有猜测时说明缺少的验证，停止写入。项目独有的路径、参数、决策交给 `project-context` 沉淀。
2. **比较**：检查相同问题的已有模式。覆盖充分则结束；反例成立时收窄适用条件并补验收；同一问题补原文件。独立问题按工程主题归入 `patterns/<分类>/<ID>.md`，例如 [execution/safe-retry.md](patterns/execution/safe-retry.md)。分类不明确时可直接放在 `patterns/<ID>.md`。只保留可跨项目复用的结论。
3. **更新**：在获准维护的模式源码目录内直接编辑，写清标题、适用、决策、实施与验证；新增、删除、移动模式文件或调整适用条件时，同步更新上方「模式索引」表。写前重读，保留已有 ID 和无关内容。共享库超出授权或只读时，交付建议文本与目标路径。不得把项目私有信息写进共享模式。
4. **复验**：按原问题重新检索，检查命中后能指导实际修复，再用一个不适用的反例检查边界。复跑相关验证，同级存在 `pmcoder` 技能时运行 `node "<pmcoder 目录>/scripts/sync-skills.mjs" --check` 核验索引与文件一致；未通过则继续修订或报告阻塞。再次应用相同证据应无新增内容。报告实际变更的 ID、路径、依据与复验结果。

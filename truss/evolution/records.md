# 框架改进记录

> 由 `framework-evolve` 技能维护，平时不加载到常驻上下文。状态流转：`观察中` → `试用中` → `已正式采纳` / `已拒绝`。

## 试用中

- **[EV-001] 建立外部资料驱动的框架完善流程与记录机制**
  - 来源：2027-01-01 讨论及 [yetone 工作流分享](https://x.com/yetone/status/2109855710444237018)、[wquguru magpie 分析](https://x.com/wquguru/status/2109650264601117141)
  - 实施日期：2027-01-01
  - 到期日期：2027-01-15
  - 改动：新增 `truss/knowledge/2027-01-01-truss-evolution-principles.md`、`skills/framework-evolve/SKILL.md`、`skills/framework-evolve/scripts/review-usage.mjs`、`truss/evolution/records.md`，并在 `scripts/sync-skills.mjs` 注册仓库自用链接。
  - 回退条件：连续 3 次基于外部资料完善框架或复盘清理时，若该技能未能有效减少重复讨论、未能带来实际精简或高质量改进，则简化或移除。

## 观察中

- **[EV-002] 强化验收测试有效性检查与未执行项显式报告** | Seen 1×
  - 来源：[wquguru magpie 分析](https://x.com/wquguru/status/2109650264601117141)（Red/Break check 与显式列出 `Not run`）
  - 思路：在 `truss-testing` 与 `truss-review` 中明确要求新增回归测试须在撤回修复后实际失败，验收报告必须显式列出未执行的检查项，避免静默跳过。
  - 纳入条件：下次针对测试或验收环节迭代时立项实施。

- **[EV-003] 高噪音扫描与外部信息输入的前置低成本模型筛选** | Seen 1×
  - 来源：[yetone 工作流分享](https://x.com/yetone/status/2109855710444237018)（先用低成本模型筛选相关反馈再进入主循环）
  - 思路：大范围扫描或外部信息分诊前先用轻量模型过滤无关内容，降低主模型上下文与 token 消耗。
  - 纳入条件：在真实多 Agent 协作或大仓库检索中再次遇到明显 token 浪费问题时立项。

## 已正式采纳

<!-- 格式：- **[EV-xxx] 标题** | 来源：... | 确认日期：YYYY-MM-DD | 依据：... -->

## 已拒绝

- **[EV-004] 在框架内内置社媒监听与全自动高频发版循环**
  - 来源：[yetone 工作流分享](https://x.com/yetone/status/2109855710444237018)
  - 拒绝原因：GitHub/Discord/X 社区监控与高频自动发布属于具体产品的持续运营工作流，超出通用编程框架的职责范围。
  - 重新评估条件：仅当 `yonge-coding-framework` 的定位明确扩展到产品持续运维与社区运营层时重新评估。

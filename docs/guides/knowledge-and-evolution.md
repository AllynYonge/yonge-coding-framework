# 项目决策、知识防漂移与能力演化

大多数代码仓里的文档写完就过时。Truss 用一套**实时原文检索 + 自动漂移告警 + 四层能力回流**机制，让项目知识和工程方法随着每次真实交付持续进化。

---

## 一、项目资料的唯一归属

在 Truss 中，每类事实只维护在一个地方，避免“同一条规则写两遍、改了一处忘另一处”：

| 事实类型 | 维护位置 | 说明 |
|---|---|---|
| 已生效的跨模块业务规则与单元主规范 | `truss/specs/` 与 `truss/specs/index.md` | 通过 `truss change publish` 正式生效 |
| 跨任务复用的项目目标、决策原则与实测经验 | `truss/knowledge/` | 附证据路径、依赖版本与失效条件 |
| 技术可行性、性能与集成实验结论 | `truss/poc/<主题>/poc-report.md` | 独立于业务代码改动，不使业务验收证据过期 |
| 接口结构、表结构、Schema 与类型定义 | 项目原生 OpenAPI、IDL、迁移、源码 | **留在工程原处**，`truss/` 文档通过相对链接引用 |
| 进行中的候选设计与规则草稿 | `truss/changes/<名称>/` | 发布前仅作候选，归档后移入 `changes/archive/` |

---

## 二、存量项目零阻力接入

已有项目不需要为了用 Truss 重写现有文档。`truss context` 天然覆盖项目原有资产：

| `--source` | 扫描范围 | 说明 |
|---|---|---|
| `spec` | `truss/specs/**/*.md` | 正文非空且 `status` 为 `effective` 或缺省 |
| `knowledge` | `truss/knowledge/**/*.md` | `status` 为 `active`、`effective` 或缺省 |
| `poc` | `truss/poc/*/poc-report.md` | 沿报告中的相对链接追溯实验轮次与原始附件 |
| `project` | `**/README*.md`、`**/{docs,handbook,adr}/**/*.md` | 直接读取存量 README、docs、handbook 与 ADR（Git 项目仅读可见文件） |
| `change` | `truss/changes/**/*.md` | 包含活跃与已归档变更（默认不扫，需 `--source all` 或 `--change <名称>`） |

`truss context` 不建索引缓存，每次查询实时扫描文件并提取标题、正文、路径与相对链接——**文档一改或一删，下次查询立刻反映最新状态**。

---

## 三、做取舍前如何正确查上下文

### 1. 先查全局决策，再查局部约束

面对需要权衡的设计或改造，遵循两步检索顺序（避免只看局部文件而违背项目级目标）：

```sh
# 第一步：不加 --path，用业务对象与预期结果查跨模块目标与原则
truss context 导出 渲染稳定

# 第二步：按目标文件路径查局部规范与历史踩坑
truss context --path src/orders/refund.ts --limit 5

# 按需查历史实验或某次变更
truss context --source poc 幂等
truss context --change refund 退款上限
```

限定 `--path <文件>` 时，命中信号有四种：文件头 `paths` glob 匹配、正文相对链接指向该文件、正文直接提到该路径、文档本身就是该路径。

拿到结果后，按 `path` 和 `line` 打开原文，顺着 `references` 核对相邻权威定义（如源码、OpenAPI、测试），不把摘要当成最终依据。

---

## 四、知识防漂移机制（`needsReview` 与发布联动）

写进 `truss/knowledge/` 的经验最怕“库升级了、测试删了、代码重构了，文档还在误导 Agent”。

### 1. 给知识条目标注可机检的依据

```yaml
---
title: 退款金额舍入与币种精度
status: effective
paths: [src/orders/**]
tags: [refund, money]
evidence: [test/orders/refund-rounding.test.mjs]
dependencies:
  decimal.js: '^10.4.0'
---

## 结论与适用条件
统一采用银行家舍入并在落库前按币种最小单位取整。

## 失效条件与复验
升级 `decimal.js` 主版本或新增零小数位币种时，重跑 `evidence` 所列测试。
```

### 2. 三处自动漂移提醒

CLI 会在以下三个节点自动核对每条生效知识的依据（不阻断验收，但明确指出风险）：

1. **`truss context` 检索时**：
   - 若 `evidence` 列出的文件已不存在（`missing-evidence`），或 `dependencies` 里的版本与项目根 `package.json` 声明不一致（`dependency`），该条结果的 `needsReview` 为 `true`，`reviewReasons` 给出具体变化。
2. **`truss check --change <名称>` 验收时**与 **`truss change publish <名称>` 发布时**：
   - 返回 **`affectedKnowledge`**：`paths` 或 `evidence` 命中本次改动文件列表的生效知识（含 `path`、`title`、`matchedFiles`）；
   - 返回 **`staleKnowledge`**：当前已触发复核原因的生效知识（含 `path`、`title`、`reviewReasons`）。

### 3. 处理过期知识

遇到 `needsReview`、`affectedKnowledge` 或 `staleKnowledge` 时：
- 重跑对应测试或对照最新代码核实结论是否依然成立；
- 结论更新时**直接编辑同一份原文**，并更新 `evidence` / `dependencies`；
- 整条知识不再适用时，将文件头改为 `status: deprecated`（此后检索自动忽略）；
- 用原业务关键词重跑一次 `truss context`，确认能搜到现行结论且不再命中过期内容。

---

## 五、四层能力回流与自我演化

当一次实测失败、代码复核返工或用户纠偏暴露出真实问题时，Truss 拒绝“只在提示词里加一句提醒”，而是按根因归属把经验沉淀到对应的唯一层级：

| 问题性质 | 沉淀层级与位置 | 典型做法 |
|---|---|---|
| **仅属于当前项目的事实、约定或依赖坑** | 第 1 层：`truss/knowledge/` 或项目原文档 | 写入触发条件、结论、证据路径与失效条件；业务规则走 Change 发布到 `truss/specs/` |
| **同类缺陷或复核返工在业务仓独立发生 >= 2 次** | 第 2 层：机器护栏（`mistake-to-guard`） | 在 `verifying`/`publishable` 阶段由 `suggestedSkills` 提示调用；按「架构消除 → 类型限制 → Lint/静态检查 → 行为测试」顺序转为机器拦截 |
| **跨项目通用的工程不变量与反例** | 第 3 层：工程模式库（`truss-engineering`） | 提炼到 `patterns/<分类>/<ID>.md`（如 `safe-retry`、`cli-automation-contract`），并在 `SKILL.md` 模式索引登记适用条件 |
| **专业技能遗漏判断，或校验器放过确定性反例** | 第 4 层：技能源码或校验脚本 | 修改对应 `SKILL.md` / `references/` 或修复检查器并补回归用例（仅有安装副本时交付可直接采纳的修订建议） |

### 使用 `truss-engineering` 工程模式库

开发过程中遇到典型工程难题（例如写操作生效后确认丢失、设计面向 CI/Agent 的 CLI、修改公共库扩展契约），可直接让 Agent 查找或复盘模式：
- “查找工程模式：订单扣款成功但回调丢失，如何安全重试？”
- “复盘本次任务，把可复用的工程结论提炼为工程模式。”

内置的 5 个通用工程模式列表见 [专业技能与公开工具参考 — 内置工程模式](../reference/skills-and-tools.md#内置工程模式truss-engineering)。

> 维护克制原则：普通的顺利交付到此结束，不为没有实测证据的猜测写入知识或模式；同一份失败证据只复盘一次。

# PMCoder 工作方式与脚本参考

## 从目标到结果

[导航](../skills/pmcoder/SKILL.md)读取相关上下文，选择当前需要的能力。讨论以答案为终点；开发以实际运行结果和交付要求为依据。重要取舍、权限边界和缺失事实先核实。项目既有约定、用户指定文件与实际代码决定资料的位置和内容。

| 场景 | 可选依据 | 验证重点 |
|---|---|---|
| 脚本修复 | 报错、现有测试 | 复现与回归 |
| 框架或库重构 | [技术设计](../skills/pmcoder-shape-change/templates/design.md) | 接口兼容、迁移、恢复 |
| CLI | 命令示例、输入输出约定 | 正常与错误输入、退出码 |
| 业务功能 | 需求、页面与服务规范、原型、数据和接口 | 业务规则、调用契约、交互与回归 |
| 技术验证 | 假设、阈值与实验记录 | 真实依赖、样本和结果可复核 |

## 整个架构的运行关系

箭头表示信息流。按当前目标选用图中需要的技能，简单任务可直接完成和验证。

```mermaid
flowchart TD
    goal[用户目标] --> nav[pmcoder]
    nav --> context[project-context]
    nav --> engineering[pmcoder-engineering]
    context --> facts[项目事实与已有决策]
    engineering --> patterns[适用的工程模式]
    facts --> basis[当前任务的研发依据]
    patterns --> basis
    basis --> general[通用研发技能]
    basis --> special[专项研发技能]
    general --> design[技术方案设计]
    general --> plan[任务规划]
    general --> apply[实施与审查]
    general --> poc[POC 技术验证]
    special --> product[PRD 与原型]
    special --> contract[API 与数据模型]
    special --> spec[实现规范]
    special --> cases[测试用例]
    design --> result[实际研发成果]
    plan --> result
    apply --> result
    poc --> result
    product --> result
    contract --> result
    spec --> result
    cases --> result
    result --> verify[依据实际交付要求验证]
    verify --> archive[按需归档与知识沉淀]
    verify -. 发现反例或可复用解法 .-> engineering
```

### 工程模式的使用与迭代

[project-context](../skills/project-context/SKILL.md) 提供项目事实和已有决策。[pmcoder-engineering](../skills/pmcoder-engineering/SKILL.md) 从 `patterns/` 根目录及其下一层分类目录选择可复用的方法。文件名去掉 `.md` 即模式 ID，跨分类唯一。分类用于组织文件，移动分类时保留 ID。交接时带上模式 ID、本次决定和验证预期，跨会话时写进已有设计或任务正文。

例如，[safe-retry](../skills/pmcoder-engineering/patterns/execution/safe-retry.md) 可以指导两种任务：

- 退款回调重复到达：业务规则明确同一退款只入账一次，接口和数据设计确定去重依据，测试重复投递后核对金额。
- 规范合并中断：技术设计确定如何识别已写入的文件，恢复时只补齐缺项，重跑后核对新增行数和手工改动。

验证发现可迁移的新解法或反例时，主控自动复盘。同一证据只处理一次。项目特有的结论留在项目知识库；可复用的经验先查重，在授权范围内修订或新增模式，再用原问题和反例复验。无需先归档。

| 手动请求 | 预期行为 |
|---|---|
| `查找工程模式：写入后中断，怎样避免重复生效？` | 返回适用模式及本次可执行的验证建议 |
| `复盘本次任务` | 只给出已有覆盖、缺口及建议 |
| `提炼工程模式` | 从实测材料提炼可复用方法，已有覆盖时结束 |
| `更新工程模式 safe-retry，依据本次复验结果` | 核实证据，修订对应模式并报告依据和复验结果 |

## 跟踪和恢复

[本地工作区](../skills/pmcoder-write-plans/scripts/workspace.mjs) 从项目根目录运行。`PMCODER_ROOT` 指向项目内的工作区子目录，默认 `openspec`。更名时将原目录整体移到新位置，在项目环境中设置一次该变量，所有会话沿用。脚本只读选定目录。目标、交付承诺与验证依据写在 `tasks.md` 或其引用的设计中。复选框记录进度，验收还要核对审查与运行证据。

[规划技能](../skills/pmcoder-write-plans/SKILL.md)统一维护格式、示例和校验工具。将 `PLANS` 设为已安装的 `pmcoder-write-plans` 目录，首次使用运行 `npm ci --prefix "$PLANS/scripts"`。

```sh
node "$PLANS/scripts/workspace.mjs" list
node "$PLANS/scripts/workspace.mjs" create "<name>"
# 在返回的 changeRoot 下编写 tasks.md 后查询
node "$PLANS/scripts/workspace.mjs" status "<name>"
```

引用活跃增量规范时，安装 `pmcoder-write-implspec/scripts/` 的依赖，并在检查命令后追加 `--implspec-dir "<pmcoder-write-implspec 目录>"`。

[计划示例](../skills/pmcoder-write-plans/references/examples.md)包含普通和分组格式。任务检查报告 `ok`、`errors`、`total`、`done` 和 `groups`。有效计划返回本批候选 `ready` 与等待原因 `blocked`。仅在已声明写入文件和前置依赖时允许并行。无前置依赖可写 `依赖：无（可并行）`。任一字段省略时该项单独执行。实际派发前核实共享资源、隐含依赖和上游审查。`coverage.unmapped` 列出未引用的用例，`sceneCoverage` 按原型列出画面引用和遗漏。两者只衡量计划覆盖。真实验收使用项目测试和 [运行中页面对照](../skills/pmcoder-write-plans/references/ui-fidelity.md)。批次选择、阻塞处置、复审及跨会话证据见 [执行协议](../skills/pmcoder-subagent-apply-change/references/execution.md)。

## 资产同步和归档

长期资料沿用项目自己的目录。比如工具的参数说明可在 README，架构决策可在 docs，业务模块可维护 `openspec/specs/features/`。只同步发生变化的事实。

按 [归档技能](../skills/pmcoder-archive-change/SKILL.md) 核对验证结果和授权。授权和预检通过后运行 `node "$PLANS/scripts/workspace.mjs" archive "<name>"`，按 status 使用相同的增量参数。任务检查通过且全部勾选才会移动到 `changes/archive/YYYY-MM-DD-<name>/`，同名历史阻止移动。PMCoder 页面和服务采用[业务资产同步](../skills/pmcoder-archive-change/references/feature-spec-sync.md)，由专业脚本预检，保存历史后生成永久相对链接。每个归档单元写入主规范时都使用 `archive-progress.json` 恢复。普通历史归档和只读预检无需进度文件。

## 工具位置

使用 Node.js 24，在对应技能的 `scripts/` 目录执行 `npm ci`。环境自检位于 [pmcoder](../skills/pmcoder/scripts/)，单元规范和原型工具位于 [pmcoder-write-implspec](../skills/pmcoder-write-implspec/scripts/)。

| 工具 | 用途 |
|---|---|
| `doctor.mjs [--root <项目>]` | 检查跟踪项目、运行环境和可选工具 |
| `check-view-format.mjs`、`check-service-format.mjs` | 检查单元规范结构、增量与规则引用 |
| `build-view-prototype.mjs`、`check-view-layout.mjs` | 构建原型，测量不同画面与视口的布局 |
| `merge-unit-spec.mjs`、`rule-refs.mjs` | 合并单元、定位业务规则、报告其他受影响增量 |

[生产组件渲染](../skills/pmcoder-write-implspec/references/production.md) 与 [POC](../skills/pmcoder-poc/SKILL.md) 使用各自的工具和输入。业务主规范模板由归档和代码库初始化共用，位于 [pmcoder-archive-change/templates/archive/](../skills/pmcoder-archive-change/templates/archive/)；专业设计模板由所属技能维护。

## 维护者回归

在框架仓库根目录运行。浏览器测试需要可用的 Chromium，实验测试需要 uv 和 Python。测试在临时项目中执行。

```sh
plans=skills/pmcoder-write-plans/scripts
npm ci --prefix "$plans"
npm test --prefix "$plans"
npm ci --prefix skills/pmcoder/scripts
npm test --prefix skills/pmcoder/scripts
scripts=skills/pmcoder-write-implspec/scripts
npm ci --prefix "$scripts"
npm test --prefix "$scripts"
npm run test:workflow --prefix "$scripts"
uv run --with pyyaml python -m unittest discover -s skills/pmcoder-poc/tests
```

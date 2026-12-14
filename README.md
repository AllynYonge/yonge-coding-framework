# Yonge Coding Framework

基于 OpenSpec 规范驱动（Spec-Driven）的 AI 研发工作流框架。通过 `pmcoder` 系列技能将产品研发全生命周期拆解为职责独立、单点交接的阶段，覆盖从项目基线建立、需求追问收敛、技术可行性验证、架构与视觉设计、技术规约编写，到任务拆解、子代理并行编码、自动化测试与主规范归档的完整闭环。

---

## 核心工程机制

`pmcoder` 先核对用户目标、现有行为和相关变更。已有变更按当前配置继续。局部纠错在预期明确、没有相关变更且长期规范仍准确时，直接修复、回归验证并独立审查。需要改变业务规则或对外契约时，按影响范围[动态规划](docs/pmcoder-dynamic.md)。

| 想改什么 | 维护位置 |
|---|---|
| 本次需要哪些文档和原型 | [需求技能](skills/pmcoder-write-prd/SKILL.md#动态变更的交付建议)对照主规范和代码提出建议，[导航技能](skills/pmcoder/SKILL.md#动态规划)记录确认结果 |
| 工件依赖、负责技能和审核要求 | [schema.yaml](openspec/schemas/pmcoder-spec-driven/schema.yaml) 的 `artifacts`、`dynamic` 和 `archive` |
| 何时询问用户、如何设计和审查 | [导航技能](skills/pmcoder/SKILL.md)和负责产物的技能 |
| 产物长什么样 | [文档模板](openspec/schemas/pmcoder-spec-driven/templates/) |
| 文件解析、依赖计算、版本检查与批量写回 | [公共脚本](openspec/schemas/pmcoder-spec-driven/scripts/)，运行环境为 Node.js 24 |
| 原型、实验、测试执行和归档的专属工具 | [技能脚本索引](docs/pmcoder-dynamic.md#技能脚本)，入口与测试随技能安装 |

### 1. 单一导航入口与单点产物交接
- **无状态导航**：`pmcoder` 作为总入口，每次执行时实时读取 OpenSpec 变更状态与磁盘文件现状，按依赖关系定位第一个未满足的前提并调用对应技能；`pmcoder` 自身不编写任何规范文档、设计稿或业务代码。
- **单点写入边界**：每份文档、画布设计稿与代码文件均由唯一所属技能负责写入，上下游技能仅通过标准工件与固定章节编号交接。

### 2. 全链路编号与单处定义契约
框架通过一套跨文档的唯一编号体系实现从业务需求到代码与测试的精确追溯，遵循**单处定义、编号引用**原则：

```text
业务能力 (CAP-x) & 业务规则 (CAP-x/BR-xx) & 验收要点 (CAP-x/AC-xx)  [proposal.md]
  ├─→ 功能实现单元 ({domain}-{dev-type}-{feature})                    [proposal.md 5.1 & feature-index.md]
  │     ├─→ 页面单元 (view): 页面与弹窗 (PAGE-xxx) / 状态画面 (PAGE-xxx@状态键) / 界面元素标注 (组件名.元素键) / 用户操作事件 (E-组件缩写-序号)
  │     └─→ 服务单元 (service): 核心业务逻辑编号 (SVC-xxx)
  ├─→ 共享状态枚举英文标识 & 核心数据实体英文名 (PascalCase) / 字段名 (camelCase) [proposal.md 第 3 章 & 5.3]
  │     ├─→ 数据模型规约 (snake_case 物理表字段 & Mermaid ER 图)      [data-model.md]
  │     └─→ 接口规约 (REST API 端点 / Electron IPC capability.action) [api.md / ipc.md]
  ├─→ 测试用例规约: 用户场景 (S-001) → TC-{场景}.FT/ET.{序号}、TC-ST/BT/IT.{序号} [testcase.md]
  └─→ 实现任务清单: - [ ] N.M 任务 (含 文件 / 依赖 / 引用锚点 / 技能 / 验证)    [tasks.md]
```

- **禁止重复抄写规则**：`proposal.md` 已定义的业务规则（`CAP-x/BR-xx`）与共享状态流转，下游 `spec.md` 只填写编号引用；归档时由合并脚本自动将裸写的 `CAP-x/BR-xx` 改写为指向归档 `proposal.md` 的永久相对链接。
- **跨单元命名锁定**：`proposal.md` 第三章锁定共享状态枚举英文标识，5.3「数据实体概要」锁定核心实体英文名与业务字段英文名，同批次所有 `view` 规范、`service` 规范、数据模型与接口规约逐字对齐。

### 3. 实现单元双轨制与增量规范（Delta Spec）
- **实现单元分类**：
  - **`view`（页面）**。独立页面或视图对应一个单元。页面规范分 6 章。需要验证画面时交付 `prototype.html`，用 `data-anno` 关联第 5 章，点击 `CAP-x/BR-xx` 可查看业务规则。
  - **`service`（服务）**。一个内聚的服务模块对应一个单元。服务规范包含概述、调度与容错、核心业务逻辑 `SVC-xxx`。
  - 两种单元都可按确认的范围直接交付任务。需要补充行为或协作细节时才写 `spec.md`。
- **增量规范与原型合并**：
  - 已上线的实现单元在 `openspec/specs/features/{module}/units/{unit-id}/` 下维护当前有效的主规范 `spec.md` 与主原型 `{unit-id}.html`。
  - 迭代已有单元时，`pmcoder-write-implspec` 只编写标题带 `（增量）` 的增量规范（支持表格逐行 `新增/修改/删除/锚点` 合并、`diff` 代码补丁块、章节级 `（整节替换）/（新增）/（删除）`）以及仅含新增与受影响画面的增量原型（`requiredScenes`）。
  - 归档时由 `merge-unit-spec.mjs`、`check-view-format.mjs`、`check-service-format.mjs` 与 `build-view-prototype.mjs` 自动校验并合并回主规范与主原型，同时检测其他活跃变更中受影响的过期增量（`staleDeltas`）。

### 4. 独立子代理（Subagent）与构建脚本验证闭环
框架在关键节点通过不继承父会话历史的独立子代理与确定性脚本消除盲区：

| 阶段 | 所属技能 | 子代理 / 脚本机制 | 闭环作用 |
| :--- | :--- | :--- | :--- |
| **需求查证** | `pmcoder-write-prd` | `agents/fact-finder.md` | 追问中遇到行业术语、平台规则、竞品做法时后台只读检索外部网络与本地知识库，基于事实给出推荐答案 |
| **需求挑战** | `pmcoder-write-prd` | `agents/{value-auditor,solution-prosecutor,logic-stress-tester}.md` | 围绕「价值与投入」「方案有效性」「逻辑完备性」三维度并行质询，执行最多 3 轮「质询 → 反思修正 → 再评估」，仅搁置分歧交用户裁决 |
| **方案校验** | `pmcoder-write-prd` | `openspec/schemas/pmcoder-spec-driven/scripts/check-doc.mjs` | 由 `advance` 自动校验能力清单、详述与验收要点覆盖、实现单元 ID 格式、未决标记及模糊词 |
| **技术探针** | `pmcoder-poc` | `poc/runner.py` + 独立评审子代理 | 执行器管理轮次（`begin / run / record`）、环境变量脱敏、数值阈值校验与验证库管理；独立评审子代理关闭轮次并判定 `passed / failed / insufficient` |
| **实现规范** | `pmcoder-write-implspec` | `check-view-format.mjs` + `check-service-format.mjs` + `build-view-prototype.mjs` + `merge-unit-spec.mjs` | 校验章节表头、事件与标注闭环、`CAP-x/BR-xx` 存在性、视觉依据可编译性、无行内 `style` 及增量合并正确性 |
| **规范与原型审核** | `pmcoder-write-implspec` | `agents/{view,service}-spec-reviewer.md` | 独立审核单元规范。交付原型时，页面审核者同时核对规范、画面与视觉依据 |
| **编码与审查** | `pmcoder-subagent-apply-change` | `pmcoder.mjs tasks` (`task-plan.mjs`) + `implementer-prompt.md` + `code-quality-reviewer-prompt.md` | 脚本按依赖和文件范围计算批次并将组审查哈希绑定于 `.pmcoder/state.json`；单任务或紧耦合组在当前会话直改，独立批次派发隔离子代理并完成组审查与终审 |
| **归档合并** | `pmcoder-archive-change` | `archive-plan.mjs` + `archive-sync.mjs` + `merge-unit-spec.mjs` + `build-view-prototype.mjs` | 合并增量至主规范库、支持无单元主规范的轻量 `tasks` 单元归档、重写规则引用链接、重新构建主规范原型，并在完成时清理 `.pmcoder/` 与回收无引用的 `pmcoder-auto-*` |

---

## 全流程研发视图

```mermaid
flowchart TD
    Entry(["pmcoder"]) --> Route{"核对目标、已有行为和活跃变更"}
    Route -->|"只查进度"| Status["只读展示进度和下一步"]
    Route -->|"无相关变更，局部恢复既定行为"| Fix["直接修复、回归验证和独立审查"]
    Fix -->|"发现影响扩大"| Route
    Route -->|"已有相关变更"| Resume{"核实当前计划、审核与进度"}
    Resume -->|"需修订范围"| Scope
    Resume -->|"规划未完成"| Gates
    Resume -->|"已可实施"| Apply
    Resume -->|"任务完成"| TestRunner
    Route -->|"新需求"| Baseline{"1. 项目基线检查"}
    Baseline -->|"已有业务代码但无规范"| InitCodebase["pmcoder-init-codebase<br/>逆向生成项目规范体系"]
    Baseline -->|"基线就绪"| ReqCheck{"2. 技术前提与初始化"}

    InitCodebase --> ReqCheck
    ReqCheck -->|"存在未验证技术假设"| POC["pmcoder-poc<br/>最小实验与技术可行性验证"]
    POC --> ReqCheck

    ReqCheck -->|"技术前提明确"| RouteSchema{"3. 一步初始化并写需求"}

    RouteSchema -->|"新增单元、架构或契约变化、待决方案"| Proposal["pmcoder-write-prd<br/>业务与方案设计 (proposal.md)"]
    RouteSchema -->|"既有单元微调，方案已定"| MinorProposal["pmcoder-write-prd (--template minor-change)<br/>微迭代设计文档 (proposal.md)"]

    Proposal --> Scope{"确认 proposal.md 与 pmcoder.json 交付清单"}
    MinorProposal --> Scope
    Scope --> Gates{"4. 规划关口检查"}
    Gates -->|"6.1 含待验证技术前提"| POCGate["pmcoder-poc<br/>补充验证技术前提"]
    Gates -->|"新项目缺少项目架构"| AppArch["pmcoder-build-appframework<br/>单仓目录与代码分层设计"]
    Gates -->|"5.6 涉及系统架构影响且缺规范"| SysArch["pmcoder-design-sys-arch<br/>跨服务/进程系统架构设计"]
    Gates -->|"含 view 单元且缺少视觉风格"| StyleGen["design-style-generator<br/>五层设计风格规范与 Tokens"]
    Gates -->|"可选旁路：生成关键页面设计稿"| Proto["pmcoder-design-proto<br/>Pencil (.pen) 画布界面设计"]

    POCGate --> Gates
    AppArch --> Gates
    SysArch --> Gates
    StyleGen --> Gates
    Proto --> Gates

    Gates -->|"按依赖取就绪节点"| Ready{"还有所需规范或用例？"}
    Ready -->|"有"| Artifacts["按单元交付规范、原型、模型、接口或用例"]
    Artifacts --> Review["自动检查与独立审核<br/>仅工具更新时自动复检"]
    Review --> Ready
    Ready -->|"已齐备"| WritePlans["pmcoder-write-plans<br/>实现计划与审核 (tasks.md)"]

    WritePlans --> Worktree["pmcoder-using-git-worktrees<br/>创建隔离 Git Worktree（可选）"]
    Worktree --> Apply["pmcoder-subagent-apply-change<br/>单会话直改或子代理并行实施 + 组级/终审"]
    Apply --> TestRunner["pmcoder.mjs test 自动采集全量测试证据<br/>失败或漏覆盖时由 pmcoder-test-runner 修复"]
    TestRunner -->|"预期冲突，撤销旧结果"| Resolve{"核对已确认的业务预期"}
    Resolve -->|"需求修订"| Scope
    Resolve -->|"修正实现或用例后重测"| TestRunner
    TestRunner -->|"验证通过"| Verify["单次代码-规范-需求一致性核查<br/>合并展示验证结论与归档清单"]
    Verify -->|"用户确认「验收并归档」"| Archive["pmcoder-archive-change<br/>主规范库同步、清理 .pmcoder/ 与孤儿 Schema"]
    Archive -->|用户授权后| Cleanup["pmcoder-cleanup-development-branch<br/>本地合并 / 创建 PR / 清理 Worktree"]
```

---

## 快速开始

日常开发中，直接调用 `pmcoder` 即可自动判断当前进度并推进下一步：

| 常用指令 | 行为说明 |
| :--- | :--- |
| `pmcoder` / `继续` / `下一步做什么` | 在已授权范围内连续推进。需要决策、授权或排除阻塞时暂停，指定单步时只做一步 |
| `pmcoder status` / `现在到哪一步了` | 只读展示业务进度、关键变化和下一步，按需展开技术细节 |
| `pmcoder <需求描述>` | 核对相关变更，按实际影响决定直接修复、继续已有变更或新建需求 |
| `pmcoder --change <变更名>` | 与上述指令组合使用，指定要推进或查询的变更 |

当明确需要执行特定环节（如追问需求、做概念验证、挑战方案、同步设计稿、写接口规约、运行测试或归档变更）时，可直接调用对应的 `pmcoder-*` 技能。

---

## 需求模板与动态规划

PMCoder 统一使用 [pmcoder-spec-driven](openspec/schemas/pmcoder-spec-driven/schema.yaml)。需求确认时，模型对照 `proposal.md` 5.1、主规范和代码判断直接与间接影响。导航在 `pmcoder.json` 记录交付清单。OpenSpec 管理依赖、就绪状态和进度。PMCoder 核对交付范围与审核版本。

| 需求模板 | 适用范围 |
|---|---|
| `proposal` | 新增单元、架构变化、实体或接口变化，或方案待定 |
| `minor-change` | 仅调整已有单元，架构、实体、接口均不变，方案已定 |

例如，修正按钮错别字可以直接处理。已纳入变更的文案调整可用精简需求和一条带验收方法的任务。若「取消订单」改为「申请取消」会让订单进入审批，就要核对权限、状态、接口和测试范围。

所有 PMCoder 变更统一通过 `pmcoder.json` 驱动，状态凭据收口于 `.pmcoder/state.json`，依赖与临时配置随变更修订和归档完成自动回收。跨会话继续时按[验收版本](docs/pmcoder-dynamic.md#版本验收)复用有效结论，支持在一次用户确认中完成验收并归档。

---

## `pmcoder-*` 技能深度解析

### 一、流程导航入口

#### 1. `pmcoder` — 开发流程总导航
- **核心机制**：按用户意图、项目基线、规划关口、就绪工件和实施进度定位下一步。动态变更还要核对依赖和审核版本。
- **动态解耦**：工作流配置内的负责技能动态读取自 `openspec instructions <产物 id>`，工作流配置外的基线、关口与收尾步骤由内置阶段对照表管理。

---

### 二、项目基线与前期探索

#### 2. `pmcoder-init-codebase` — 既有代码库逆向规范初始化
- **适用场景**：项目已有业务代码，但 `openspec/specs/` 为空或尚未建立规范体系。
- **执行流程**：
  1. 扫描配置文件（`package.json`、`Cargo.toml`、`pyproject.toml`、`go.mod` 等）与 `src/` 目录分层、路由、服务、接口和数据库模型。
  2. 推导项目架构与系统架构并经用户确认，生成 `project-arch-spec.md` 与 `system-arch-spec.md`。
  3. 识别页面与服务入口，映射为 `{domain}-{dev-type}-{feature}` 格式的功能实现单元，按语义化多词 kebab-case（最多 4 段）划分功能模块目录。
  4. 严格按模板为每个模块生成 `requirement.md`、`feature-arch.md`、`api.md`/`ipc.md`、`data-model.md`、`ui-wireframe.md`（从组件代码推导 ASCII 线框图），并更新全局 `feature-index.md` 与初始化变更日志 `PR-change/yyyy-mm-dd-init-from-codebase.md`。

#### 3. `pmcoder-grilling` — 产品需求连续追问
- **核心边界**：只追问会改变用户体验（用户看到的内容、能做的操作、经历的流程、得到的结果）的产品决策；技术实现话题一律记入「技术侧待确认」清单并移出讨论。
- **默认按不确定性与业务影响追问**，可用 `--level <low|middle|high>` 限定深度。
  - **第 1 层（`low`）**：方向与范围（目标用户、使用场景、问题与动机、现有做法、价值与成功指标、范围边界、核心流程主干、产品整体结构）。
  - **第 2 层（`middle`）**：流程与规则（核心用户流程步骤、业务规则与角色权限、优先级、模块核心功能与处理动作）。
  - **第 3 层（`high`）**：完整细节与边界（异常与边界情况、验收标准、具体分析维度与选项名称）。
- 先查证事实，沿用已确认的结论。由导航调用时直接交回结果，独立调用时按需要输出需求说明或产品方案。

#### 4. `pmcoder-poc` — 技术可行性验证专家
- **核心原则**：只验证不成立就会推翻方案或改变核心选型的技术前提；**证据只来自调用真实依赖与真实数据的运行记录**，严禁使用 Mock 数据；一张验证卡只验证一条假设；实验代码隔离在 `poc/{主题}/` 下。
- **工作流与工具链**：
  1. **假设评估与查证**：从核心能力、第三方依赖、平台约束、性能与规模、系统集成、成本、数据与合规七个维度提取假设，按「致命程度高 + 已有证据少」排序；先检索跨项目全局**验证库**（`uv run poc/runner.py library search`），再并行检索官方文档与 GitHub（`repositories / issues / code`）。
  2. **编写验证卡（`poc/{主题}/cards.md`）**：定义可证伪的假设陈述、测量方式（自动脚本 / LLM 评分 / 人工评分 / 人工操作 / 长时间观察）、量化判定阈值、环境变量 `env`、可调参数 `params` 与最大尝试轮数 `max_rounds`（推荐 3 轮）。
  3. **执行器与实验台（`poc/runner.py` & `poc/index.html`）**：通过 `begin` 登记本轮计划、`run` 执行正式测量或 `--trial` 试跑、`record` 登记人工证据、`serve` 启动本地可视化实验台；执行器自动记录代码快照与 diff、清洗隐藏密钥，并交由**独立评审子代理**关闭轮次（判定 `passed / failed / insufficient`）。
  4. **结论、归档与移交**：产出 `openspec/specs/poc/{主题}/poc-report.md`，给出每条假设判定（成立 / 有条件成立 / 不成立 / 不再适用）与总结论（继续 / 调整后继续 / 终止），支持通过 `save` 将验证卡存入全局验证库（默认 `~/.yonge/.yonge-skills/.pmcoder-poc/library/`），并向架构设计、PRD 与实现计划输出移交清单。

---

### 三、架构设计与界面原型

#### 5. `pmcoder-build-appframework` — 单仓库项目架构设计
- **职责边界**：聚焦单个代码仓库内部的代码组织，涵盖技术栈清单、目录结构、模块分层职责、构建部署与项目级架构决策记录（ADR）。
- **参数与产物**：支持 `--init`（初始化）、`--update`（增量更新受影响章节）、`--persist`（持久化写入），产出 `openspec/specs/architecture/project/project-arch-spec.md` 与 `adr/NNNN-[project]-{title}.md`。

#### 6. `pmcoder-design-sys-arch` — 跨服务/跨进程系统架构设计
- **职责边界**：聚焦跨服务或跨进程的整体系统结构，涵盖架构模式选型（单体 / 微服务 / 事件驱动）、服务与进程边界、通信与集成模式、数据存储流向、扩缩容与高可用策略及系统级 ADR。
- **参数与产物**：支持 `--init`、`--update`、`--persist`，产出 `openspec/specs/architecture/system/system-arch-spec.md` 与 `adr/NNNN-[system]-{title}.md`。

#### 7. `pmcoder-design-proto` — Pencil 画布界面设计与规范对齐
- **核心职责**：通过 Pencil MCP 服务在 `.pen` 画布上新建或修改具体页面设计稿，并提供 `--style-sync` 模式将页面设计稿与项目设计风格规范（`design-styles/<active>/`）双向对齐。
- **防错与质量机制**：
  - **锚点强校验**：每次调用 `execute` 写入前，先通过 `get_app_state` 与顶层节点锚点确认 Pencil 当前激活文档即为目标 `.pen` 文件，不一致时自动通过 `open -a Pen` 切换并重验。
  - **结构探针与标准视口**：修改既有节点前先执行只读结构探针获取真实 Schema 字段；严格按界面类型设置画框固定宽度（桌面/Web 后台 `1728`、落地页/营销页 `1440`、移动端 `390`、文档 `1280`、幻灯片 `1280×720`）。
  - **分区构建与复核**：优先复用 `design-styles/<active>/` 中的变量与组件，每完成一个区域独立调用截图与裁切检查（`c.problems`），结合 `references/surfaces/` 与 `craft.md` 完成视觉质量复核。

---

### 四、方案与技术规约设计（规划阶段）

#### 8. `pmcoder-write-prd` — 业务与方案设计专家
- **三套文档模板（`--template <ID>`）**：
  - **`proposal`（默认）**。保留需求范围、能力清单、规则和验收要点、5.1 实现单元及风险。根据实际影响补充实体、状态、页面、架构与技术前提。角色交接或状态变化难以说清时再展开流程图。
  - **`product-brief`（产品解决方案）**：输出至 `product-brief.md`，按「层级说明 → 顶部结构 → 模块说明（目标行 + 具体维度/分类/选项 + 下一步处理动作）」组织，让读者直观理解产品全貌。
  - **`minor-change`（微迭代设计文档）**。只调整已有单元，方案已定，架构、实体与接口不变。写清行为差异和规则关系。
- **三大增强参数**：
  - `--level <low|middle|high>` 可指定讨论深度。影响实施的未决项须先澄清。
  - `--challenge [价值|方案|逻辑|精简]`：派发独立子代理对已成文档或候选方案发起最多 3 轮「质询 - 反思 - 裁决」闭环。
  - `--sync <Node ID> to <文档>` / `--sync <文档> to <Node ID>` / `--sync <Node ID> <文档>`：在 Pencil 设计稿节点与设计文档之间逐条对比页面、能力、跳转与文案差异，按用户选择修改单侧或双侧，并可联动 `pmcoder-design-proto --style-sync`。

#### 9. `pmcoder-write-implspec` — 技术实现规范与高保真原型专家
- **双轨路由与产出**：
  - **`view` 单元**按清单生成页面规范。需要验证画面时同时生成高保真原型 `prototype.html`。
  - **`service` 单元**：生成 3 章结构的 `spec.md`（1. 服务概述、2. 触发调度与全局容错、3. 核心业务逻辑 `SVC-xxx`）。
- **严格表述规范**：全文实体、枚举、状态名称唯一；约束词仅使用「必须 / 禁止 / 可以」；处理流程一步一个动作并写明执行主语；禁用模糊词；跨文档引用写明「文件名 + 章名」。
- **规范检查与独立审核**
  1. 写完 `spec.md` 后运行 `check-view-format.mjs`（页面单元）或 `check-service-format.mjs`（服务单元）校验结构与规则引用。
  2. 交付原型时，基于项目样式与设计稿绘制 `prototype.html`，运行构建和布局检查。
  3. 完成本单元自检与同批跨文档一致性检查（字段枚举对齐、`CAP-x/BR-xx` 引用对齐、`SVC-xxx` 前后端能力对齐、跨页导航与共用组件对齐）。
  4. 按单元派发 `agents/{view,service}-spec-reviewer.md` 独立审核。页面审核包含本次交付的原型。修订后复验。

#### 10. `pmcoder-write-datamodel` — 数据模型设计专家
- **输入与增量建模**：从页面规范「页面数据需求 / 状态模型 / 操作与时序」与服务规范「处理流程 / 状态变更」中提取核心实体、从属实体、关联实体与枚举字典实体；自动读取已有数据模型执行增量扩展、跨域外键标注与命名冲突检测。
- **规范产出**：遵循 3NF 与适度反范式原则，统一使用 `snake_case` 字段命名、标准键约束（`PK / FK / UK`）、审计字段与软删除设计，输出含 Mermaid `erDiagram` 关系图与完整数据字典的 `data-model.md`。

#### 11. `pmcoder-write-api` — 接口规约设计专家
- **双栈自动切换**：
  - **REST API 模式**：适用于 Web 与微服务应用，按资源导向（复数 `kebab-case` 名词路径）、语义化状态码、标准错误格式 `{ error: { code, message, details } }`、列表强制分页与版本控制输出接口规约。
  - **Electron IPC 模式**：适用于 Electron 桌面应用 `renderer / preload / main` 三层通信，按能力域（`capability.action`）收敛通道，显式区分 `Query`（只读）、`Command`（副作用）、`Event`（异步通知），内置长耗时任务（启动 / 进度 / 完成 / 失败）闭环建模与 `preload` 白名单最小暴露策略。

#### 12. `pmcoder-write-testcase` — 测试用例设计专家
- **五类测试全面覆盖**：
  - **功能测试（FT，`TC-{场景编号}.FT.{序号}`）**：从用户操作表与服务处理流程提取主流程验证点。
  - **异常测试（ET，`TC-{场景编号}.ET.{序号}`）**：从异常分支与容错规则提取错误恢复与数据完整性验证。
  - **状态测试（ST，`TC-ST.{序号}`）**：从 `view` 规范状态画面（`PAGE-xxx@状态键`）与界面元素显示规则（`data-anno`）提取 UI 状态映射验证。
  - **边界测试（BT，`TC-BT.{序号}`）**：从数据模型字段约束与实体关系提取边界值验证。
  - **集成测试（IT，`TC-IT.{序号}`）**：从接口定义与服务业务逻辑提取契约与数据流验证。
- **去重与可追溯**：输出测试规划总表、统计概览、详细用例与覆盖概览，消除跨文档重复测试点，确保每条用例精确关联至源场景、组件或接口编号。

#### 13. `pmcoder-write-plans` — 自适应实现计划生成专家
- **四模式裁剪（`--mode`）**：
  - `full`（默认）：覆盖前后端、数据层与测试的全量实现计划。
  - `frontend-preview`（别名 `fp`）：仅生成前端页面、Mock 数据层（MSW/静态桩）、页面验证与页面设计还原任务，快速预览 UI 与交互。
  - `backend-only`（别名 `bo`）：仅生成数据模型、后端服务、API 端点、中间件与后端测试任务。
  - `api-first`（别名 `af`）：先生成数据模型定义、API 端点骨架、契约测试与 Mock 前端调用脚本。
- **七步分解与子代理派发契约**：
  1. 复用当前项目依据，按模块补查缺失的技术栈、关联实现与已知问题。
  2. 提取上游规范要素、公共工具（被 ≥2 个模块引用）、跨文档状态衔接缝隙与平台约束。
  3. 按实际依赖划分 `## N.` 任务组。共享类型和调用契约就绪后，独立的前端页面与数据层可以并行开发。
  4. 一项可独立交付和验证的改动可只写一组一项，保留文件、依赖、引用、验证和实际阻塞项。多任务按需补充分组依据、风险与执行建议。
  5. 当存在高保真原型 `prototype.html` 时，自动在计划末尾追加**页面设计还原组**，对照原型 `.vw-screen` 画面在 1920 / 1440 / 1280 视口下还原视觉细节。

---

### 五、编码执行、测试验证与归档收尾

#### 14. `pmcoder-using-git-worktrees` — 隔离 Git Worktree 工作区管理
- **安全隔离流程**：按「已有 `.worktrees/` 或 `worktrees/` → `CLAUDE.md` 配置 → 询问用户」优先级确定目录；针对项目内目录强制执行 `git check-ignore` 校验（未忽略时自动写入 `.gitignore` 并提交），创建分支工作区后自动识别技术栈安装依赖并运行基线测试，确保在干净通过的基线上开始编码。

#### 15. `pmcoder-subagent-apply-change` — 任务实施与代码审查
- 实施前检查当前审核、OpenSpec 就绪状态和任务依赖。单任务或共享状态紧耦合的任务组在当前会话直接实施并独立审查，互不冲突的任务批次派发隔离子代理并行实施。
- **任务调度与组级审查**
  - [pmcoder.mjs](openspec/schemas/pmcoder-spec-driven/scripts/pmcoder.mjs) 与 [task-plan.mjs](openspec/schemas/pmcoder-spec-driven/scripts/task-plan.mjs) 检查计划、按引用提取上下文、计算可派发任务，并将组级审查结果按代码文件哈希绑定于 `.pmcoder/state.json`。用法见[任务脚本与组审查绑定](docs/pmcoder-dynamic.md#任务脚本与组审查绑定)。
  - 根据任务特征路由模型（配置/脚手架/常规业务/前端开发与设计还原使用高速模型，受阻升级使用高阶推理模型，代码审查使用旗舰审查模型）。
  - 每组独立审查 `BASE_SHA..HEAD`，修复 Critical 或 Important 问题并复审。整个变更只有一项任务，且审查覆盖完整实现和验证结果、版本未变时，一次独立审查同时满足组审查和终审。其余情况保留全量终审。

#### 16. `pmcoder-test-runner` — 测试代码实现与定向修复专家
- **技术栈探测与同步**：自动探测项目语言、测试框架、运行命令与断言风格，并将确认后的「测试技术栈」章节持久化写入 `project-arch-spec.md`。
- **自动推导证据与五类失败修复闭环**：
  - 在 PMCoder 变更中，脚本自动从 `tasks.md` 与 `testcase.md` 推导测试清单并采集运行证据，本技能负责全量回归失败、用例漏覆盖或独立补测时的定向修复（支持子进程 Mock、SSE、文件系统断言、网络故障模拟、OS 进程验证与服务生命周期测试）。
  - 依据已确认的验收标准判断失败原因。预期冲突时立即核验并撤销旧测试结果，解决后重新执行。预期明确时逐项修复环境、Mock、测试或实现问题，单条最多 5 轮。
  - 对迭代 ≥3 轮才通过的测试自动调用 `project-context`（沉淀）将踩坑原因与解法存入 `openspec/specs/knowledge/`。

#### 17. `pmcoder-archive-change` — 变更归档、一致性校验与主规范同步
- **参数与批量归档**：支持单个或多个变更名（多变更按 `.openspec.yaml` 的 `created` 从早到晚串行归档）；默认执行「归档 + 主规范同步」，支持 `--no-sync`、`--skip-validation`、`--validation-only`。
- **移动前**核对当前验收版本，复用同版本一致性核查结论，支持无单元主规范的轻量 `tasks` 单元仅同步模块文档与索引。
- **移动后**按实际变动合并单元、重建原型并同步模块文档、索引和变更日志。全部校验通过后写回 `schema: pmcoder-spec-driven` 与 `archive_state: done`，自动清理 `.pmcoder/` 并回收无引用的 `pmcoder-auto-*`。中断恢复见[归档指南](docs/pmcoder-dynamic.md#5-归档)。

#### 18. `pmcoder-cleanup-development-branch` — 开发分支收尾与清理
- **结构化收尾**：确定基线分支后提供 4 个标准选项：① 本地合并回基线分支并运行测试验证后删除功能分支；② 推送远端并创建 Pull Request；③ 原样保留分支与 Worktree；④ 经显式输入 `discard` 确认后强制删除分支。选项 ①、②、④ 执行后自动清理对应的 Git Worktree。

---

## 配套协同技能

除 `pmcoder-*` 核心系列外，框架还包含以下紧密协同的专项技能：

| 类别 | 技能名称 | 职责与协同点 |
| :--- | :--- | :--- |
| **设计系统** | `design-style-generator` | 从用户对视觉感觉的描述推导出「布局骨架、组件形态、交互惯例、色彩方式、表层 Tokens」五层风格与三档自由度（`high / medium / low`），先做代表页确认，再产出唯一依据 `DESIGN.md` + 单元 README + `tokens.json`，由 `build.mjs` 编译生成 `tailwind-theme.css`、带版本与单元 hash 的 `index.json`，并产出 `ui-guidelines.pen` 或网页单元预览与查看页；支持 `--sync` 将画布或网页改动反向回流至规范 |
| **知识库管理** | `project-context` | 检索与沉淀 `openspec/specs/knowledge/` 下的结构化工程知识与业务知识（`domain` 区分知识类型，支持 `pitfall / best-practice / pattern / library / technique / term / constraint / rationale` 标签过滤、自动查重、可运行脚本要求与 `supersede` 版本演进）；测试、实现、POC、需求追问与方案设计流程中产生的知识由 `project-context` 自动写入，写完告知用户 |
| **浏览器 QA** | `qa` | 通过真实 Chrome/CDP 浏览器环境对 Web 应用执行多子代理并行交互走查、原子提交修复、测试框架引导与回归测试编写；支持 `--report-only` 纯报告模式，所有产物存于 `.qa/` |
| **代码审查与清理** | `code-review` / `simplify` | 独立审查代码正确性与工程规范，或按复用、简化、效率维度清理改动 |

---

## 项目目录结构

```text
.
├── AGENTS.md / CLAUDE.md                 # AI 代理编码行为准则与产品设计准则
├── design-styles/                        # 项目视觉设计风格库（由 design-style-generator 维护）
│   ├── manifest.json                     # 风格清单与当前激活风格配置 (active)
│   └── <style-slug>/                     # 单套风格目录
│       ├── DESIGN.md / tokens.json       # 风格入口（五层规则、单元清单、使用方法）与 Tokens（唯一依据）
│       ├── components/ frameworks/       # 单元规则：每个组件、页面框架一个 <英文名>/README.md
│       ├── assets/icons/                 # 规范用到的图标 SVG
│       ├── build/                        # 自动编译产物 (tokens.css, tailwind-theme.css, pencil-variables.json, index.json, report.md)
│       ├── pencil/ui-guidelines.pen      # Pencil 画布组件库与代表页（节点名 = 单元英文名）
│       └── web/                          # 单元预览 <英文名>.html + 查看页 index.html（serve.mjs 打开）
├── poc/                                  # 技术可行性验证实验区（与正式代码完全隔离，由 pmcoder-poc 维护）
│   ├── runner.py / index.html            # 实验执行器与本地可视化实验台
│   └── <topic>/                          # 按主题组织的实验目录
│       ├── cards.md                      # 技术假设验证卡（YAML 配置 + 自然语言正文）
│       ├── data/                         # 大体积测试数据（自动记录文件哈希）
│       └── <A-xx>/                       # 单张验证卡实验目录 (README.md, 实验脚本, round-NN.md, round-NN.files/)
├── openspec/                             # OpenSpec 规范驱动核心目录
│   ├── config.yaml                       # 项目级 OpenSpec 配置（默认 schema: pmcoder-spec-driven）
│   ├── schemas/                          # 工作流定义、模板与动态生成的配置
│   ├── changes/                          # 变更工作区
│   │   ├── <active-change>/              # 活跃变更目录
│   │   │   ├── pmcoder.json              # 交付清单（template / units / artifacts / sources）
│   │   │   ├── .pmcoder/state.json       # 节点审核、需求快照、组审查、测试与归档进度（归档完成自动清理）
│   │   │   ├── proposal.md               # 业务与方案设计文档（或 product-brief.md）
│   │   │   ├── specs/<unit-id>/          # 变更单元规范 (spec.md) 与页面交互原型 (prototype.html)
│   │   │   ├── data-model.md             # 数据模型规约（ER 图与实体总数自动生成）
│   │   │   ├── api.md / ipc.md           # REST API 或 Electron IPC 接口规约（接口总览自动生成）
│   │   │   ├── testcase.md               # 五类测试用例规约（总表、统计与覆盖概览自动生成）
│   │   │   └── tasks.md                  # 结构化实现计划与子代理派发契约
│   │   └── archive/                      # 已归档变更目录 (YYYY-MM-DD-<change-name>/)
│   └── specs/                            # 项目主规范库（始终反映系统当前最新全貌）
│       ├── architecture/                 # 架构规范
│       │   ├── project/                  # 单仓项目架构规范 (project-arch-spec.md) 与项目级 ADR
│       │   └── system/                   # 跨服务/进程系统架构规范 (system-arch-spec.md) 与系统级 ADR
│       ├── features/                     # 功能模块主规范库
│       │   ├── feature-index.md          # 全局功能模块与实现单元索引表
│       │   └── <module>/                 # 按业务域分组的功能模块目录
│       │       ├── requirement.md        # 模块需求概要与各单元功能清单
│       │       ├── feature-arch.md       # 模块级架构全貌
│       │       ├── api.md / ipc.md       # 模块级接口全貌
│       │       ├── data-model.md         # 模块级数据模型全貌
│       │       ├── ui-wireframe.md       # 页面原型索引与状态画面列表（或 ASCII 线框图）
│       │       └── units/<unit-id>/      # 实现单元主规范 (spec.md) 与主原型 (<unit-id>.html)
│       ├── poc/<topic>/poc-report.md     # 技术可行性验证报告
│       ├── changelog/                    # 归档变更日志 (PR-change-index.md 与 PR-change/*.md)
│       └── knowledge/                    # 工程经验与踩坑知识库 (INDEX.md, ERRORS.md 及分类知识文档)
└── skills/                               # 框架内置技能目录（18 个 pmcoder 系列技能及配套协同技能）
```

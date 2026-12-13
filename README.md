# Yonge VibeCoding Framework

基于 OpenSpec 规范驱动（Spec-Driven）的 AI 研发工作流框架。通过 `pmcoder` 系列技能将产品研发全生命周期拆解为职责独立、单点交接的阶段，覆盖从项目基线建立、需求追问收敛、技术可行性验证、架构与视觉设计、技术规约编写，到任务拆解、子代理并行编码、自动化测试与主规范归档的完整闭环。

---

## 核心工程机制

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
  ├─→ 测试用例规约: 用户场景 (S-001) → TC-{场景}.FT/ET.{序号}、TC-ST/BT/IT.{序号} [test-spec.md]
  └─→ 实现任务清单: - [ ] N.M 任务 (含 文件 / 依赖 / 引用锚点 / 技能 / 验证)    [tasks.md]
```

- **禁止重复抄写规则**：`proposal.md` 已定义的业务规则（`CAP-x/BR-xx`）与共享状态流转，下游 `spec.md` 只填写编号引用；归档时由合并脚本自动将裸写的 `CAP-x/BR-xx` 改写为指向归档 `proposal.md` 的永久相对链接。
- **跨单元命名锁定**：`proposal.md` 第三章锁定共享状态枚举英文标识，5.3「数据实体概要」锁定核心实体英文名与业务字段英文名，同批次所有 `view` 规范、`service` 规范、数据模型与接口规约逐字对齐。

### 3. 实现单元双轨制与增量规范（Delta Spec）
- **实现单元分类**：
  - **`view`（页面/视图级）**：一个独立页面或视图对应一个实现单元，产出 6 章结构的 `spec.md` 与单文件高保真交互原型 `prototype.html`。原型内置 Tailwind v4 主题样式、容器查询断点（`@7xl:` 1280 / `@8xl:` 1440 / `@9xl:` 1920）及三标签页查看器（「原型」「规范文档」「业务方案」），画面元素通过 `data-anno` 与规范第 5 章双向绑定，点击 `CAP-x/BR-xx` 可直接跳转至业务方案对应规则。
  - **`service`（服务模块级）**：一个内聚的后端或领域服务模块对应一个实现单元（涵盖 API 服务、定时任务、消息消费者与事件驱动、数据管道、复合型），产出 3 章结构的 `spec.md`（服务概述、触发调度与全局容错、核心业务逻辑 `SVC-xxx`）。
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
| **方案校验** | `pmcoder-write-prd` | `scripts/check-doc.mjs` | 校验固定章节编号、能力详述与验收要点覆盖、实现单元 ID 格式及模糊词 |
| **技术探针** | `pmcoder-poc` | `poc/runner.py` + 独立评审子代理 | 执行器管理轮次（`begin / run / record`）、环境变量脱敏与最大轮次限制；独立评审子代理依据验证卡与实测日志关闭轮次并判定 `passed / failed / insufficient` |
| **实现规范** | `pmcoder-write-implspec` | `check-view-format.mjs` + `check-service-format.mjs` + `build-view-prototype.mjs` + `merge-unit-spec.mjs` | 校验章节表头、事件与标注闭环、`CAP-x/BR-xx` 存在性、视觉依据可编译性、无行内 `style` 及增量合并正确性 |
| **规范与原型审核** | `pmcoder-write-implspec` | `agents/{view,service}-spec-reviewer.md` + `agents/prototype-reviewer.md` | 独立子代理多轮审核 `spec.md`（最多 3 轮清零 🔴 阻塞问题），随后由原型审核子代理对照规范与视觉风格修改 `prototype.html` 画面至构建通过 |
| **编码与审查** | `pmcoder-subagent-apply-change` | `implementer-prompt.md` + `code-quality-reviewer-prompt.md` | 同组内无文件交集与依赖的任务并行派发实施子代理；每个 `## N.` 任务组完成后针对 `BASE_SHA..HEAD` 派发代码质量审查子代理，全部完成后执行全量终审 |
| **归档合并** | `pmcoder-archive-change` | `openspec/schemas/pmcoder-spec-driven/scripts/merge-unit-spec.mjs` + `check-view-format.mjs` + `check-service-format.mjs` + `build-view-prototype.mjs` | 调用 `pmcoder-write-implspec` 规范化变更单元规范、合并增量至主规范库、重写规则引用链接并重新构建主规范原型 |

---

## 全流程研发视图

```mermaid
flowchart TD
    Entry(["pmcoder 流程导航入口"]) --> Baseline{"1. 项目基线检查"}
    Baseline -->|"已有业务代码但无规范"| InitCodebase["pmcoder-init-codebase<br/>逆向生成项目规范体系"]
    Baseline -->|"基线就绪"| ReqCheck{"2. 需求与技术前提"}

    InitCodebase --> ReqCheck
    ReqCheck -->|"需求边界未明确"| Grilling["pmcoder-grilling<br/>产品需求决策树追问"]
    ReqCheck -->|"存在未验证技术假设"| POC["pmcoder-poc<br/>最小实验与技术可行性验证"]
    Grilling --> ReqCheck
    POC --> ReqCheck

    ReqCheck -->|"需求明确且技术可行"| RouteSchema{"3. 选择工作流配置"}

    RouteSchema -->|"新增单元 / 架构变更<br/>(my-spec-driven)"| Proposal["pmcoder-write-prd<br/>业务与方案设计 (proposal.md)"]
    RouteSchema -->|"既有单元微调<br/>(pmcoder-birf-spec-drvien)"| MinorProposal["pmcoder-write-prd (--template minor-change)<br/>微迭代设计文档 (proposal.md)"]

    Proposal --> Gates{"4. 规划关口检查"}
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

    Gates -->|"关口全部就绪"| ImplSpec["pmcoder-write-implspec<br/>单元实现规范与高保真原型 (spec.md + prototype.html)"]
    ImplSpec --> DataModel["pmcoder-write-datamodel<br/>数据模型规约与 Mermaid ER 图 (data-model.md)"]
    DataModel --> ApiSpec["pmcoder-write-api<br/>REST API / Electron IPC 接口规约 (api/ipc.md)"]
    ApiSpec --> TestSpec["pmcoder-write-testcase<br/>FT/ET/ST/BT/IT 五类测试用例规约 (test-spec.md)"]
    TestSpec --> WritePlans["pmcoder-write-plans<br/>结构化实现计划与页面还原组 (tasks.md)"]

    MinorProposal --> WritePlans

    WritePlans --> Worktree["pmcoder-using-git-worktrees<br/>创建隔离 Git Worktree（可选）"]
    Worktree --> Apply["openspec-apply-change / pmcoder-subagent-apply-change<br/>按组并行派发实施子代理与组级代码审查"]
    Apply --> TestRunner["pmcoder-test-runner<br/>编写并迭代运行测试至全部通过 (test-report.md)"]
    TestRunner --> Verify["openspec-verify-change<br/>完整性 / 正确性 / 连贯性三维验证"]
    Verify --> Archive["pmcoder-archive-change<br/>代码-规范一致性校验、知识沉淀与主规范库同步"]
    Archive --> Cleanup["pmcoder-cleanup-development-branch<br/>本地合并 / 创建 PR / 清理 Worktree"]
```

---

## 快速开始

日常开发中，直接调用 `pmcoder` 即可自动判断当前进度并推进下一步：

| 常用指令 | 行为说明 |
| :--- | :--- |
| `pmcoder` / `继续` / `下一步做什么` | 检查 OpenSpec 状态与项目基线，按固定格式展示当前变更、已完成步骤、下一步技能、判断依据与可选旁路，并自动调用负责技能 |
| `pmcoder status` / `现在到哪一步了` | 仅展示进度判断结果与可选旁路，不调用下游技能 |
| `pmcoder <需求描述>` | 将描述作为新需求，从项目基线与需求澄清阶段开始判断推进 |
| `pmcoder --change <变更名>` | 与上述指令组合使用，指定要推进或查询的变更 |

当明确需要执行特定环节（如追问需求、做概念验证、挑战方案、同步设计稿、写接口规约、运行测试或归档变更）时，可直接调用对应的 `pmcoder-*` 技能。

---

## 双工作流模式对比

项目在 `openspec/schemas/` 下预置了两套工作流配置，由 `pmcoder` 在新建变更前根据需求范围自动选择：

| 维度 | `my-spec-driven`（标准完整工作流） | `pmcoder-birf-spec-drvien`（轻量微迭代工作流） |
| :--- | :--- | :--- |
| **准入条件** | 全新项目、新增业务模块、新增或修改数据实体、新增或修改接口、需要方案对比或涉及架构变更 | 同时满足三项：① 不新增、不修改数据实体；② 不新增、不修改接口；③ 解决方向已确定 |
| **工件链条** | `proposal` → `impl-spec` → `data-model` → `api-design` → `test-spec` → `tasks` | `proposal`（`minor-change` 模板）→ `tasks` |
| **规划阶段产出** | 完整 `proposal.md`、各单元 `specs/<unit-id>/spec.md`（及 `prototype.html`）、`data-model.md`、`api/ipc.md`、`test-spec.md`、`tasks.md` | 仅产出微迭代 `proposal.md`（5.1 写明改动前后行为及规则替换/修改关系）与 `tasks.md` |
| **归档同步方式** | 校验代码与规范一致性后，将变更单元规范与原型经脚本合并入 `openspec/specs/features/{module}/units/` 主规范库，并同步模块级文档与架构文档 | 归档时由 `pmcoder-archive-change` 依据实际代码与 `proposal.md` 5.1 逆向补写统一格式的单元规范（或增量规范）并合并入主规范库 |

---

## `pmcoder-*` 技能深度解析

### 一、流程导航入口

#### 1. `pmcoder` — 开发流程总导航
- **核心机制**：通过 `openspec list --json`、`openspec status --change "<name>" --json` 及目录检查，按照「用户明确意图 → 项目基线 → 规划中的关口与工件（`isPlanningComplete: false`） → 实现与收尾（`isPlanningComplete: true`） → 新需求入口」的依赖顺序查找第一个未满足的前提。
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
- **三层决策树与追问等级（`--level <low|middle|high>`，默认 `high`）**：
  - **第 1 层（`low`）**：方向与范围（目标用户、使用场景、问题与动机、现有做法、价值与成功指标、范围边界、核心流程主干、产品整体结构）。
  - **第 2 层（`middle`）**：流程与规则（核心用户流程步骤、业务规则与角色权限、优先级、模块核心功能与处理动作）。
  - **第 3 层（`high`）**：完整细节与边界（异常与边界情况、验收标准、具体分析维度与选项名称）。
- **提问规范**：首轮提问前先重述需求与隐含前提；每轮一次性问完全部前置已决的可问问题，采用 `❓ Qn` + `🌟 推荐答案`（含最强反对理由） + `🔀 备选方案客观后果推导` 格式。
- **双模板交付**：追问收束并确认后，由用户选择输出**需求说明**（适合单功能）或**产品方案**（适合多模块完整产品，按“层级说明 → 顶部结构 → 一级模块目标与具体功能点”组织）。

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
  - **`proposal`（默认，业务与方案设计文档）**：包含需求概览、业务能力全景（`CAP-x` 及能力间分类聚合/流程/配合关系）、核心业务状态与规则、各能力详述（用户故事、`BR-xx`、`AC-xx`、数据流向）、功能拆解与架构方案（5.1 实现单元拆解、5.2 架构总览、5.3 数据实体概要、5.4 状态管理策略、5.5 全局页面框架与视图导航拓扑及设计稿对照、5.6 架构影响分析、5.7 设计决策）及风险事项（含 6.1 待验证技术前提）。支持骨架型、内容闸门型与叙事展开型章节自适应裁剪。
  - **`product-brief`（产品解决方案）**：输出至 `product-brief.md`，按「层级说明 → 顶部结构 → 模块说明（目标行 + 具体维度/分类/选项 + 下一步处理动作）」组织，让读者直观理解产品全貌。
  - **`minor-change`（微迭代设计文档）**：面向不改数据实体与接口的小型改动，核对准入条件后聚焦改动前后行为对比与规则替换/修改关系。
- **三大增强参数**：
  - `--level <low|middle|high>`：控制需求与方案澄清追问的决策树深度；未展开的下层细节由 AI 推导补全并在交付说明中单列审阅。
  - `--challenge [价值|方案|逻辑|精简]`：派发独立子代理对已成文档或候选方案发起最多 3 轮「质询 - 反思 - 裁决」闭环。
  - `--sync <Node ID> to <文档>` / `--sync <文档> to <Node ID>` / `--sync <Node ID> <文档>`：在 Pencil 设计稿节点与设计文档之间逐条对比页面、能力、跳转与文案差异，按用户选择修改单侧或双侧，并可联动 `pmcoder-design-proto --style-sync`。

#### 9. `pmcoder-write-implspec` — 技术实现规范与高保真原型专家
- **双轨路由与产出**：
  - **`view` 单元**：生成 6 章结构的 `spec.md`（1. 阅读指引、2. 页面数据需求、3. 状态模型、4. 组件结构与分工、5. 界面元素、6. 操作与时序）与同目录的高保真单文件交互原型 `prototype.html`。
  - **`service` 单元**：生成 3 章结构的 `spec.md`（1. 服务概述、2. 触发调度与全局容错、3. 核心业务逻辑 `SVC-xxx`）。
- **严格表述规范**：全文实体、枚举、状态名称唯一；约束词仅使用「必须 / 禁止 / 可以」；处理流程一步一个动作并写明执行主语；禁用模糊词；跨文档引用写明「文件名 + 章名」。
- **两阶段脚本构建与双子代理审核**：
  1. 写完 `spec.md` 后运行 `check-view-format.mjs`（页面单元）或 `check-service-format.mjs`（服务单元）校验结构与规则引用。
  2. 基于 `design-styles/<active>/`（或项目全局生产样式）与 `.pen` 画板绘制 `prototype.html`，运行 `build-view-prototype.mjs` 注入样式与查看器，完成标注与画面双向对齐。
  3. 完成本单元自检与同批跨文档一致性检查（字段枚举对齐、`CAP-x/BR-xx` 引用对齐、`SVC-xxx` 前后端能力对齐、跨页导航与共用组件对齐）。
  4. 并行派发 `agents/{view,service}-spec-reviewer.md` 子代理审核 `spec.md` 并迭代修订（最多 3 轮，直至 🔴 阻塞问题清零）。
  5. 并行派发 `agents/prototype-reviewer.md` 子代理审核并修改 `prototype.html`，确保画面达到生产级高保真且构建脚本返回 `ok: true`。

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
  1. 探测代码库技术栈、目录、可复用资产、可用技能与 `openspec/specs/knowledge/` 已知陷阱。
  2. 提取上游规范要素、公共工具（被 ≥2 个模块引用）、跨文档状态衔接缝隙与平台约束。
  3. 沿项目自然接缝划分 `## N.` 任务组（共享基础组最前，全栈项目按“前端页面 Mock → 数据层 → 后端逻辑 → 前后端集成 → 测试 → 页面设计还原”排序）。
  4. 单文件完整实现收敛于单个 `- [ ] N.M` 任务，每条任务强制携带结构化子字段：`文件：`（具体路径列表）、`依赖：`（组内前置任务编号或 `无（可并行）`）、`引用：`（`{相对路径} :: "{可 grep 的锚点文本}"`）、`技能：`、`验证：`。
  5. 当存在高保真原型 `prototype.html` 时，自动在计划末尾追加**页面设计还原组**，对照原型 `.vw-screen` 画面在 1920 / 1440 / 1280 视口下还原视觉细节。

---

### 五、编码执行、测试验证与归档收尾

#### 14. `pmcoder-using-git-worktrees` — 隔离 Git Worktree 工作区管理
- **安全隔离流程**：按「已有 `.worktrees/` 或 `worktrees/` → `CLAUDE.md` 配置 → 询问用户」优先级确定目录；针对项目内目录强制执行 `git check-ignore` 校验（未忽略时自动写入 `.gitignore` 并提交），创建分支工作区后自动识别技术栈安装依赖并运行基线测试，确保在干净通过的基线上开始编码。

#### 15. `pmcoder-subagent-apply-change` — 子代理驱动的变更实现与代码审查
- **敏捷容错与上下文构造**：读取 OpenSpec 任务与上下文（若部分工件缺失或未初始化则自动以敏捷模式继续）；主控代理直接将单条任务文本、关联规范片段、架构约束与编辑边界精确组装后派发给隔离上下文的实施子代理（`implementer-prompt.md`），免除子代理自行翻阅全局文件。
- **组内并行与组级审查闭环**：
  - 在同一 `## N.` 任务组内，自动挑选前置 `依赖：` 已满足且 `文件：` 列表互不重叠的任务并行派发实施子代理。
  - 根据任务特征路由模型（配置/脚手架/常规业务/前端开发与设计还原使用高速模型，受阻升级使用高阶推理模型，代码审查使用旗舰审查模型）。
  - 每个任务组完成后，记录 `BASE_SHA..HEAD` 范围并派发代码质量审查子代理（`code-quality-reviewer-prompt.md`）；发现 Critical 或 Important 问题时派发实施子代理修复并复审；全部任务组完成后执行全量最终代码审查。

#### 16. `pmcoder-test-runner` — 测试代码实现与执行专家
- **技术栈探测与同步**：自动探测项目语言、测试框架、运行命令与断言风格，并将确认后的「测试技术栈」章节持久化写入 `project-arch-spec.md`。
- **五类失败原因分类与迭代修复闭环**：
  - 按 P0 → P1 → P2 一次性编写测试代码（支持子进程 Mock、SSE、文件系统断言、网络故障模拟、OS 进程验证与服务生命周期测试等高级模式）。
  - 对失败测试进入单条最多 5 轮的修复循环，严格按「D. 环境问题 → E. 高级 Mock 缺失 → A. 测试代码有误 → B. 被测代码有 bug（最小变更修复，不改接口） → C. 规约偏差（记录差异）」的优先级每轮只修一类问题。
  - 输出结构化 `test-report.md`；对迭代 ≥3 轮才通过的测试自动调用 `project-context`（沉淀）将踩坑原因与解法存入 `openspec/specs/knowledge/`。

#### 17. `pmcoder-archive-change` — 变更归档、一致性校验与主规范同步
- **参数模式**：默认执行「归档 + 代码-规范一致性校验 + 主规范同步」；支持 `--no-sync`（仅归档）、`--skip-validation`（跳过一致性校验）、`--validation-only`（仅运行代码-规范一致性校验，不改动变更目录）。
- **十三步完整闭环**：
  1. **状态检查**：检查工件与任务完成度。
  2. **移动归档与单元规范化（步骤 6～7）**：将变更移入 `openspec/changes/archive/YYYY-MM-DD-<name>/`；扫描识别 `{domain}-{dev-type}-{feature}` 实现单元，调用 `pmcoder-write-implspec` 的「规范化」任务，将非标准格式或微迭代变更转换为统一格式的完整或增量规范，格式检查通过即返回。
  3. **代码-规范四维一致性校验（步骤 8）**：对比规范（增量规范先经 `$MERGE` 合并）与真实代码在**数据模型**、**接口规约**、**业务规则（`CAP-x/BR-xx`）**、**组件结构（`view` 单元）**四个维度的差异，支持「以代码为准调整规范（推荐）」「以规范为准生成 `code-fix-checklist.md`」「两者保留注明差异」或「逐项决策」。
  4. **主规范库与架构同步（步骤 9～13）**：调用 `merge-unit-spec.mjs` 与 `build-view-prototype.mjs` 将单元规范与原型合并并构建至 `openspec/specs/features/{module}/units/{unit-id}/`，检测其他活跃变更的 `staleDeltas`；按模板智能整合模块级 `requirement.md`、`feature-arch.md`、`api.md`/`ipc.md`、`data-model.md`、`ui-wireframe.md`；更新全局 `feature-index.md`、架构规范文档及 `openspec/specs/changelog/` 变更日志。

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
| **OpenSpec 基础** | `openspec-*` 系列 | 包含 `openspec-new-change`、`openspec-continue-change`、`openspec-ff-change`、`openspec-propose`、`openspec-apply-change`、`openspec-verify-change`、`openspec-bulk-archive-change`（批量归档与冲突解决）、`openspec-onboard`（交互式新手实战引导） |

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
│   ├── config.yaml                       # 项目级 OpenSpec 配置（默认 schema: my-spec-driven）
│   ├── schemas/                          # 工作流定义与模板 (my-spec-driven, pmcoder-birf-spec-drvien, spec-driven)
│   ├── changes/                          # 变更工作区
│   │   ├── <active-change>/              # 活跃变更目录
│   │   │   ├── proposal.md               # 业务与方案设计文档（或 product-brief.md）
│   │   │   ├── specs/<unit-id>/          # 变更单元规范 (spec.md) 与页面交互原型 (prototype.html)
│   │   │   ├── data-model.md             # 数据模型规约（Mermaid ER 图 + 数据字典）
│   │   │   ├── api.md / ipc.md      # REST API 或 Electron IPC 接口规约
│   │   │   ├── test-spec.md              # 五类测试用例规约 (FT/ET/ST/BT/IT)
│   │   │   ├── tasks.md                  # 结构化实现计划与子代理派发契约
│   │   │   └── test-report.md            # 自动化测试执行与迭代修复报告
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

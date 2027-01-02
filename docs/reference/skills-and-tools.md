# 专业技能与公开工具参考

Truss 随包分发 **1 个主技能**（`truss`）和 **16 个专业技能**（分布在 7 个领域），并内置 **16 个公开 CLI 工具**。宿主的 Agent 根据已安装技能的 `description` 按需加载对应方法，CLI 根据脚本目录直接发现公开工具。

---

## 主技能

| 技能目录 / 名称 | 工具 ID | 职责 |
|---|---|---|
| `truss` | `main` | 组织开发流程、路由专业技能、管理跨会话变更、处理 `suggestedSkills` 与自我维护；选装任意专业技能时都会自动随附 |

---

## 7 大领域与 16 个专业技能

使用 `truss init --skills <值>` 选装时：传入**领域名**会选中该领域全部动作（若与某个动作同名则同时命中）；传入 **`id:<动作 ID>`** 精确选中单个动作；传入 **`all`** 安装全部。

| 领域 | 动作 ID | 技能目录名 | 核心能力与典型交付 | 关键输入 |
|---|---|---|---|---|
| `product` | `grilling` | `truss-grilling` | 逐轮追问模糊需求，拷问设计或重构计划，理清边界与取舍（不直接产出文档） | 目标、已有决策 |
| `product` | `prd` | `truss-prd` | 编写产品简报、PRD 或增量需求提案，核查价值、业务规则与验收标准 | 目标用户、业务范围 |
| `architecture` | `architecture` | `truss-architecture` | 设计服务拆分、系统边界与关键时序；新建可运行工程骨架；从既有代码梳理单元归属与数据所有权 | 系统边界、质量约束、运行环境、工程目标、代码入口、实际调用方 |
| `architecture` | `poc` | `truss-poc` | 对技术可行性、集成、性能与成本假设设计并实跑实验，交付可复现结论（`truss/poc/<主题>/poc-report.md`） | 假设、依赖、成功标准 |
| `architecture` | `engineering` | `truss-engineering` | 查找、组合和改进跨项目可复用的工程模式，验证发现反例时自动复盘沉淀 | 工程实例、验证证据 |
| `architecture` | `plan` | `truss-plan` | 生成和修订 `plan.md`，拆分任务、声明文件边界、分析依赖与并行批次并校验覆盖率 | 交付目标、范围与约束、设计依据、代码入口、验收条件 |
| `architecture` | `apply` | `truss-apply` | 按需求直接实现或接续已跟踪变更，按就绪批次编码、逐项验证并更新任务进度 | 变更目标、实施范围、任务与依赖、验证入口 |
| `design` | `design` | `truss-design` | 从品牌与参考图提炼设计系统（变量、组件规范、Web/Pencil 适配），制作交互原型并核查视觉还原 | 品牌约束、设计依据、用户路径、设计系统 |
| `contracts` | `api-data` | `truss-api-data` | 设计或修订 API、OpenAPI、Electron IPC 与事件契约，设计数据模型、索引及迁移验证，核对兼容承诺 | 调用方、接口契约、实体、读写场景 |
| `contracts` | `implspec` | `truss-implspec` | 从需求或源码编写、修订页面/服务/模块单元 `spec.md`，核实状态转换、规则引用与布局 | 实现单元、业务规则 |
| `testing` | `testing` | `truss-testing` | 设计测试点、决策表和回归用例，编写并运行自动化测试，复现缺陷并提供可复查证据 | 行为要求、边界条件、验收条件、运行入口 |
| `testing` | `qa` | `truss-qa` | 对可运行页面执行浏览器 QA、交互体验验收、基线对比与缺陷复测 | 应用入口、交互路径 |
| `review` | `review` | `truss-review` | 审查代码差异、在指定改动内局部精简，或对高影响范围执行独立复核并出具回执 | 目标、代码差异、改动范围、行为基线、候选版本、原始检查结果 |
| `quality` | `faster-100x` | `faster-100x` | 获准性能重构时优化热路径、架构和算法，实测与硬件极限的差距并交付净收益 | 性能目标、代码入口、代表性负载、硬件规格、基准入口 |
| `quality` | `halve-codebase` | `halve-codebase` | 在明确授权范围内系统性精简代码与抽象，保持对外行为等价并报告规模变化 | 代码范围、对外行为基线、测试入口 |
| `quality` | `mistake-to-guard` | `mistake-to-guard` | 复盘业务代码仓的重复纠错，把同类错误转为结构约束、类型、静态检查或行为测试 | 代码范围、纠错证据、检查与测试入口 |

> 说明：仓库 `skills/` 目录下的 `project-context` 与 `framework-evolve` 未声明 `metadata.domain`，属于框架源码仓自用技能，不包含在 npm 分发包中。

---

## 内置注册产物类型（`metadata.artifacts`）

在 Auto Schema 定义或 `truss change schema` 查询的 `registry` 中，内置技能注册了以下 9 种标准产物类型：

| 产物类型 ID | 来源技能 | 默认输出路径 | 适用条件 | 内置校验器 |
|---|---|---|---|---|
| `proposal` | `truss-prd` | `proposal.md` | 业务范围、非目标或验收标准需要形成共同依据 | `check-proposal` |
| `api` | `truss-api-data` | `api.md` | 接口、IPC 或事件的消费契约需要明确 | — |
| `data-model` | `truss-api-data` | `data-model.md` | 数据结构、索引或存量迁移需要设计 | — |
| `prototype` | `truss-design` | `prototype.html` | 页面布局或交互需要可操作的原型验证 | — |
| `module-spec` | `truss-implspec` | `units/{unit-id}/spec.md` | 模块职责和跨单元约束需要落为单元规范 | `check-module-format` |
| `service-spec` | `truss-implspec` | `units/{unit-id}/spec.md` | 服务行为、状态或异常分支需要单元规范 | `check-service-format` |
| `view-spec` | `truss-implspec` | `units/{unit-id}/spec.md` | 视图的状态与交互需要单元规范 | `check-view-format` |
| `testcase` | `truss-testing` | `testcase.md` | 需要独立设计业务边界、异常路径或回归用例 | — |
| `plan` | `truss-plan` | `plan.md` | 实施任务需要拆分、排序或跨会话交接 | `check-plan` |

---

## 阶段挂载技能（`metadata.attach`）

当 `change show`、`check --change` 或 `change publish` 推导出对应的任务阶段 `phase` 时，CLI 会在 `suggestedSkills` 中提示已安装的挂载技能，由主技能核对条件与授权后按需调用：

| 技能目录名 | 挂载阶段（`stages`） | 触发条件（`when`） |
|---|---|---|
| `faster-100x` | `planning`、`implementing` | 已授权实施提速、优化热路径或解决延迟、吞吐、帧率瓶颈 |
| `halve-codebase` | `planning`、`verifying` | 用户明确要求系统性瘦身、整体降低复杂度或减少代码规模 |
| `mistake-to-guard` | `verifying`、`publishable` | 同类缺陷或复核返工独立发生至少两次，需要用机器检查防止复发 |

---

## 内置工程模式（`truss-engineering`）

`truss-engineering` 随包内置 5 个跨项目可复用工程模式（位于 `patterns/` 目录，文件名去掉 `.md` 即稳定模式 ID）：

| 模式 ID | 适用场景 |
|---|---|
| `safe-retry` | 操作含数据写入且可能在生效后、确认前中断，重试会产生重复副作用 |
| `library-extension-contract` | 修改公共库公开 API、插件/扩展发现机制或多依赖方使用的基础框架 |
| `cli-automation-contract` | 设计或改造命令行工具、校验脚本及面向自动化代理/CI 调用的入口程序 |
| `agent-workflow-contract` | 设计或改造 AI Agent 技能、多技能编排工作流，审计文档、提示词与脚本分工 |
| `headless-service` | 编写桌面 IDE、Agent 等系统的架构规范，核心任务需脱离窗口运行或供多个客户端调用 |

---

## 公开工具清单

所有公开工具通过 `truss tool <id> <工具名> [参数...]` 调用。参数原样透传给工具脚本，相对路径以调用时的当前工作目录为准。

### 主技能与规划 / 架构 / 需求工具

| 调用命令 | 常用参数 | 作用与输出 |
|---|---|---|
| `truss tool main check-specs` | `[--root <工作区目录>]` | 校验 `specs/` 与 `changes/archive/` 下的站内链接、锚点及单元索引一致性 |
| `truss tool prd check-proposal` | `<文档路径> [--template auto\|proposal\|product-brief]` | 校验提案或产品简报的章节结构、编号覆盖与残留占位符 |
| `truss tool architecture check-baseline` | `[--root <工作区目录>]` | 校验规范基线索引与全部活跃单元规范的一致性 |
| `truss tool plan check-plan` | `<变更目录> [--implspec-dir <目录>]` | 校验 `plan.md` 格式、依赖与引用，计算 `ready` / `blocked` 任务批以及用例/画面覆盖率 |

### 实现单元规范工具（`implspec`）

| 调用命令 | 常用参数 | 作用与输出 |
|---|---|---|
| `truss tool implspec check-module-format` | `<单元目录>` 或 `--spec <spec.md>` | 校验模块单元 `spec.md` 结构、约束表、`MOD-xxx` 小节与规则引用 |
| `truss tool implspec check-service-format` | `<单元目录>` 或 `--spec <spec.md>` | 校验服务单元 `spec.md` 结构、容错表、`SVC-xxx` 小节与规则引用 |
| `truss tool implspec check-view-format` | `<单元目录>` 或 `--spec <spec.md>` | 校验页面单元 `spec.md` 组件树、状态枚举、标注与事件双向引用（只读） |
| `truss tool implspec check-view-layout` | `<单元目录> [--proto <html路径>] [--scene <编号>...] [--viewports 1920,1440,1280] [--shot <目录>]` | 用无头 Chrome 测量 `prototype.html` 溢出、越界、重叠、控制台报错与资源加载 |
| `truss tool implspec build-view-prototype` | `<单元目录>` 等参数 | 根据页面单元规范与设计系统生成可交互原型 `prototype.html` |
| `truss tool implspec merge-unit-spec` | 增量与基准路径参数 | 将带「（增量）」标题的单元增量规范按章节键与行键合并到主规范 |
| `truss tool implspec production` | 项目渲染配置参数 | 调用项目静态渲染命令，记录组件源码与 HTML 摘要供原型构建复核 |

### 设计系统与视觉 QA 工具（`design`）

| 调用命令 | 常用参数 | 作用与输出 |
|---|---|---|
| `truss tool design build` | `<风格目录> [--activate]` | 由 `tokens.json` 与 `DESIGN.md` 构建 CSS 变量、Tailwind v4 主题、Pencil 变量与 `build/index.json` 并校验对比度 |
| `truss tool design fonts` | `<风格目录>` | 将 `build/index.json` 用到的 Fontsource 网页字体批量下载到本地 `assets/fonts/` 供离线使用 |
| `truss tool design serve` | `<design-styles目录> [--slug <风格>] [--port <端口>] [--no-open]` | 启动本地预览服务器打开 `<slug>/web/`，支持按需拉取字体与网页内联编辑 |
| `truss tool design web-qa` | `<风格目录> [--interactions <脚本>] [--direction <方向名>]` | 用本机 Chrome 检查全部组件与屏幕预览的交互状态、硬编码数值、溢出、字体与控制台报错并输出报告和截图 |
| `truss tool design style-detect` | `<风格目录> [--screen <名>] [--direction <方向名>] [--scope type,layout]` | 扫描屏幕预览的排版/布局反模式并截取色觉模拟与眯眼测试图；对照 `DESIGN.md`「已知取舍」判定未声明问题 |

> 浏览器依赖说明：`check-view-layout`、`web-qa`、`style-detect` 使用 `playwright-core` 调用本机 Chrome/Chromium（可通过环境变量 `CHROME_PATH` 指定可执行路径）。`truss doctor` 的 `environment` 会自动报告浏览器探测结果。

---
name: pmcoder-init-codebase
description: |
  根据现有代码和项目类型，建立或补齐指定范围的项目规范。
  当项目已有实现、缺少项目规范或单元主规范时使用；用户说"初始化文档规范""给老项目补规范""从代码补齐单元主规范""把现有项目接入 pmcoder""init specs""init from codebase"时使用。
  只规划代码架构、不生成整套规范时用 `pmcoder-build-appframework`。
license: MIT
metadata:
  author: openspec
  version: "1.0"
---

先确认初始化范围（架构规范、功能模块规范或全量）。从项目已有实现建立 `$ROOT/specs/` 长期规范，按[规范归属与交付范围](../pmcoder-archive-change/references/artifact-scope.md)判断附属文件。

这是一次**由 agent 驱动**的操作——你将扫描代码库，推导架构和功能域，直接生成规范文档。

**适用场景**：从已有实现建立基线，或为已登记单元补齐缺失的主规范。`$ROOT` 取[本地跟踪](../pmcoder-write-plans/SKILL.md#本地跟踪)的 root 或已确认资料目录。

**输入**：在 `/pmcoder-init-codebase` 之后可选指定目标代码库路径（默认为当前工作目录）。

**术语约定**：
- **功能实现单元（Feature-Impl-Unit）**：从业务能力映射而来的最小架构实现边界，ID 格式为 `{domain}-{dev-type}-{feature}`
- **功能模块（Feature Module）**：业务上共同理解或维护的一组能力。按[长期规范的组织与定位](../pmcoder-archive-change/references/artifact-scope.md#长期规范的组织与定位)选择实际章节、文件与目录。

---

## 步骤

### Step 1: 前置检查

核对已确认范围与 `$ROOT/specs/`。仅架构跳过 Step 5、7，Step 8 只登记架构和日志链接。仅功能模块复用已有架构，跳过 Step 4、6。全量执行全部步骤。

已有文档默认复用，补齐缺项。沿用已确认的架构、分组与单元 ID。若需覆盖已有内容或处理归属冲突，列出差异，取得确认后再写。补齐主规范时只更新相关链接、摘要和初始化记录。

### Step 2: 加载业务模板

从已安装的 [pmcoder-archive-change](../pmcoder-archive-change/SKILL.md) 技能目录读取 `templates/` 中对应的共享模板。

将解析出的模板路径映射存入变量，后续步骤按此映射读取模板：
- `TEMPLATE_REQUIREMENT` → requirement.md 模板绝对路径
- `TEMPLATE_FEATURE_ARCH` → feature-arch.md 模板绝对路径
- `TEMPLATE_API_IPC` → api-ipc.md 模板绝对路径（ipc.md 与 api.md 共用）
- `TEMPLATE_DATA_MODEL` → data-model.md 模板绝对路径
- `TEMPLATE_UI_WIREFRAME` → ui-wireframe.md 模板绝对路径
- `TEMPLATE_FEATURE_INDEX` → feature-index.md 模板绝对路径
- `TEMPLATE_CHANGELOG_ENTRY` → changelog-entry.md 模板绝对路径
- `TEMPLATE_CHANGELOG_INDEX` → changelog-index.md 模板绝对路径

涉及功能模块时，另从 [pmcoder-write-implspec](../pmcoder-write-implspec/SKILL.md) 读取 `templates/impl.md` 对应类型块，记为 `TEMPLATE_IMPL`。所需模板缺失时报告路径并停止。首次使用时为本技能及上述两项依赖准备脚本环境，可运行 `node "<pmcoder 目录>/scripts/sync-skills.mjs" --install`。

### Step 3: 扫描代码库

**3a. 读取配置文件**

按优先级扫描以下文件（存在则读取，不存在则跳过）：

| 文件 | 用途 |
|------|------|
| `package.json` | 技术栈、依赖、脚本 |
| `tsconfig.json` / `tsconfig.*.json` | TypeScript 配置、路径别名 |
| `vite.config.*` / `webpack.config.*` | 构建工具配置 |
| `electron.vite.config.*` | Electron 构建配置 |
| `Cargo.toml` | Rust 项目依赖 |
| `pyproject.toml` / `requirements.txt` | Python 项目依赖 |
| `go.mod` | Go 项目依赖 |
| `docker-compose.yml` / `Dockerfile` | 容器化配置 |
| `.env.example` | 环境变量结构 |

**3b. 扫描目录结构**

读取顶层目录结构（深度 2-3 层），重点关注：

- `src/` 下的分层结构（main/renderer、frontend/backend、api/ui、core/lib 等）
- 路由文件（`routes/`、`pages/`、`router.ts` 等）
- 服务/模块文件（`services/`、`handlers/`、`controllers/`、`ipc/` 等）
- CLI、公开库、底座与 Agent 入口（`bin/`、`cli.*`、`commands/`、`package.json` `exports`、`index.*`、`lib/`、`components/`、`middleware/`、`skills/`、`agents/` 等）
- 数据层文件（`models/`、`db/`、`schema/`、`migrations/` 等）
- 状态管理文件（`store/`、`stores/`、`state/` 等）
- 接口定义文件（`ipc/`、`api/`、`controllers/`、`preload.*`、`*.handler.ts` 等）
- 数据定义文件（`prisma/schema.prisma`、`models/`、`entities/`、`migrations/`、`*.schema.ts` 等）

**3c. 识别技术栈**

从配置文件和目录结构中提取：
- 运行环境（桌面/Web/移动/服务端/CLI/代码库/Agent 框架）
- 框架（React/Vue/Electron/Next.js 等）
- 语言（TypeScript/JavaScript/Python/Go/Rust 等）
- 数据存储（SQLite/PostgreSQL/Redis/文件系统等）
- 构建工具、状态管理方案、样式方案

### Step 4: 推导架构

**4a. 推导项目架构**

基于扫描结果，推导：
- 技术栈清单（框架、语言、主要依赖及版本）
- 目录结构说明（各目录职责）
- 模块划分（核心模块及其职责）
- 构建与部署方式

**4b. 推导系统架构**

基于扫描结果，推导：
- 系统概述（单机/C/S/微服务等形态）
- 进程/服务模型（进程数量、通信方式）
- 数据存储方案
- 外部依赖

**4c. 与用户确认架构推导结果**

首次推导或发现与已确认架构有差异时，展示推导出的架构摘要，询问：
- 推导是否准确，有无重大偏差
- 是否有需要补充的关键信息（如特殊的部署方式、外部服务依赖等）

### Step 5: 识别功能域

**5a. 扫描功能入口**

扫描以下位置识别功能模块：
- 路由定义文件（提取页面路径和组件名）
- IPC handler 注册文件（提取 channel 名称和处理函数）
- API 路由文件（提取端点路径和控制器）
- 服务模块文件（提取服务类/函数名）
- CLI 命令、公开库导出、通用基础组件/底座中间件、Agent/Skill 定义文件（提取命令/公开入口/组件接口/工作流能力）
- Store/状态文件（提取状态域名称）

**5b. 映射功能实现单元并确定归属**

读取 `pmcoder-write-prd/references/capability-guide.md`，按命名规范将识别到的功能入口映射为功能实现单元：

- 格式：`{domain}-{dev-type}-{feature}`
- `view` 类型：对应独立图形页面/视图级功能
- `service` 类型：对应维护业务状态或异步调度的运行时服务模块
- `module` 类型：对应纯库/SDK/解析器（`library`）、CLI/非 GUI 命令入口（`cli`）、跨页底座/通用基础组件/中间件（`infra`）或 Agent/Skill 工作流（`agent`）

结合 Domain、已有文档和业务边界确定分组。列出单元 ID、实际主规范路径、原型和共享定义，检查域内与跨域路径冲突。简单能力可平铺，多个子能力可按业务嵌套。

**5c. 与用户确认 Domain 分组**

首次分组或发现归属变化时，展示识别到的功能实现单元列表和建议的 Domain 分组，询问：
- 分组是否合理
- 是否有遗漏的功能模块
- 是否有需要合并或拆分的单元

### Step 6: 生成架构文档

**6a. 生成项目架构文档**

- 复用已有架构说明。项目与系统架构可共用一个文件，按独立维护需求拆分。
- 参考现有项目的文档结构（如存在），或按以下章节生成：
  - `## 1. 技术栈`（表格：层级、技术、版本约束）
  - `## 2. 目录结构`（代码块展示，含各目录职责注释）
  - `## 3. 模块划分`（核心模块及职责说明）
  - `## 4. 构建与部署`（构建命令、产物说明）
  - `## 5. 开发规范`（命名约定、代码组织原则，可选）

**6b. 生成系统架构文档**

- 按实际需要组织以下内容：
  - `## 1. 系统概述`（形态、交付方式、运行环境）
  - `## 2. 进程/服务模型`（架构图 + 说明）
  - `## 3. 数据存储`（存储方案、数据流向）
  - `## 4. 外部依赖`（第三方服务、二进制依赖等）
  - `## 5. 扩展性与可靠性`（可选，如有明显设计）

**文件头部格式**：

```markdown
# {项目名} {项目/系统}架构规范

> 版本：V1.0 ({今日日期})
> 来源：由 pmcoder-init-codebase 从代码库逆向生成

---
```

### Step 7: 生成功能模块文档

按 Step 5 确认的位置建立主规范，优先链接已有权威定义。下方附属模板与填写步骤按需选取，内容可放在已有文档中。文件名仅标识模板。

**必须先读取模板**（使用 Step 2 解析出的模板路径变量）。模板注释中「取自变更目录 xxx」的来源说明，在逆向推导时改为从代码提取；模板中链接到归档变更的位置，按下方各文件的规则填写（如来源列填「代码逆向推导」）：

| 内容 | 必须读取的模板变量 | 生成条件 |
|----------|---------------|----------|
| 需求摘要 | `$TEMPLATE_REQUIREMENT` | 需独立查阅或已有索引依赖需求章节 |
| 共享架构 | `$TEMPLATE_FEATURE_ARCH` | 职责、依赖或决策需要跨单元维护 |
| 单元主规范 | `$TEMPLATE_IMPL` | 确认范围内每个已有实现的活跃单元 |
| `ui-wireframe.md` | `$TEMPLATE_UI_WIREFRAME` | 需维护的 view 画面 |
| `ipc.md`、`api.md` | `$TEMPLATE_API_IPC` | 各协议下需独立约定的调用 |
| `data-model.md` | `$TEMPLATE_DATA_MODEL` | 需独立维护的业务实体 |

---

**先建立单元主规范**：

1. 按清单从项目索引定位主规范。唯一且归属匹配时复核并复用。索引缺项时核对已有文件与活跃变更。已有行为发生变化时交给常规增量流程。若已有活跃变更正在首建该单元，先核实基准和范围，避免把未交付的设计写入主规范。
2. 缺失时，从实际入口追到调用方、状态与可观察结果，核对正常、异常、重试及测试证据。按 `pmcoder-write-implspec/references/{type}-spec-guide.md` 的填写规则和自检清单，在目标位置写完整规范。关联上游能力或上游依据写明「代码逆向推导」并相对链接到实现。已有规则编号按来源引用，无编号时直接写规则正文。
3. `module` 记录入口、输入输出、副作用、兼容约束和核心分支。`service` 记录触发、并发、容错和状态迁移。`view` 记录页面、状态画面、数据、组件、元素及交互。保留已有固定标识，为新逻辑分配类型指南规定的稳定编号，表格行键须唯一。
4. 逐项对照源码复核。影响入口、行为或单元边界的证据缺失时，报告阻塞及待核实路径，暂停该单元发布。完成后从主规范提取需求摘要，供后续变更按固定标识写增量。

**requirement.md 生成规则**：
- 使用 `$TEMPLATE_REQUIREMENT` 模板
- **模块概要**：从代码推导该模块的功能概述（1-3 句），标注「来源：代码逆向推导」
- 沿用已有需求锚点时按单元维护 `## {unit-id}` 章节
- 每个章节包含：
  - **概述**：功能概述（1-2 句）
  - **主规范**：按当前文档位置链接到实际文件
  - **核心功能**表格，列定义必须与模板一致：

    | 变更类型 | 功能名称 | 功能摘要 | 关键业务规则 | 优先级 | 来源 |
    |----------|----------|----------|--------------|:------:|------|
    | 现有能力 | {{name}} | {{用户目标与结果}} | {{规则引用或简述}} | — | 代码逆向推导 |

  - 存量功能登记为 `现有能力`。仅依据用户确认或已有需求记录优先级，缺少依据时填 `—`。详细约束通过主规范查阅。
  - 来源列填写 `代码逆向推导`（后续 sync-specs 追加时会填变更路径链接）

---

**feature-arch.md 生成规则**：
- 使用 `$TEMPLATE_FEATURE_ARCH` 模板
- 此文件是**模块级的完整架构描述**，不是某次操作的快照——目标是反映模块的当前全貌
- 按模板章节结构逐项填充：
  - **架构定位**：该模块在整体架构中的位置、核心职责，并在「代码真源入口」写明扫描到的核心源码目录与入口文件
  - **进程与通信**：进程间通信方式（无多进程场景则标注"单进程，无跨进程通信"）
  - **数据流**：关键数据流路径（可包含 Mermaid 图）
  - **状态管理**：前端状态与后端状态的关系
  - **关键设计决策**：从代码中推导的重要架构决策
- 不确定的部分标注「待确认」，但保留章节标题不删除

---

**ipc.md / api.md 生成规则**：
- 对入选的调用按实际协议使用 `$TEMPLATE_API_IPC`，REST 与 IPC 分别描述。
- **接口总览**：沿用已登记的 channel/endpoint 编号，汇总同一模块两个协议的已有编号后，仅为新增项接续分配唯一的 `API-NNN`
- **接口详细定义**：对每个 channel/endpoint：
  - 从代码中提取请求/响应的 TypeScript 类型定义（或等效语言的类型）
  - 若类型无法从代码精确提取，写出推导结果并标注「待确认」
  - 错误场景从代码中的 try-catch / error handler 推导

---

**data-model.md 生成规则**：
- 使用 `$TEMPLATE_DATA_MODEL` 模板
- 只展开入选实体，复用已有权威定义，单元工作文件的兼容约束链接到所属格式说明。
- **实体关系**：从代码中推导 ER 关系，用 Mermaid erDiagram 语法（无法精确推导时用文字描述）
- **实体定义**：对每个实体，从代码中提取字段表：

  | 字段 | 类型 | 约束 | 默认值 | 说明 |
  |------|------|------|--------|------|
  | 从模型定义逐字段提取 | | | | |

- **索引、业务约束、关系约束与级联规则**：从模型定义、迁移文件提取，无法推导时标注「待确认」

- **枚举定义**：从代码中的 enum/常量定义提取
- 不确定的部分标注「待确认」

---

**ui-wireframe.md 生成规则**：
- 使用 `$TEMPLATE_UI_WIREFRAME` 模板，按主规范的页面清单与状态画面组织。已有匹配原型时链接到对应画面。仅缺少原型的单元按下方规则生成 ASCII 草图，来源写「代码逆向推导」
- **概述**：从路由定义和组件结构推导该模块的 UI 整体布局说明（页面间导航关系、全局布局约束）
- **单元章节**：为该模块下每个 view 类型实现单元创建 `## {unit-id}` 章节，章节内每个页面或状态一个 `### {page-name} · {state}` 子章节
  - 从路由/组件代码中推导页面名称和路径
  - **生成 ASCII 线框图**：从组件代码中识别页面的主要区域组成（header、sidebar、table、form、modal、list、card 等），按代码中的布局结构（flex/grid/嵌套关系）推导空间位置，生成 ASCII 线框图
  - 线框图精度要求：反映主要区域的相对位置和嵌套关系即可，不需要精确到像素级交互细节
  - 在线框图下方标注布局说明（从代码中的 CSS/样式类推导尺寸、间距、响应式断点等，无法推导的标注「待确认」）
  - 多种页面状态（常规、空状态、加载中等）：如代码中有明确的条件渲染分支，为每种状态生成独立的 `###` 子章节线框图；无法识别的状态不强制生成
- 若该模块下无 view 类型实现单元，跳过生成

### Step 8: 更新规范索引

按[长期规范的组织与定位](../pmcoder-archive-change/references/artifact-scope.md#长期规范的组织与定位)选用项目入口。新库参考 `$TEMPLATE_FEATURE_INDEX`。按 ID 更新已有行，核对主规范与原型实际链接。补齐架构、共享资料与日志的导航。沿用已有功能索引时保留原列和需求锚点。

### Step 9: 生成初始化变更日志

按 `init-from-codebase` 查重。补齐时在原记录中更新对应单元和文件清单，复用索引行。无新增内容时直接校验。

按项目日志格式或 `$TEMPLATE_CHANGELOG_INDEX` 登记实际变化，来源写「代码逆向推导」，链接到实现依据。独立明细按 `$TEMPLATE_CHANGELOG_ENTRY` 记录具体变动并从日志链接过去。

### Step 10: 校验与显示总结

涉及功能模块时，向 [check-baseline.mjs](scripts/check-baseline.mjs) 逐个传入 Step 5 确认的全部目标 ID，核对索引链接、主规范唯一性和类型格式。省略 ID 会检查索引全部活跃单元。所有范围都运行第二条检查站内链接、锚点与索引。

```bash
node "<本技能目录>/scripts/check-baseline.mjs" --root "<$ROOT>" <unit-id> ...
node "<pmcoder-archive-change 目录>/scripts/check-specs.mjs" --root "<$ROOT>"
```

检查退出码和 `ok`，修正范围内的问题后复验。按实际范围报告文件路径、新建与复用的单元数、检查结果及待确认项。目标未全部通过时列出已完成 ID、阻塞原因和接续位置。

---

## 核心原则

- **推导优先，确认关键节点**：尽量从代码中自动推导，仅在 Domain 分组和架构准确性上与用户确认，避免过多打断
- **标注来源**：所有逆向推导的内容都标注「来源：代码逆向推导」，让后续维护者知道哪些内容需要人工核实
- **不完整优于不准确**：宁可标注「待补充」，也不要填写不确定的内容

---

## 边界与注意事项

- 若代码库根目录不存在任何配置文件（package.json、Cargo.toml 等），提示用户确认目标路径是否正确
- Domain 分组不明确时，必须使用 AskUserQuestion 询问用户
- 架构推导结果与用户确认有重大偏差时，重新推导后再生成文档
- 写入时只创建目标文件需要的目录
- 功能实现单元命名遵循 `{domain}-{dev-type}-{feature}` 规范，详见 `pmcoder-write-prd/references/capability-guide.md`

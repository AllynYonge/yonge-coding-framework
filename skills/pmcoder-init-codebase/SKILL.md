---
name: pmcoder-init-codebase
description: |
  从已有代码库逆向生成 `openspec/specs/` 下的整套规范文档。
  当项目已有代码、但还没有 openspec 规范文档时使用；用户说"初始化文档规范""给老项目补规范""把现有项目接入 pmcoder""init specs""init from codebase"时使用。
  只规划代码架构、不生成整套规范时用 `pmcoder-build-appframework`。
license: MIT
metadata:
  author: openspec
  version: "1.0"
---

从已有代码库逆向生成 `openspec/specs/` 下的完整规范文档体系，包括：架构文档初始化、功能模块识别与文档生成、功能索引生成、初始化变更日志。

这是一次**由 agent 驱动**的操作——你将扫描代码库，推导架构和功能域，直接生成规范文档。

**适用场景**：项目已有代码，但 `openspec/specs/` 目录为空或不存在，需要从零建立规范文档体系。

**输入**：在 `/pmcoder-init-codebase` 之后可选指定目标代码库路径（默认为当前工作目录）。

**术语约定**：
- **功能实现单元（Feature-Impl-Unit）**：从业务能力映射而来的最小架构实现边界，ID 格式为 `{domain}-{dev-type}-{feature}`
- **功能模块（Feature Module）**：按 Domain 分组的目录，包含该域下所有功能实现单元的需求、架构、接口、数据模型文件
- **功能模块目录命名**：使用实现单元 ID 中的 Domain 部分，采用 kebab-case 多段命名，最多支持 4 段（如 `smart-monitor-strategy-config`、`smart-monitor-alert-rule`），以充分表达模块的业务层级和所属关系。避免过于笼统的单词命名（如 `monitor`、`config`），也避免超过 4 段导致路径过长

---

## 步骤

### Step 1: 前置检查

检查 `openspec/specs/` 目录状态：

- 若 `openspec/specs/architecture/project/project-arch-spec.md` 或 `system-arch-spec.md` **已存在**，使用 **AskUserQuestion 工具**询问用户：
  - 是否覆盖已有架构文档（会丢失现有内容）
  - 还是跳过架构文档生成，仅补充功能模块文档
- 若 `openspec/specs/features/` 下已有功能模块目录，同样询问是否追加还是覆盖

### Step 2: 加载归档模板配置

运行以下命令获取项目使用的 schema 及其模板路径：

```bash
cat openspec/config.yaml  # 读取 schema 字段
openspec schema which "<schema-name>" --json  # 获取 schema 目录
```

运行 `openspec schema validate "<schema-name>" --json`，校验失败时报告 `issues` 并停止。从 `schema which` 返回的 `path` 下读取 `schema.yaml`，提取 `archive.outputs` 中声明的 `template`。模板路径相对于该目录的 `templates/` 解析，例如 `archive/requirement.md` → `<schemaDir>/templates/archive/requirement.md`。

将解析出的模板路径映射存入变量，后续步骤按此映射读取模板：
- `TEMPLATE_REQUIREMENT` → requirement.md 模板绝对路径
- `TEMPLATE_FEATURE_ARCH` → feature-arch.md 模板绝对路径
- `TEMPLATE_API_IPC` → api-ipc.md 模板绝对路径（ipc.md 与 api.md 共用）
- `TEMPLATE_DATA_MODEL` → data-model.md 模板绝对路径
- `TEMPLATE_UI_WIREFRAME` → ui-wireframe.md 模板绝对路径
- `TEMPLATE_FEATURE_INDEX` → feature-index.md 模板绝对路径
- `TEMPLATE_CHANGELOG_ENTRY` → changelog-entry.md 模板绝对路径
- `TEMPLATE_CHANGELOG_INDEX` → changelog-index.md 模板绝对路径

若 `openspec/config.yaml` 不存在或未声明 schema，使用默认值 `pmcoder-spec-driven`。若 schema 目录不存在或 `schema.yaml` 中无 `archive.outputs`，报错并停止。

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

- `src/` 下的分层结构（main/renderer、frontend/backend、api/ui 等）
- 路由文件（`routes/`、`pages/`、`router.ts` 等）
- 服务/模块文件（`services/`、`handlers/`、`controllers/`、`ipc/` 等）
- 数据层文件（`models/`、`db/`、`schema/`、`migrations/` 等）
- 状态管理文件（`store/`、`stores/`、`state/` 等）
- 接口定义文件（`ipc/`、`api/`、`controllers/`、`preload.*`、`*.handler.ts` 等）
- 数据定义文件（`prisma/schema.prisma`、`models/`、`entities/`、`migrations/`、`*.schema.ts` 等）

**3c. 识别技术栈**

从配置文件和目录结构中提取：
- 运行环境（桌面/Web/移动/服务端）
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

使用 **AskUserQuestion 工具**，展示推导出的架构摘要，询问：
- 推导是否准确，有无重大偏差
- 是否有需要补充的关键信息（如特殊的部署方式、外部服务依赖等）

### Step 5: 识别功能域

**5a. 扫描功能入口**

扫描以下位置识别功能模块：
- 路由定义文件（提取页面路径和组件名）
- IPC handler 注册文件（提取 channel 名称和处理函数）
- API 路由文件（提取端点路径和控制器）
- 服务模块文件（提取服务类/函数名）
- Store/状态文件（提取状态域名称）

**5b. 映射功能实现单元并确定模块目录**

读取 `pmcoder-write-prd/references/capability-guide.md`，按命名规范将识别到的功能入口映射为功能实现单元：

- 格式：`{domain}-{dev-type}-{feature}`
- `view` 类型：对应页面/组件级功能
- `service` 类型：对应服务模块/后端处理逻辑

按实现单元 ID 中的 Domain 部分分组为功能模块：
- **模块目录命名**：使用语义化的 kebab-case 多词命名，描述该模块的业务职责，如 `project-management`、`video-export`，不使用单个单词或机械拼接前缀
- 优先匹配已有功能模块目录：若 `openspec/specs/features/` 下已存在语义匹配的目录，直接复用
- 仅当无匹配时，才创建新目录

**5c. 与用户确认 Domain 分组**

使用 **AskUserQuestion 工具**，展示识别到的功能实现单元列表和建议的 Domain 分组，询问：
- 分组是否合理
- 是否有遗漏的功能模块
- 是否有需要合并或拆分的单元

### Step 6: 生成架构文档

**6a. 生成项目架构文档**

- 路径：`openspec/specs/architecture/project/project-arch-spec.md`
- 参考现有项目的文档结构（如存在），或按以下章节生成：
  - `## 1. 技术栈`（表格：层级、技术、版本约束）
  - `## 2. 目录结构`（代码块展示，含各目录职责注释）
  - `## 3. 模块划分`（核心模块及职责说明）
  - `## 4. 构建与部署`（构建命令、产物说明）
  - `## 5. 开发规范`（命名约定、代码组织原则，可选）

**6b. 生成系统架构文档**

- 路径：`openspec/specs/architecture/system/system-arch-spec.md`
- 按以下章节生成：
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

对每个确认后的功能模块，在 `openspec/specs/features/{module}/` 下生成：

**必须先读取模板**（使用 Step 2 解析出的模板路径变量）。模板注释中「取自变更目录 xxx」的来源说明，在逆向推导时改为从代码提取；模板中链接到归档变更的位置，按下方各文件的规则填写（如来源列填「代码逆向推导」）：

| 目标文件 | 必须读取的模板变量 | 生成条件 |
|----------|---------------|----------|
| `requirement.md` | `$TEMPLATE_REQUIREMENT` | 始终生成 |
| `feature-arch.md` | `$TEMPLATE_FEATURE_ARCH` | 始终生成 |
| `ui-wireframe.md` | `$TEMPLATE_UI_WIREFRAME` | 仅当模块含 view 类型单元 |
| `ipc.md` 或 `api.md` | `$TEMPLATE_API_IPC` | 代码中存在接口定义信号时生成 |
| `data-model.md` | `$TEMPLATE_DATA_MODEL` | 代码中存在数据层信号时生成 |

---

**requirement.md 生成规则**：
- 使用 `$TEMPLATE_REQUIREMENT` 模板
- **变更历史表**：来源变更填 `init-from-codebase`，变更说明填「从代码逆向推导初始化」
- **模块概要**：从代码推导该模块的功能概述（1-3 句），标注「来源：代码逆向推导，待补充完整规范」
- 为每个功能实现单元创建 `## {unit-id}` 章节（章节 ID 用作锚点，供 feature-index.md 链接）
- 每个章节包含：
  - **概述**：功能概述（1-2 句）
  - **主规范**：写「待生成」，初始化时还没有单元主规范
  - **核心功能**表格，列定义必须与模板一致：

    | 变更类型 | 功能名称 | 功能摘要 | 关键业务规则 | 优先级 | 来源 |
    |----------|----------|----------|--------------|:------:|------|
    | 新增 | {{name}} | {{summary}} | {{规则要点，不确定标注"待确认"}} | P1 | 代码逆向推导 |

  - 变更类型统一为 `新增`（初始化场景）
  - 来源列填写 `代码逆向推导`（后续 sync-specs 追加时会填变更路径链接）

---

**feature-arch.md 生成规则**：
- 使用 `$TEMPLATE_FEATURE_ARCH` 模板
- 此文件是**模块级的完整架构描述**，不是某次操作的快照——目标是反映模块的当前全貌
- **变更历史表**：来源变更填 `init-from-codebase`
- 按模板章节结构逐项填充：
  - **架构定位**：该模块在整体架构中的位置、核心职责
  - **进程与通信**：进程间通信方式（无多进程场景则标注"单进程，无跨进程通信"）
  - **数据流**：关键数据流路径（可包含 Mermaid 图）
  - **状态管理**：前端状态与后端状态的关系
  - **关键设计决策**：从代码中推导的重要架构决策
- 不确定的部分标注「待确认」，但保留章节标题不删除

---

**ipc.md / api.md 生成规则**：
- 使用 `$TEMPLATE_API_IPC` 模板，按模板开头的类型标记说明处理：Electron/Tauri 项目以 IPC 类型处理，Web 项目以 REST 类型处理
- 此文件是**模块级的完整接口描述**
- **变更历史表**：来源变更填 `init-from-codebase`
- **接口总览**：从代码中扫描该模块相关的所有 channel/endpoint，按扫描顺序编号 `API-NNN` 填入总览表
- **接口详细定义**：对每个 channel/endpoint：
  - 从代码中提取请求/响应的 TypeScript 类型定义（或等效语言的类型）
  - 若类型无法从代码精确提取，写出推导结果并标注「待确认」
  - 错误场景从代码中的 try-catch / error handler 推导
- Web 项目生成 `api.md`，Electron/Tauri 项目生成 `ipc.md`，按实际技术栈决定
- 若该模块下扫描不到任何接口信号，跳过生成

---

**data-model.md 生成规则**：
- 使用 `$TEMPLATE_DATA_MODEL` 模板
- 此文件是**模块级的完整数据模型描述**
- **变更历史表**：来源变更填 `init-from-codebase`
- **实体关系**：从代码中推导 ER 关系，用 Mermaid erDiagram 语法（无法精确推导时用文字描述）
- **实体定义**：对每个实体，从代码中提取字段表：

  | 字段 | 类型 | 约束 | 默认值 | 说明 |
  |------|------|------|--------|------|
  | 从模型定义逐字段提取 | | | | |

- **索引、业务约束、关系约束与级联规则**：从模型定义、迁移文件提取，无法推导时标注「待确认」

- **枚举定义**：从代码中的 enum/常量定义提取
- 不确定的部分标注「待确认」
- 若该模块下扫描不到任何数据层信号，跳过生成

---

**ui-wireframe.md 生成规则**：
- 使用 `$TEMPLATE_UI_WIREFRAME` 模板。逆向推导时还没有 view 规范和交互原型，每个 view 单元一律按模板「原型缺失」写法生成，来源写「代码逆向推导」
- **变更历史表**：来源变更填 `init-from-codebase`
- **概述**：从路由定义和组件结构推导该模块的 UI 整体布局说明（页面间导航关系、全局布局约束）
- **单元章节**：为该模块下每个 view 类型实现单元创建 `## {unit-id}` 章节，章节内每个页面或状态一个 `### {page-name} · {state}` 子章节
  - 从路由/组件代码中推导页面名称和路径
  - **生成 ASCII 线框图**：从组件代码中识别页面的主要区域组成（header、sidebar、table、form、modal、list、card 等），按代码中的布局结构（flex/grid/嵌套关系）推导空间位置，生成 ASCII 线框图
  - 线框图精度要求：反映主要区域的相对位置和嵌套关系即可，不需要精确到像素级交互细节
  - 在线框图下方标注布局说明（从代码中的 CSS/样式类推导尺寸、间距、响应式断点等，无法推导的标注「待确认」）
  - 多种页面状态（常规、空状态、加载中等）：如代码中有明确的条件渲染分支，为每种状态生成独立的 `###` 子章节线框图；无法识别的状态不强制生成
- 在「后续建议」第 4 条中保留生成交互原型的提示
- 若该模块下无 view 类型实现单元，跳过生成

### Step 8: 更新功能索引

- 创建或更新 `openspec/specs/features/feature-index.md`
- 必须先读取 `$TEMPLATE_FEATURE_INDEX` 模板
- 按功能模块分组，每个模块一个 `## {module}` 章节
- 每个模块章节包含：模块简介 + 功能实现单元索引表
- 索引表列定义必须与模板一致：

  | 实现单元 ID | 类型 | 说明 | 来源变更 | 状态 | 链接 |
  |-------------|------|------|----------|------|------|
  | `{{unit-id}}` | view/service | {{one-line}} | `init-from-codebase` | active | [requirement.md#{{unit-id}}](./{{module}}/requirement.md#{{unit-id}}) |

- **链接规则**：链接指向 `requirement.md` 中对应的 `## {unit-id}` 锚点
- **去重逻辑**：如果重复运行，已存在的实现单元行更新说明，不重复追加
- 此索引供后续新变更创建功能实现单元时查阅，用于判断是否需要新建或复用已有单元

### Step 9: 生成初始化变更日志

**9a. 创建变更记录文件**
- 路径：`openspec/specs/changelog/PR-change/yyyy-mm-dd-init-from-codebase.md`
- 必须先读取 `$TEMPLATE_CHANGELOG_ENTRY` 模板
- 变更记录不仅列出文件清单，还要说明每个文件的具体变动内容（如「新增 3 个功能实现单元」「推导了 5 个 IPC channel」「识别了 4 个数据实体」）
- 来源标注为「代码逆向推导」

**9b. 更新变更索引**
- 创建或更新 `openspec/specs/changelog/PR-change-index.md`
- 必须先读取 `$TEMPLATE_CHANGELOG_INDEX` 模板；模板中的 `{{target-name}}` 取 `yyyy-mm-dd-init-from-codebase`

### Step 10: 显示总结

输出生成的文件清单和后续建议：

```
## openspec/specs 初始化完成

已生成架构文档：
  - `specs/architecture/project/project-arch-spec.md`
  - `specs/architecture/system/system-arch-spec.md`

已生成功能模块：
  - `specs/features/{module}/` — requirement.md、feature-arch.md、ipc.md、data-model.md（共 N 个模块，M 个功能实现单元）

功能索引：
  - `specs/features/feature-index.md`

变更日志：
  - `specs/changelog/PR-change/yyyy-mm-dd-init-from-codebase.md`

---

**后续建议**：
1. 检查并补充架构文档中标注「待确认」的内容
2. 检查 ipc.md / api.md 中的接口类型推导是否准确
3. 检查 data-model.md 中的实体字段和关系是否完整
4. 新建 OpenSpec 变更，在变更中使用 pmcoder-write-implspec 为各功能实现单元生成完整的实现规范（view 单元同时生成交互原型），再用 pmcoder-archive-change 归档：归档时生成 units/ 下的主规范与原型，并按原型重写 ui-wireframe.md 中的 ASCII 草图
5. 使用 pmcoder-write-api 补充/完善接口规约
6. 使用 pmcoder-write-datamodel 补充/完善数据模型文档
```

---

## 核心原则

- **推导优先，确认关键节点**：尽量从代码中自动推导，仅在 Domain 分组和架构准确性上与用户确认，避免过多打断
- **标注来源**：所有逆向推导的内容都标注「来源：代码逆向推导」，让后续维护者知道哪些内容需要人工核实
- **不完整优于不准确**：宁可标注「待补充」，也不要填写不确定的内容

---

## 护栏

- 若代码库根目录不存在任何配置文件（package.json、Cargo.toml 等），提示用户确认目标路径是否正确
- Domain 分组不明确时，必须使用 AskUserQuestion 询问用户
- 架构推导结果与用户确认有重大偏差时，重新推导后再生成文档
- 目录不存在时自动创建（`openspec/specs/architecture/`、`openspec/specs/features/`、`openspec/specs/changelog/PR-change/`）
- 功能实现单元命名遵循 `{domain}-{dev-type}-{feature}` 规范，详见 `pmcoder-write-prd/references/capability-guide.md`

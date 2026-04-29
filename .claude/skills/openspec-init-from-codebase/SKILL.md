---
name: openspec-init-from-codebase
description: |
  从已有代码库逆向生成 openspec/specs/ 下的完整规范文档体系。
  当用户有一个已存在的项目但没有 openspec 规范文档，需要初始化文档时使用。
  触发词：初始化文档规范、从代码库生成规范、逆向生成规范、init specs、init from codebase
license: MIT
metadata:
  author: openspec
  version: "1.0"
---

从已有代码库逆向生成 `openspec/specs/` 下的完整规范文档体系，包括：架构文档初始化、功能模块识别与文档生成、功能索引生成、初始化变更日志。

这是一次**由 agent 驱动**的操作——你将扫描代码库，推导架构和功能域，直接生成规范文档。

**适用场景**：项目已有代码，但 `openspec/specs/` 目录为空或不存在，需要从零建立规范文档体系。

**输入**：在 `/openspec-init-from-codebase` 之后可选指定目标代码库路径（默认为当前工作目录）。

---

## 步骤

### Step 1: 前置检查

检查 `openspec/specs/` 目录状态：

- 若 `openspec/specs/architecture/project/project-arch-spec.md` 或 `system-arch-spec.md` **已存在**，使用 **AskUserQuestion 工具**询问用户：
  - 是否覆盖已有架构文档（会丢失现有内容）
  - 还是跳过架构文档生成，仅补充功能模块文档
- 若 `openspec/specs/features/` 下已有功能模块目录，同样询问是否追加还是覆盖

### Step 2: 扫描代码库

**2a. 读取配置文件**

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

**2b. 扫描目录结构**

读取顶层目录结构（深度 2-3 层），重点关注：

- `src/` 下的分层结构（main/renderer、frontend/backend、api/ui 等）
- 路由文件（`routes/`、`pages/`、`router.ts` 等）
- 服务/模块文件（`services/`、`handlers/`、`controllers/`、`ipc/` 等）
- 数据层文件（`models/`、`db/`、`schema/`、`migrations/` 等）
- 状态管理文件（`store/`、`stores/`、`state/` 等）

**2c. 识别技术栈**

从配置文件和目录结构中提取：
- 运行环境（桌面/Web/移动/服务端）
- 框架（React/Vue/Electron/Next.js 等）
- 语言（TypeScript/JavaScript/Python/Go/Rust 等）
- 数据存储（SQLite/PostgreSQL/Redis/文件系统等）
- 构建工具、状态管理方案、样式方案

### Step 3: 推导架构

**3a. 推导项目架构**

基于扫描结果，推导：
- 技术栈清单（框架、语言、主要依赖及版本）
- 目录结构说明（各目录职责）
- 模块划分（核心模块及其职责）
- 构建与部署方式

**3b. 推导系统架构**

基于扫描结果，推导：
- 系统概述（单机/C/S/微服务等形态）
- 进程/服务模型（进程数量、通信方式）
- 数据存储方案
- 外部依赖

**3c. 与用户确认架构推导结果**

使用 **AskUserQuestion 工具**，展示推导出的架构摘要，询问：
- 推导是否准确，有无重大偏差
- 是否有需要补充的关键信息（如特殊的部署方式、外部服务依赖等）

### Step 4: 识别功能域

**4a. 扫描功能入口**

扫描以下位置识别功能模块：
- 路由定义文件（提取页面路径和组件名）
- IPC handler 注册文件（提取 channel 名称和处理函数）
- API 路由文件（提取端点路径和控制器）
- 服务模块文件（提取服务类/函数名）
- Store/状态文件（提取状态域名称）

**4b. 映射功能实现单元**

读取 `pmcoder2-requirement-impl-arch/references/capability-naming.md`，按命名规范将识别到的功能入口映射为功能实现单元：

- 格式：`{domain}-{dev-type}-{feature}`
- `view` 类型：对应页面/组件级功能
- `service` 类型：对应服务模块/后端处理逻辑

**4c. 与用户确认 Domain 分组**

使用 **AskUserQuestion 工具**，展示识别到的功能实现单元列表和建议的 Domain 分组，询问：
- 分组是否合理
- 是否有遗漏的功能模块
- 是否有需要合并或拆分的单元

### Step 5: 生成架构文档

**5a. 生成项目架构文档**

- 路径：`openspec/specs/architecture/project/project-arch-spec.md`
- 参考现有项目的文档结构（如存在），或按以下章节生成：
  - `## 1. 技术栈`（表格：层级、技术、版本约束）
  - `## 2. 目录结构`（代码块展示，含各目录职责注释）
  - `## 3. 模块划分`（核心模块及职责说明）
  - `## 4. 构建与部署`（构建命令、产物说明）
  - `## 5. 开发规范`（命名约定、代码组织原则，可选）

**5b. 生成系统架构文档**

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
> 来源：由 openspec-init-from-codebase 从代码库逆向生成

---
```

### Step 6: 生成功能模块文档

对每个确认后的功能模块，在 `openspec/specs/features/{module}/` 下生成：

**必须先读取模板**（与 `openspec-reorganize-specs` 共用同一套模板）：

| 目标文件 | 必须读取的模板 | 生成条件 |
|----------|---------------|----------|
| `requirement.md` | `openspec-reorganize-specs/references/requirement.md` | 始终生成 |
| `feature-arch.md` | `openspec-reorganize-specs/references/feature-arch.md` | 始终生成 |
| `ui-wireframe.md` | `openspec-reorganize-specs/references/ui-wireframe.md` | 仅当模块含 view 类型单元 |

**注意**：初始化阶段通常没有完整的接口定义和数据模型文档，`api.md`/`ipc.md` 和 `data-model.md` **跳过生成**，留待后续通过正常变更流程补充。

**requirement.md 生成规则**：
- 文件顶部写该模块的功能概述（从代码推导，1-3 句）
- 为每个功能实现单元创建 `## {unit-id}` 章节
- 每个章节包含：功能概述（1-2 句）+ 从代码中识别到的核心功能清单
- 标注「来源：代码逆向推导，待补充完整规范」

**feature-arch.md 生成规则**：
- 描述该模块的架构设计（数据流、状态管理、与其他模块的依赖关系）
- 基于代码扫描结果填写，标注「来源：代码逆向推导」
- 不确定的部分标注「待确认」

**ui-wireframe.md 生成规则**：
- 初始化阶段无法从代码生成 ASCII 线框图
- 生成文件但内容标注「待补充：请通过 pmcoder3a 生成页面实现规范后同步」

### Step 7: 更新功能索引

- 创建或更新 `openspec/specs/features/feature-index.md`
- 必须先读取 `openspec-reorganize-specs/references/feature-index.md` 模板
- 按功能模块分组，每个模块一个 `## {module}` 章节
- 每行记录：实现单元 ID、类型（view/service）、说明、来源（`init-from-codebase`）、状态（`逆向推导`）

### Step 8: 生成初始化变更日志

**8a. 创建变更记录文件**
- 路径：`openspec/specs/changelog/PR-change/yyyy-mm-dd-init-from-codebase.md`
- 必须先读取 `openspec-reorganize-specs/references/changelog-entry.md` 模板
- 记录：初始化来源（代码逆向）、生成的文件清单、推导依据

**8b. 更新变更索引**
- 创建或更新 `openspec/specs/changelog/PR-change-index.md`
- 必须先读取 `openspec-reorganize-specs/references/changelog-index.md` 模板

### Step 9: 显示总结

输出生成的文件清单和后续建议：

```
## openspec/specs 初始化完成

已生成架构文档：
  - `specs/architecture/project/project-arch-spec.md`
  - `specs/architecture/system/system-arch-spec.md`

已生成功能模块：
  - `specs/features/{module}/` — requirement.md、feature-arch.md（共 N 个模块，M 个功能实现单元）

功能索引：
  - `specs/features/feature-index.md`

变更日志：
  - `specs/changelog/PR-change/yyyy-mm-dd-init-from-codebase.md`

---

**后续建议**：
1. 检查并补充架构文档中标注「待确认」的内容
2. 使用 pmcoder3a/3b 为各功能实现单元生成完整的实现规范
3. 使用 pmcoder5 补充接口规约（api.md/ipc.md）
4. 使用 pmcoder4 补充数据模型文档（data-model.md）
```

---

## 文件模板（强制）

步骤 5-8 中创建的每个文件，**必须**先用 Read 工具读取对应的模板文件，然后严格按照模板的章节结构生成内容。**禁止**凭记忆或自行发挥文件结构。

**执行流程**：对每个要创建的文件：
1. `Read` 对应的模板文件
2. 将模板中的 `{{占位符}}` 替换为实际值
3. 按模板结构填入具体内容
4. 用 `Write` 写入目标路径

---

## 核心原则

- **推导优先，确认关键节点**：尽量从代码中自动推导，仅在 Domain 分组和架构准确性上与用户确认，避免过多打断
- **标注来源**：所有逆向推导的内容都标注「来源：代码逆向推导」，让后续维护者知道哪些内容需要人工核实
- **不完整优于不准确**：宁可标注「待补充」，也不要填写不确定的内容
- **复用模板**：与 `openspec-reorganize-specs` 共用同一套 references/ 模板，保证文档格式一致性
- **幂等性**：重复运行应产生相同结果（已存在的文件询问用户后再决定是否覆盖）

---

## 护栏

- 若代码库根目录不存在任何配置文件（package.json、Cargo.toml 等），提示用户确认目标路径是否正确
- Domain 分组不明确时，必须使用 AskUserQuestion 询问用户
- 架构推导结果与用户确认有重大偏差时，重新推导后再生成文档
- 目录不存在时自动创建（`openspec/specs/architecture/`、`openspec/specs/features/`、`openspec/specs/changelog/PR-change/`）
- 功能实现单元命名遵循 `{domain}-{dev-type}-{feature}` 规范，详见 `pmcoder2-requirement-impl-arch/references/capability-naming.md`

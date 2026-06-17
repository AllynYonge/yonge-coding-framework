---
name: openspec-sync-specs
description: Sync delta specs from a change to main specs. Use when the user wants to update, merge, or integrate changes into the main specs — including syncing architecture, creating/updating feature modules, and generating changelogs. Trigger on phrases like "同步变更", "合入 specs", "更新功能模块", "sync changes", or any request to propagate a change into the main specification files.
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: "2.1"
  generatedBy: "1.3.0"
---

将变更目录下的规划产物同步到主要 specs，包括：架构同步、功能模块目录创建/更新、变更日志生成。

这是一次**由 agent 驱动**的操作——您将读取变更目录下的所有文件，直接编辑架构文件和功能模块文件以应用这些更改。

**术语约定**：
- **功能实现单元（Feature-Impl-Unit）**：从业务能力映射而来的最小架构实现边界，ID 格式为 `{domain}-{dev-type}-{feature}`
- **功能模块（Feature Module）**：按 Domain 分组的目录，包含该域下所有功能实现单元的需求、架构、接口、数据模型文件
- **功能模块目录命名**：使用实现单元 ID 中的 Domain 部分，采用 kebab-case 多段命名，最多支持 4 段（如 `smart-monitor-strategy-config`、`smart-monitor-alert-rule`），以充分表达模块的业务层级和所属关系。避免过于笼统的单词命名（如 `monitor`、`config`），也避免超过 4 段导致路径过长

**输入**：在 `/opsx:sync` 之后可选指定更改名称（例如 `/opsx:sync add-auth`）。如果省略，则检查是否可以从对话上下文中推断。如果模糊或不明确，您必须提示可用的更改。

**核心原则**

- 操作幂等——运行两次产生相同结果
- 所有文件**必须**先 Read 对应 `references/` 模板再生成，禁止凭记忆编造结构
- `feature-arch.md`、`ipc.md`/`api.md`、`data-model.md` 是**模块级**完整描述，每次同步将变更内容整合进去，保证反映模块当前全貌
- 仅 `requirement.md` 采用「概要 + 引用」模式，其余文件保留详细信息
- 所有模块文件底部使用「变更历史」章节追踪多次变更来源
- 使用您的判断力明智地合并更改

**步骤**

1. **如果没有提供更改名称，提示进行选择**

   运行 `openspec list --json` 获取可用更改。使用 **AskUserQuestion 工具** 让用户选择。

   **重要提示**：请勿猜测或自动选择更改。始终让用户选择。

2. **扫描变更目录**

   扫描 `openspec/changes/<name>/` 下的所有文件（`proposal.md`、`arch.md`、`specs/*/spec.md`、`ipc.md`、`data-model.md` 等），确认可用的源文件。

   如果变更目录为空或不存在，通知用户并停止。

3. **架构同步**

   读取 `openspec/changes/<name>/arch.md`。如果文件不存在，跳过本步骤和步骤 4 中的 feature-arch.md 生成。

   **3a. 项目架构同步**
   - 解析 arch.md 中 "架构影响分析 → 项目架构影响" 表格
   - 读取 `openspec/specs/architecture/project/project-arch-spec.md`
   - 按表格中的 "操作" 列描述，智能更新对应章节（新增行、修改内容、补充说明等）
   - 如果表格为空或无项目架构影响，跳过

   **3b. 系统架构同步**
   - 解析 arch.md 中 "架构影响分析 → 系统架构影响" 表格
   - 读取 `openspec/specs/architecture/system/system-arch-spec.md`
   - 按表格中的 "操作" 列描述，智能更新对应章节
   - 如果表格为空或无系统架构影响，跳过

   **3c. 功能模块架构同步（延迟到步骤 4b 执行）**
   - 从 arch.md §2 "架构概要" 中提取与各功能模块相关的架构信息
   - 写入 `openspec/specs/features/{module}/feature-arch.md`
   - **执行时机**：此步骤依赖步骤 4a 确定模块目录，实际在步骤 4b 生成 feature-arch.md 时一并完成

4. **功能模块创建/更新**

   **4a. 识别功能模块（Domain 分组）**
   - 先扫描 `openspec/specs/features/` 下已有的功能模块目录
   - 解析 arch.md §1 "需求拆解" 表格，获取所有功能实现单元 ID 和类型
   - 按实现单元 ID 中的 Domain 部分分组（如 `mixer-view-project-list` + `mixer-service-project` → 模块 `project-management`）
   - **模块目录命名**：使用语义化的 kebab-case 多词命名，描述该模块的业务职责，如 `project-management`、`video-export`，不使用单个单词或机械拼接前缀
   - 优先匹配已有功能模块目录：若已存在语义匹配的目录，直接复用
   - 仅当无匹配时，才创建新目录
   - 若映射不明确，使用 **AskUserQuestion 工具** 询问用户

   **4b. 创建模块目录和文件**

   对每个功能模块，在 `openspec/specs/features/{module}/` 下创建：

   | 模块文件 | 来源 | 内容原则 |
   |----------|------|----------|
   | `requirement.md` | `proposal.md` + `specs/*/spec.md` | 需求概要 + 各功能实现单元精简规范（每个单元一个章节） |
   | `feature-arch.md` | `arch.md` §2 + 变更目录 | **详细**：完整提取该模块相关的架构信息，包括数据流、进程通信、状态管理等 |
   | `api.md` 或 `ipc.md` | 变更目录下的 `ipc.md` / `api.md` | **详细**：完整提取该模块对应的接口定义，包括 channel、请求/响应载荷、事件 |
   | `data-model.md` | 变更目录下的 `data-model.md` | **详细**：完整提取该模块使用的实体定义、关系、字段、枚举 |
   | `ui-wireframe.md` | 各 view 类型 `specs/*/spec.md` §6 | **汇总**：提取该模块下所有 view 类型实现单元的 ASCII 线框图，按页面/弹窗分组 |

   **requirement.md 生成规则**：
   - 使用 `references/requirement.md` 模板
   - 文件顶部写该模块的需求概要（从 `proposal.md` 提取，关键业务规则融入概要描述）
   - 然后为该模块下的每个功能实现单元创建一个 `## {unit-id}` 章节
   - 每个章节从对应的 `specs/{unit-id}/spec.md` 中精简提取：
     - 功能概述（1-2 句）
     - 核心功能清单（表格，含「关键业务规则」和「来源」列）
     - 「变更类型」列固定使用：`新增` / `增强` / `修改`
     - 「来源」列链接到对应的 spec.md，支持同一功能跨多次变更追踪
   - 章节 ID 使用功能实现单元 ID 作为锚点（如 `## mixer-view-project-list`），供 feature-index.md 链接

   **ui-wireframe.md 生成规则**：
   - 使用 `references/ui-wireframe.md` 模板
   - 扫描该模块下所有 **view 类型**功能实现单元对应的 `specs/{unit-id}/spec.md`
   - 从每个 spec.md 的 §6（页面原型线框稿）中提取所有 ASCII 线框图
   - 按页面/弹窗分组，每个页面一个 `##` 章节，同一页面的多种状态（常规、空状态、加载中等）作为 `###` 子章节
   - 保留原始的布局说明（尺寸、间距、响应式断点等）
   - 标注每个线框图的来源 spec 路径
   - service 类型的实现单元没有线框图，跳过
   - 如果该模块下没有任何 view 类型实现单元，跳过 `ui-wireframe.md` 生成

   **feature-arch.md / ipc.md / data-model.md 生成规则**：
   - 这三个文件是**模块级**的完整描述，不是某次变更的快照
   - 将变更目录下的源文件**整合**到模块文件中：补充缺失内容、更新变更部分、保留已有未变内容
   - 目标：每次同步后，模块文件始终反映该模块的**当前全貌**，而非某次变更的复制

   > 所有文件的模板映射和生成流程见下方「文件模板（强制）」章节。

   **合并规则**：
   - 文件已存在时，智能合并（保留已有内容，追加/更新变更部分）
   - 文件不存在时，创建并标注来源变更名称和日期

   **源文件缺失处理**：
   - `proposal.md` 和 `specs/*/spec.md` 均不存在 → 跳过 `requirement.md` 生成
   - `arch.md` 不存在 → 跳过 `feature-arch.md` 生成
   - `ipc.md` / `api.md` 不存在 → 跳过 `ipc.md` / `api.md` 生成
   - `data-model.md` 不存在 → 跳过 `data-model.md` 生成
   - 该模块下无 view 类型实现单元 → 跳过 `ui-wireframe.md` 生成

   **4c. 更新功能索引**
   - 创建或更新 `openspec/specs/features/feature-index.md`
   - 使用 `references/feature-index.md` 模板
   - 按功能模块分组，每个模块一个 `## {module}` 章节
   - 每个模块章节内包含：模块简介 + 功能实现单元索引表
   - 索引表每行记录：实现单元 ID、类型（view/service）、说明、来源变更、状态
   - 链接指向 `requirement.md` 中的对应章节锚点
   - 已存在的实现单元行：更新说明和链接，不重复追加
   - 新增的实现单元行：追加到对应模块的表格末尾
   - 此索引供后续新变更创建功能实现单元时查阅，用于判断是否需要新建或复用已有单元

5. **变更日志**

   **5a. 创建变更记录文件**
   - 路径：`openspec/specs/changelog/PR-change/yyyy-mm-dd-{change-name}.md`
   - 日期使用当天日期
   - **必须**读取 `references/changelog-entry.md` 模板，按模板结构生成
   - 变更记录不仅列出文件清单，还要说明每个文件的具体变动内容

   **5b. 更新变更索引**
   - 创建或更新 `openspec/specs/changelog/PR-change-index.md`
   - 使用 `references/changelog-index.md` 模板
   - 追加一条记录（如已存在相同变更名称的记录，更新而非重复追加）

6. **显示总结**

   输出架构文件更新清单、功能模块创建/更新清单、变更日志文件路径。

**文件模板（强制）**

步骤 4-5 中创建的每个文件，**必须**先用 Read 工具读取对应的 `references/` 模板文件，然后严格按照模板的章节结构、表格格式和占位符规范生成内容。**禁止**凭记忆或自行发挥文件结构。

| 目标文件 | 必须读取的模板 | 对应步骤 |
|----------|---------------|----------|
| `{module}/requirement.md` | `references/requirement.md` | 4b |
| `{module}/feature-arch.md` | `references/feature-arch.md` | 4b / 3c |
| `{module}/api.md` 或 `ipc.md` | `references/feature-ipc.md` | 4b |
| `{module}/data-model.md` | `references/feature-data-model.md` | 4b |
| `{module}/ui-wireframe.md` | `references/ui-wireframe.md` | 4b |
| `feature-index.md` | `references/feature-index.md` | 4c |
| `PR-change/yyyy-mm-dd-*.md` | `references/changelog-entry.md` | 5a |
| `PR-change-index.md` | `references/changelog-index.md` | 5b |

**执行流程**：对每个要创建的文件：
1. `Read` 对应的 `references/*.md` 模板
2. 将模板中的 `{{占位符}}` 替换为实际值
3. 按模板结构填入具体内容（保留所有章节标题，即使某章节内容为空也保留标题并标注"无"）
4. 用 `Write` 或 `Edit` 写入目标路径

**违反此规则的常见错误**：自行编造文件结构、遗漏模板中的章节、改变表格列定义。如果发现自己没有先读取模板就开始写文件，立即停下来先读取模板。

**成功时的输出**

```
## Specs 已同步：<change-name>

已更新架构文件：
  - `specs/architecture/project/project-arch-spec.md` — 更新了 §1 技术栈
  - `specs/architecture/system/system-arch-spec.md` — 更新了 §3 数据存储

已创建/更新功能模块：
  - `specs/features/project-management/` — requirement.md（含 2 个实现单元）、feature-arch.md、ipc.md、data-model.md、ui-wireframe.md（含 3 个页面线框图）
  - `specs/features/video-export/` — requirement.md（含 2 个实现单元）、feature-arch.md、ipc.md、data-model.md

变更日志：
  - `specs/changelog/PR-change/2026-04-17-local-video-mixer-mvp.md`

主要 specs 现在已更新。更改仍处于活动状态 - 实施完成后请进行归档。
```

**护栏**

- 如果有任何不清楚的地方，请请求澄清
- 边做边显示您正在更改的内容
- 操作应该是幂等的 - 运行两次应产生相同的结果
- 如果中途失败，已完成的步骤无需回滚，从失败步骤继续即可（幂等性保证重跑安全）
- arch.md 不存在时，跳过步骤 3 和步骤 4 中的 feature-arch.md 生成
- proposal.md / ipc.md / data-model.md 不存在时，跳过对应模块文件的生成
- 目录不存在时自动创建（`specs/features/`、`specs/changelog/PR-change/`）
- 功能模块分组不明确时，必须使用 AskUserQuestion 询问用户
- 变更日志中的源文件引用使用相对路径，指向 `openspec/changes/{change-name}/`（归档后由 archive 技能更新为 archive 路径）
- 功能实现单元命名遵循 `{domain}-{dev-type}-{feature}` 规范，详见 `pmcoder2-requirement-impl-arch/references/capability-naming.md`

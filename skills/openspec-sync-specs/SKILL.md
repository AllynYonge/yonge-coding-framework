---
name: openspec-sync-specs
description: 将变更目录下的规划产物同步到主要 specs，包括：项目与系统架构同步、功能模块目录创建/更新（需求、架构、接口、数据模型、交互原型）、功能索引维护及变更日志生成。当用户希望同步变更、合入 specs 或更新功能模块时使用。触发词包括："openspec sync"、"opsx sync"、"同步变更"、"合入 specs"、"更新功能模块"、"sync changes"。
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: 需要 openspec CLI。
metadata:
  author: openspec
  version: "2.3"
  generatedBy: "1.13.2"
---

将变更目录下的规划产物同步到主要 specs，包括：项目与系统架构同步、功能模块目录创建/更新、变更日志生成。

这是一次**由 Agent 驱动的操作**——你将读取变更目录下的所有文件，直接编辑架构文件和功能模块文件以应用这些更改，反映系统当前技术与功能全貌。

**Store 选择：** 如果用户指定了一个 store（store 是注册在本机上的独立 OpenSpec 仓库）或者工作内容位于某个 store 中，请运行 `openspec store list --json` 来发现已注册的 store id，然后在读取或写入规范（specs）和变更（changes）的命令（`new change`、`status`、`instructions`、`list`、`show`、`validate`、`archive`、`doctor`、`context`、`schemas`、`view`）后附加 `--store <id>`。一旦选定，在后续工作流程中应将 `--store <id>` 作为固定参数持续使用。下面列出的所有未指定范围的命令示例均为简写：在运行之前，请务必追加该选项。例如，应运行 `openspec status --change "<name>" --json --store "<id>"`，而不是下面展示的未指定范围的形式。其他命令不接受此选项。命令输出的提示信息中已包含该选项；在后续操作中请保持携带。如果未指定 store，命令将作用于最近的本地 `openspec/` 根目录。

**项目检查：** 这些步骤要求项目已经在使用 OpenSpec。在执行任何写入操作（`new change`、`archive`、`sync specs` 或编写工件文件）的第一步之前，请先确认项目是否具有根目录：运行 `openspec list --json`（在选择了 store 时附加 `--store <id>`，因为此时 store 即为根目录）并读取 `root` 字段。存在 root 对象表示项目已配置完毕。`"root": null` 表示未配置——当前不存在 `openspec/` 目录，执行写入操作（例如 `openspec new change`）会附带创建一个目录。该命令还会以非零状态码退出，这正是表示未初始化的结果，而非 CLI 故障，因此请直接解析 JSON，而不要重试或绕过处理。

有一种 `"root": null` 的情况与未初始化无关：当 `status` 错误信息以 `Declared in` 或 `Invalid store declaration in` 开头并指明了当前项目的 `openspec/config.yaml`（或 `config.yml`）时，说明项目通过其声明的 store 使用 OpenSpec，但本机无法解析该 store（store 未注册，或者 `store:` 行格式错误）。此时切勿将其视为未初始化并跳过以下分支：请在写入之前停止操作，并向用户展示该错误的 `message` 与 `fix`。

除此以外，若确实无 root，后续操作取决于进入本工作流的方式：

- **自动选择**：由你自行选择本工作流，用户并未提及 OpenSpec、未提及本技能名，也未运行对应的斜杠命令。此时应停止使用 OpenSpec，像未安装 OpenSpec 时一样正常回应用户需求。不要要求用户进行任何配置，也不要提及 OpenSpec 配置。
- **显式 OpenSpec 请求**：用户明确指明了 OpenSpec、提到了本技能名或运行了对应的斜杠命令。在写入前停止操作，并询问用户如何继续：配置当前项目（`openspec init`）、以已有 store 为目标（`--store <id>`），或者本次请求不使用 OpenSpec 继续进行。等待用户回应。

在这两种分支下，绝不要将创建根目录作为附带操作：除非用户明确要求，否则切勿运行 `openspec init`，切勿手动创建 `openspec/` 文件，也切勿让命令自动创建它。

**术语约定**：
- **`<planningHome.root>`**：由 `openspec status --change "<name>" --json` 解析出的规划体系根路径。所有主要规范均位于 `<planningHome.root>/openspec/specs/` 下，严禁使用硬编码的代码仓库相对路径。
- **功能实现单元（Feature-Impl-Unit）**：从业务能力映射而来的最小架构实现边界，ID 格式为 `{domain}-{dev-type}-{feature}`。
- **功能模块（Feature Module）**：按 Domain 分组的目录，位于 `<planningHome.root>/openspec/specs/features/{module}/`，包含该域下所有功能实现单元的需求、架构、接口、数据模型与交互原型文件。
- **功能模块目录命名**：使用实现单元 ID 中的 Domain 部分，采用 kebab-case 多段语义化命名（如 `project-management`、`video-export`、`smart-monitor`），避免使用过于笼统的单字命名，也不超过 4 段。

**输入**：在调用后可选择指定变更名称（例如 `/opsx:sync add-auth` 或 `$openspec-sync-specs add-auth`）。若省略，检查是否能从对话上下文中推断。若模糊或不明确，你必须提示用户选择可用的变更。

**核心原则**

- **操作幂等**：运行两次产生完全相同的结果。如果中途失败，已完成的步骤无需回滚，从失败步骤继续即可。
- **强模板驱动（强制）**：所有文件**必须**先用 `read` 工具读取本技能配套的 `references/` 对应模板再生成，严格按照模板的章节结构、表格格式和占位符规范生成内容，**严禁凭记忆或自行发挥编造结构**。
- **模块反映全貌**：`feature-arch.md`、`ipc.md`/`api.md`、`data-model.md` 是**模块级**完整描述，每次同步将变更内容整合进去，保证反映模块当前的最新全貌，而非单次变更的快照。
- **概要 + 引用**：仅 `requirement.md` 采用「概要 + 引用」模式，其余文件保留详细技术信息。
- **变更追溯**：所有模块文件底部使用「变更历史」章节追踪多次变更来源。

---

**步骤**

1. **选择变更**

   若提供了名称，直接使用。否则：
   - 从对话上下文中推断用户是否提及了某个变更
   - 若只有一个活跃变更，则自动选择
   - 若存在歧义，运行 `openspec list --json` 获取可用变更并让用户选择一个

   始终提示："Using change: <name>" 以及如何覆盖。

2. **扫描变更目录与上下文解析**

   运行：
   ```bash
   openspec status --change "<name>" --json
   ```

   提取 JSON 中的 `planningHome.root` 和 `changeRoot`。
   所有产物均指向 `<planningHome.root>/openspec/specs/` 目录。

   扫描 `<changeRoot>/` 下的所有文件（`proposal.md`、`specs/*/spec.md`、`specs/*/prototype.html`、`ipc.md`、`data-model.md` 等），确认可用的源文件。

   **架构信息来源**：由 `pmcoder-prd-design` 生成的 `proposal.md` 第五章「功能拆解与架构方案」即架构来源（5.1 实现单元拆解、5.2~5.5 架构方案、5.6 架构影响分析）。下文统称「架构来源」。

   若变更目录为空或不存在，通知用户并停止。

3. **架构同步（若存在架构来源）**

   读取架构来源。如果 `proposal.md` 无第五章，跳过本步骤和步骤 4 中的 `feature-arch.md` 生成。

   **3a. 项目架构同步**
   - 解析架构来源中 "架构影响分析 → 项目架构影响" 表格（proposal.md 5.6）；
   - 读取 `<planningHome.root>/openspec/specs/architecture/project/project-arch-spec.md`（目录不存在时自动创建）；
   - 按表格中的 "操作" 列描述，智能更新对应章节（新增行、修改内容、补充说明等）；
   - 如果表格为空或无项目架构影响，跳过。

   **3b. 系统架构同步**
   - 解析架构来源中 "架构影响分析 → 系统架构影响" 表格（proposal.md 5.6）；
   - 读取 `<planningHome.root>/openspec/specs/architecture/system/system-arch-spec.md`（目录不存在时自动创建）；
   - 按表格中的 "操作" 列描述，智能更新对应章节；
   - 如果表格为空或无系统架构影响，跳过。

   **3c. 功能模块架构同步（延迟到步骤 4b 执行）**
   - 从架构来源（proposal.md 5.2~5.5）中提取与各功能模块相关的架构信息；
   - 写入对应模块的 `feature-arch.md`。

4. **功能模块创建/更新**

   **4a. 识别功能模块（Domain 分组）**
   - 先扫描 `<planningHome.root>/openspec/specs/features/` 下已有的功能模块目录；
   - 解析架构来源中的实现单元拆解表格（proposal.md 5.1），获取所有功能实现单元 ID 和类型；
   - 按实现单元 ID 中的 Domain 部分分组（例如 `mixer-view-project-list` + `mixer-service-project` → 模块 `project-management`）；
   - **模块目录命名**：使用语义化的 kebab-case 多词命名，描述该模块的业务职责（如 `project-management`、`video-export`）；
   - 优先匹配已有功能模块目录：若已存在语义匹配的目录，直接复用；
   - 仅当无匹配时，才创建新目录；
   - 若映射不明确，向用户提问确认。

   **4b. 创建模块目录和文件（强制读取模板）**

   对每个功能模块，在 `<planningHome.root>/openspec/specs/features/{module}/` 下创建或更新：

   | 模块文件 | 来源工件 | 必须读取的模板 | 内容与生成原则 |
   |---|---|---|---|
   | `requirement.md` | `proposal.md`（能力清单、各能力详述、第五章 5.1 实现单元拆解）+ 各单元 `spec.md` | `references/requirement.md` | **需求概要 + 功能清单**：顶部为模块需求概要；其下每个单元一个 `## {unit-id}` 章节，功能清单从 proposal 中映射到该单元的能力提取，关键业务规则取自 view 规范 §4 或 service 规范的业务规则，变更类型固定使用「新增/增强/修改」 |
   | `feature-arch.md` | 架构来源（proposal.md 5.2~5.5）+ 变更工件 | `references/feature-arch.md` | **模块级架构全貌**：完整提取该模块的架构信息，包括数据流、进程通信、状态管理等 |
   | `api.md` 或 `ipc.md` | `<changeRoot>/` 下的 `ipc.md` / `api.md` | `references/feature-ipc.md` | **模块级接口全貌**：完整提取接口定义，包括 channel、请求/响应载荷、事件定义 |
   | `data-model.md` | `<changeRoot>/data-model.md` | `references/feature-data-model.md` | **模块级数据全貌**：完整提取该模块使用的实体定义、关系、字段、枚举 |
   | `ui-wireframe.md` | 各 view 类型单元的 `prototype.html` 与 `spec.md` §1、§3.3 | `references/ui-wireframe.md` | **原型索引**：把每个 view 单元的 `prototype.html` 原样复制到 `{module}/prototypes/{unit-id}.html`（已存在则覆盖），再按模板列出页面和状态画面，链接到副本；若无 view 单元则跳过 |

   **源文件缺失降级处理**：
   - `proposal.md` 和 `specs/*/spec.md` 均不存在 → 跳过 `requirement.md` 生成
   - 架构来源不存在（proposal.md 无第五章）→ 跳过 `feature-arch.md` 生成
   - `ipc.md` / `api.md` 不存在 → 跳过 `ipc.md` / `api.md` 生成
   - `data-model.md` 不存在 → 跳过 `data-model.md` 生成
   - 该模块下无 view 类型实现单元 → 跳过 `ui-wireframe.md` 生成
   - view 单元缺少 `prototype.html` → `ui-wireframe.md` 中该单元按模板「原型缺失」写法生成，并在总结中提示用 `pmcoder-tech-spec` 补齐；已有的「原型缺失」章节在本次同步带来原型时替换为原型表格

   **合并规则**：
   - 文件已存在时，智能整合（保留已有内容，追加/更新本次变更涉及的部分，更新文件末尾的「变更历史」表格）；
   - 文件不存在时，根据模板创建，并填充变更历史记录。

   **4c. 更新全局功能索引**
   - 读取 `references/feature-index.md` 模板；
   - 创建或更新 `<planningHome.root>/openspec/specs/features/feature-index.md`；
   - 按功能模块分组，每个模块一个 `## {module}` 章节；
   - 每个模块章节内包含：模块简介 + 功能实现单元索引表；
   - 索引表每行记录：实现单元 ID、类型（view/service）、说明、来源变更、状态；
   - 链接直接指向对应 `requirement.md` 中的章节锚点（例如 `[mixer-view-project-list](features/project-management/requirement.md#mixer-view-project-list)`）；
   - 已存在的实现单元行：更新说明和链接，不重复追加；
   - 新增的实现单元行：追加到对应模块的表格末尾。

5. **生成变更日志**

   **5a. 创建变更记录文件**
   - 路径：`<planningHome.root>/openspec/specs/changelog/PR-change/yyyy-mm-dd-{change-name}.md`；
   - 日期使用当天日期；
   - **必须**读取 `references/changelog-entry.md` 模板，按模板结构生成具体变动内容，引用源文件时注明相对路径。

   **5b. 更新变更总索引**
   - 读取 `references/changelog-index.md` 模板；
   - 创建或更新 `<planningHome.root>/openspec/specs/changelog/PR-change-index.md`；
   - 追加一条记录（如已存在相同变更名称的记录，更新而非重复追加）。

6. **展示总结**

   输出架构文件更新清单、功能模块创建/更新清单、变更日志文件路径。

---

### 文件模板映射（强制）

步骤 3、4、5 中创建或更新的文件，**必须**先用 `read` 工具读取本技能配套的 `references/` 模板文件，然后严格按照模板的章节结构、表格格式和占位符规范生成内容。**禁止凭记忆或自行发挥文件结构**。

| 目标文件 | 必须读取的模板文件 | 对应步骤 |
|---|---|---|
| `{module}/requirement.md` | `.agents/skills/openspec-sync-specs/references/requirement.md` | 4b |
| `{module}/feature-arch.md` | `.agents/skills/openspec-sync-specs/references/feature-arch.md` | 4b / 3c |
| `{module}/api.md` 或 `ipc.md` | `.agents/skills/openspec-sync-specs/references/feature-ipc.md` | 4b |
| `{module}/data-model.md` | `.agents/skills/openspec-sync-specs/references/feature-data-model.md` | 4b |
| `{module}/ui-wireframe.md` | `.agents/skills/openspec-sync-specs/references/ui-wireframe.md` | 4b |
| `features/feature-index.md` | `.agents/skills/openspec-sync-specs/references/feature-index.md` | 4c |
| `changelog/PR-change/yyyy-mm-dd-*.md` | `.agents/skills/openspec-sync-specs/references/changelog-entry.md` | 5a |
| `changelog/PR-change-index.md` | `.agents/skills/openspec-sync-specs/references/changelog-index.md` | 5b |

**执行流程**：对每个要创建的文件：
1. `read` 对应的 `references/*.md` 模板
2. 将模板中的 `{{占位符}}` 替换为实际值
3. 按模板结构填入具体内容（保留所有章节标题，即使某章节内容为空也保留标题并标注"无"）
4. 用 `write` 或 `edit` 写入目标路径

---

### 成功时的输出示例

```markdown
## Specs 已同步：<change-name>

已更新架构文件：
  - `specs/architecture/project/project-arch-spec.md` — 更新了 §1 技术栈
  - `specs/architecture/system/system-arch-spec.md` — 更新了 §3 数据存储

已创建/更新功能模块：
  - `specs/features/project-management/` — requirement.md（含 2 个实现单元）、feature-arch.md、ipc.md、data-model.md、ui-wireframe.md（索引 2 份原型、15 个状态画面）、prototypes/（2 份）
  - `specs/features/video-export/` — requirement.md（含 2 个实现单元）、feature-arch.md、ipc.md、data-model.md

全局功能索引：
  - `specs/features/feature-index.md` — 更新了 4 个实现单元链接

变更日志：
  - `specs/changelog/PR-change/2026-04-17-local-video-mixer-mvp.md`
  - `specs/changelog/PR-change-index.md`

主要 specs 现在已更新。变更仍处于活跃状态，实施完成后请进行归档。
```

---

### 护栏（Guardrails）

- 如果有任何不清楚的地方，请请求澄清
- 边做边显示你正在更改的内容
- 操作具备幂等性——运行两次应产生相同的结果
- 如果中途失败，已完成的步骤无需回滚，从失败步骤继续即可
- 架构来源不存在（proposal.md 无第五章）时，跳过步骤 3 和步骤 4 中的 feature-arch.md 生成
- proposal.md / ipc.md / data-model.md 不存在时，跳过对应模块文件的生成
- 目录不存在时自动创建（`specs/features/`、`specs/changelog/PR-change/`、`specs/architecture/`）
- 功能模块分组不明确时，向用户提问确认
- 变更日志中的源文件引用使用相对路径，指向 `openspec/changes/{change-name}/`
- 功能实现单元命名严格遵循 `{domain}-{dev-type}-{feature}` 规范
- 必须基于 `<planningHome.root>` 构建完整目标路径，彻底杜绝相对路径漂移

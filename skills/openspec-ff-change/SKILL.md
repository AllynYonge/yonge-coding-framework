---
name: openspec-ff-change
description: 快速创建 OpenSpec 工件。当用户希望快速创建实现所需的所有工件而无需逐步创建每个工件时使用。当用户输入 "openspec ff" 或 "opsx ff" 时也可使用。
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: 需要 openspec CLI。
metadata:
  author: openspec
  version: "1.0"
---

快速推进工件创建——一次性生成开始实现所需的一切工件。

**Store 选择：** 如果用户指定了一个 store（store 是注册在本机上的独立 OpenSpec 仓库）或者工作内容位于某个 store 中，请运行 `openspec store list --json` 来发现已注册的 store id，然后在读取或写入规范（specs）和变更（changes）的命令（`new change`、`status`、`instructions`、`list`、`show`、`validate`、`archive`、`doctor`、`context`、`schemas`、`view`）后附加 `--store <id>`。一旦选定，在后续工作流程中应将 `--store <id>` 作为固定参数持续使用。下面列出的所有未指定范围的命令示例均为简写：在运行之前，请务必追加该选项。例如，应运行 `openspec status --change "<name>" --json --store "<id>"`，而不是下面展示的未指定范围的形式。其他命令不接受此选项。命令输出的提示信息中已包含该选项；在后续操作中请保持携带。如果未指定 store，命令将作用于最近的本地 `openspec/` 根目录。

**项目检查：** 写入前运行 `openspec list --json`，保留已选 `--store <id>`。即使退出码非零也要读 JSON。先处理错误，再判断 `root`。仅当 `root` 为对象时继续。

**错误恢复：** 对任一 OpenSpec 命令，`recovery: agent` 时按 `fix` 在授权范围内修复，说明操作并重试原命令。修复失败、权限不足或 `recovery: user` 时停止，展示 `message` 与 `fix`。

有一种 `"root": null` 的情况与未初始化无关：当 `status` 错误信息以 `Declared in` 或 `Invalid store declaration in` 开头并指明了当前项目的 `openspec/config.yaml`（或 `config.yml`）时，说明项目通过其声明的 store 使用 OpenSpec，但本机无法解析该 store（store 未注册，或者 `store:` 行格式错误）。此时切勿将其视为未初始化并跳过以下分支：请在写入之前停止操作，并向用户展示该错误的 `message` 与 `fix`。

除此以外，若确实无 root，后续操作取决于进入本工作流的方式：

- **自动选择**：由你自行选择本工作流，用户并未提及 OpenSpec、未提及本技能名，也未运行对应的斜杠命令。此时应停止使用 OpenSpec，像未安装 OpenSpec 时一样正常回应用户需求。不要要求用户进行任何配置，也不要提及 OpenSpec 配置。
- **显式 OpenSpec 请求**：用户明确指明了 OpenSpec、提到了本技能名或运行了对应的斜杠命令。在写入前停止操作，并询问用户如何继续：配置当前项目（`openspec init`）、以已有 store 为目标（`--store <id>`），或者本次请求不使用 OpenSpec 继续进行。等待用户回应。

在这两种分支下，绝不要将创建根目录作为附带操作：除非用户明确要求，否则切勿运行 `openspec init`，切勿手动创建 `openspec/` 文件，也切勿让命令自动创建它。

**输入**：用户的请求应包含一个变更名称（kebab-case 命名规范）或关于他们想要构建的内容的描述。

**步骤**

1. **若未提供明确输入，询问想要构建什么**

   向用户提问（开放式，无预设选项）：
   > "What change do you want to work on? Describe what you want to build or fix."（你想处理哪个变更？请描述你想要构建或修复的内容。）

   根据其描述，推导出 kebab-case 名称（例如 "add user authentication" → `add-user-auth`）。

   **重要提示**：在明确理解用户想要构建什么之前，切勿继续。

2. **创建变更目录**

   新建前运行 `openspec instructions create --json`，保留已选 store，按项目检查处理错误和 `root`。先应用 `context`。若有 `lifecycleError`，展示 `issues` 与 `fix` 并停止。按本次返回的 `lifecycle.handling` 执行一次 `before`；创建成功后执行一次 `completed`。动作按各自 `instructions` 处理，缺省则跳过。创建失败立即停止。继续已有变更时直接查状态，跳过创建及其动作。

   ```bash
   openspec new change "<name>"
   ```
   这将在 CLI 解析的规划主目录中创建一个带脚手架的变更。

3. **获取工件构建顺序**
   ```bash
   openspec status --change "<name>" --json
   ```
   解析 JSON 以获取：
   - `applyRequires`：实现之前所需的工件 ID 数组（例如 `["tasks"]`）
   - `artifacts`：所有工件的列表，每个工件带有其 `status` 以及其 `requires` 边（它直接依赖的工件 ID）
   - `planningHome`、`changeRoot`、`artifactPaths` 和 `actionContext`：路径和范围上下文。使用这些信息，而不要假定本地仓库路径。

4. **创建所需集合中的每个工件**

   使用任务列表（todo list）来跟踪工件的推进进度。

   按依赖顺序循环遍历工件（优先处理没有待决依赖项的工件）：

   a. **针对处于 `ready` 状态（依赖项已满足）的每个工件**：
      - 获取说明：
        ```bash
        openspec instructions <artifact-id> --change "<name>" --json
        ```
      - 说明 JSON 包含：
        - `context`：项目背景（针对你的约束——切勿包含在输出中）
        - `rules`：特定于工件的规则（针对你的约束——切勿包含在输出中）
        - `template`：用于输出文件的结构模板
        - `instruction`：针对该工件类型的 Schema 特定指导
        - `skipped`/`warning`：当变更声明了 skip_specs 且不得创建此工件时出现——停止并选取另一个工件
        - `resolvedOutputPath`：写入工件的解析路径或模式
        - `dependencies`：需读取以获取上下文的已完成工件
      - 读取任何已完成的依赖文件以获取上下文——始终从磁盘重新读取，即使你在前面的对话中见过它们（用户可能编辑过它们）
      - **在起草之前先检查相关项目**：先阅读 `context` 和 `rules`，然后检查 `openspec/` 之外的相关实现、临近的测试、配置和文档。保持检查为只读，且检查范围与变更相称；将发现的成果复用于后续工件，仅在需要时进一步检查更多内容。
        - 根据请求和项目上下文识别目标项目；规划主目录可能与代码分离。若目标不明确，请提问。对于全新项目或非代码变更，检查可用的结构和相关文档。若源码不可用，说明该局限，并在其对方案有实质性影响时提问。
        - 将范围、方案和任务立足于你发现的内容。将观察到的行为与假设及拟议的新增内容明确区分开来；指出与现有规范的冲突，而不是私自决定哪个正确。
        - 现在就进行这些探索发现，而不是将宽泛的"探索代码库"或"制定方案"留到实现任务中。将任何必要的后续排查限定在未决的具体问题上。
      - 若 `instruction` 字段将创建委托给特定技能或命令，请调用它来生成工件，而不是自己编写文件，然后验证工件文件是否存在于 `resolvedOutputPath`
      - 否则使用 `template` 作为结构创建工件文件，并将其写入 `resolvedOutputPath`。若 `resolvedOutputPath` 为 glob，按照 `instruction` 选择具体文件路径
      - 将 `context` 和 `rules` 作为约束应用——但切勿将其复制到文件中
      - 展示简短进度："✓ Created <artifact-id>"

   b. **持续进行，直到所需集合中的每个工件都存在（不仅仅是 `apply.requires`）**
      - 每创建一个工件后，重新运行 `openspec status --change "<name>" --json`
      - 所需集合为 `applyRequires` 加上从这些工件出发、沿着 `status --json` 中的 `requires` 边可达的每个工件——传递闭包遍历它们（spec-driven 闭包包含 proposal、specs、design、tasks）。不要触碰该集合之外的工件
      - `status` 仅表示文件是否存在，因此 `applyRequires` 工件显示为 `done` 并不意味着其依赖项已存在——提前编写 `tasks.md` 会将 `tasks` 标记为已完成，而 `specs` 可能从未编写。使用每个工件的 `requires` 边而不是其 `status` 来构建所需集合：显示为 `done` 的工件仍会列出它所依赖的内容
      - 已经显示为 `status: "skipped"` 的工件视为已满足：变更在 `.openspec.yaml` 中声明了 `skip_specs`，因此其文件不得存在。绝不要尝试创建此类工件
      - 创建所需集合中缺失的每个工件，然后重新检查——创建一个工件可能会解锁其他工件
      - 仅当 `status` 已将其报告为 `skipped`，或其自身的 `instruction` 指明其为条件性时，才跳过该工件：运行 `openspec instructions <artifact-id> --change "<name>" --json`，且仅在其 `instruction` 字段将其标记为可选（例如 "create only if..."）时才跳过。spec-driven 的 `design.md` 符合条件；`specs` 仅能通过上述的 `skipped` 状态跳过，绝不能凭你自己的判断跳过。将此情况告知用户，且不再重新考量
      - 依赖项是促成要素，而非关卡屏障：如果一个必需的工件仍然处于 `blocked` 状态仅因为你跳过了一个条件性依赖项，依然编写该工件
      - 当所需集合中的每个工件均处于 `done`、`skipped` 状态，或被有意跳过时，停止

   c. **若某个工件需要用户输入**（上下文严重不明）：
      - 询问用户以澄清
      - 然后继续创建

5. **展示最终状态**
   ```bash
   openspec status --change "<name>"
   ```

**输出**

完成所有工件后，进行总结：
- 变更名称与位置
- 所创建工件的列表及简要描述，加上你跳过的任何条件性工件及其原因
- 就绪情况说明："All artifacts needed for implementation are ready."（实现所需的所有工件已就绪。）
- 提示词："Run `$openspec-apply-change (Codex) or /openspec-apply-change (other agents)` or ask me to implement to start working on the tasks."（运行 `$openspec-apply-change (Codex) or /openspec-apply-change (other agents)` 或要求我开始实现，以着手推进各项任务。）

**工件创建指南**

- 遵循针对每种工件类型的来自 `openspec instructions` 的 `instruction` 字段——它是权威指南，即使是熟悉的工件名称也是如此
- 若 `instruction` 字段指示你使用特定技能或命令来创建工件，请调用它，而不是直接编写工件
- Schema 定义了每个工件应包含的内容——请严格遵循
- 在创建新工件之前，先阅读依赖工件以获取上下文
- 使用 `template` 作为输出文件的结构——填入各个章节
- **重要提示**：`context` 和 `rules` 是对你的约束，而不是文件内容
  - 切勿将 `<context>`、`<rules>`、`<project_context>` 块复制到工件中
  - 这些内容指导你编写什么，但绝不应出现在输出中

**安全边界（Guardrails）**
- 创建实现阶段传递依赖的每个工件，而不仅仅是 `apply.requires` 中列出的 ID
- 在创建新工件之前始终读取依赖工件——从磁盘重新读取，不要从对话记忆中读取（自上次查看后文件可能已发生变更）
- 若上下文严重不明确，询问用户——但优先做出合理决策以保持推进节奏
- 若已存在同名变更，建议继续推进该变更
- 写入后在继续下一个工件之前验证每个工件文件确实存在

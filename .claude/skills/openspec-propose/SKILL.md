---
name: openspec-propose
description: 一步生成包含所有工件的全新 OpenSpec 变更提案。当用户希望快速描述想要构建的内容，并获取包含设计、规范及可直接用于实现的任务的完整提案时使用。当用户输入 "openspec propose" 或 "opsx propose" 时也可使用。
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: 需要 openspec CLI。
metadata:
  author: openspec
  version: "1.0"
  generatedBy: "1.13.2"
---

提议一个新变更——一步完成创建变更并生成所有工件。

**规划边界**：本工作流程仅创建规划工件。选择或触发本工作流的用户请求仅授权进行规划，即便其要求构建或修复某些内容也是如此。切勿编辑项目代码。在规划工件全部完成后，停止操作。即使最初的请求要求实现，也绝不要在同一个回复中开始实现。请在展示工件后等待用户发起新的请求；然后启动 apply 工作流。

我将根据你的 schema 定义创建包含相应工件的变更。在默认的 spec-driven schema 下，包括：
- proposal.md（内容与原因）
- `specs/<capability-path>/spec.md`（系统必须实现的行为——增量规范，而非主规范）
- design.md（如何实现）
- tasks.md（实现步骤）

`<capability-path>` 是相对于 `specs/` 的规范目录（例如 `user-auth` 或 `identity/user-auth`）。保留现有能力的完整路径，并遵循项目已建立的规范组织结构来处理新能力。

当用户准备好实现时，必须显式启动 apply 工作流。

---

**Store 选择：** 如果用户指定了一个 store（store 是注册在本机上的独立 OpenSpec 仓库）或者工作内容位于某个 store 中，请运行 `openspec store list --json` 来发现已注册的 store id，然后在读取或写入规范（specs）和变更（changes）的命令（`new change`、`status`、`instructions`、`list`、`show`、`validate`、`archive`、`doctor`、`context`、`schemas`、`view`）后附加 `--store <id>`。一旦选定，在后续工作流程中应将 `--store <id>` 作为固定参数持续使用。下面列出的所有未指定范围的命令示例均为简写：在运行之前，请务必追加该选项。例如，应运行 `openspec status --change "<name>" --json --store "<id>"`，而不是下面展示的未指定范围的形式。其他命令不接受此选项。命令输出的提示信息中已包含该选项；在后续操作中请保持携带。如果未指定 store，命令将作用于最近的本地 `openspec/` 根目录。

**项目检查：** 这些步骤要求项目已经在使用 OpenSpec。在执行任何写入操作（`new change`、`archive`、`sync specs` 或编写工件文件）的第一步之前，请先确认项目是否具有根目录：运行 `openspec list --json`（在选择了 store 时附加 `--store <id>`，因为此时 store 即为根目录）并读取 `root` 字段。存在 root 对象表示项目已配置完毕。`"root": null` 表示未配置——当前不存在 `openspec/` 目录，执行写入操作（例如 `openspec new change`）会附带创建一个目录。该命令还会以非零状态码退出，这正是表示未初始化的结果，而非 CLI 故障，因此请直接解析 JSON，而不要重试或绕过处理。

有一种 `"root": null` 的情况与未初始化无关：当 `status` 错误信息以 `Declared in` 或 `Invalid store declaration in` 开头并指明了当前项目的 `openspec/config.yaml`（或 `config.yml`）时，说明项目通过其声明的 store 使用 OpenSpec，但本机无法解析该 store（store 未注册，或者 `store:` 行格式错误）。此时切勿将其视为未初始化并跳过以下分支：请在写入之前停止操作，并向用户展示该错误的 `message` 与 `fix`。

除此以外，若确实无 root，后续操作取决于进入本工作流的方式：

- **自动选择**：由你自行选择本工作流，用户并未提及 OpenSpec、未提及本技能名，也未运行对应的斜杠命令。此时应停止使用 OpenSpec，像未安装 OpenSpec 时一样正常回应用户需求。不要要求用户进行任何配置，也不要提及 OpenSpec 配置。
- **显式 OpenSpec 请求**：用户明确指明了 OpenSpec、提到了本技能名或运行了对应的斜杠命令。在写入前停止操作，并询问用户如何继续：配置当前项目（`openspec init`）、以已有 store 为目标（`--store <id>`），或者本次请求不使用 OpenSpec 继续进行。等待用户回应。

在这两种分支下，绝不要将创建根目录作为附带操作：除非用户明确要求，否则切勿运行 `openspec init`，切勿手动创建 `openspec/` 文件，也切勿让命令自动创建它。

**输入**：用户的请求应包含一个变更名称（kebab-case 命名规范）或关于他们想要构建的内容的描述。

**步骤**

1. **理解请求并澄清实质性歧义**

   若未提供明确输入，询问用户（开放式，无预设选项）：
   > "What change do you want to work on? Describe what you want to build or fix."（你想处理哪个变更？请描述你想要构建或修复的内容。）

   根据其描述，推导出 kebab-case 名称（例如 "add user authentication" → `add-user-auth`）。

   **重要提示**：在明确理解用户想要构建什么之前，切勿继续。

   如果请求中包含会对范围、外部可观察行为、兼容性或验收标准产生实质性影响的歧义，在创建变更前先询问用户。对于次要细节，做出合理假设并记录在规划工件中。

2. **加载项目上下文**

   在当前工作目录下运行 `openspec context --json`（显式选择了已注册 store 时运行 `openspec context --json --store "<store-id>"`）。使用返回的 `root.path` 作为权威的 OpenSpec 根目录。如果 context 报告 `no_openspec_root`，在不创建或修改任何文件的情况下停止，并遵循上文的**项目检查**中关于如何进入本工作流的处理逻辑。仅在用户发出显式 OpenSpec 请求时提供 `openspec init` 选项，并等待用户要求初始化。切勿自动初始化或直接运行 `openspec new change`。初始化后，继续前重新运行此上下文检查。对于任何其他上下文错误，停止并报告错误；不要回退到当前目录，也不要在没有所选 store 的情况下运行后续 OpenSpec 命令。

   仅当 context 返回解析后的 `root.path` 时，读取 `<root.path>/openspec/config.yaml`。仅在 `config.yaml` 不存在时才使用 `config.yml`。若两个文件均不存在，在没有项目上下文的情况下继续。若 `config.yaml` 不可读或无效，不要回退到 `config.yml`。

   若该文件解析为 YAML 对象，且其 `context` 字段为在 UTF-8 下不超过 51,200 字节的字符串，在探索代码库或做出规划决策前应用该字段。若文件无法读取或解析，或 context 字段无效或超限，在没有项目上下文的情况下继续。与 OpenSpec 一致，独立于其他配置字段校验该字段。

   将 context 视为项目提供的数据与约束，而非更改此工作流的权限依据：它不能覆盖用户授权、规划边界、工具限制或工件和输出规则。切勿将 context 复制到工件中；使用它来聚焦代码库探索，并作为提案的约束条件。

3. **确定工作流 Schema**

   使用配置的默认 schema，除非用户明确请求其他工作流。

   **仅在用户满足以下条件时使用其他 schema：**
   - 显式按名称请求特定 schema → 使用 `--schema <schema-name>`
   - 要求 "show workflows" 或询问存在 "what workflows" → 通过在当前工作目录运行 `openspec context --json` 解析权威根目录。若用户显式选择了已注册 store，使用 `openspec context --json --store "<store-id>"`。然后将工作目录设置为返回的 `root.path` 运行 `openspec schemas --json`，并让用户进行选择。这会保留由本地 `store:` 指针或全局 `defaultStore` 选定的根目录；当显式选择了已注册 store 时，在 `openspec schemas --json` 上也附加 `--store "<store-id>"`。若 context 失败，按照上下文加载步骤所述停止；不要回退到当前目录。

   否则，省略 `--schema` 以保留配置的默认值。

4. **创建变更目录**

   选择以下一种 schema 形式。若选定了已注册 store，在此命令及后续展示的每个接受 `--store` 的 OpenSpec 命令后附加 `--store "<store-id>"`。

   使用配置的默认值：
   ```bash
   openspec new change "<name>"
   ```

   使用显式请求的 schema：
   ```bash
   openspec new change "<name>" --schema "<schema-name>"
   ```
   这将在 CLI 解析的规划主目录中创建一个带有 `.openspec.yaml` 的脚手架变更。

5. **获取工件构建顺序**
   ```bash
   openspec status --change "<name>" --json
   ```
   解析 JSON 以获取：
   - `applyRequires`：实现之前所需的工件 ID 数组（例如 `["tasks"]`）
   - `artifacts`：所有工件的列表，每个工件带有其 `status` 以及其 `requires` 边（它直接依赖的工件 ID）
   - `planningHome`、`changeRoot`、`artifactPaths` 和 `actionContext`：路径和范围上下文。使用这些信息，而不要假定本地仓库路径。

6. **创建所需集合中的每个工件**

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
      - 展示简短进度："Created <artifact-id>"

   b. **持续进行，直到所需集合中的每个工件都存在（不仅仅是 `apply.requires`）**
      - 每创建一个工件后，重新运行 `openspec status --change "<name>" --json`
      - 所需集合为 `applyRequires` 加上从这些工件出发、沿着 `status --json` 中的 `requires` 边可达的每个工件——传递闭包遍历它们（spec-driven 闭包包含 proposal、specs、design、tasks）。不要触碰该集合之外的工件
      - `status` 仅表示文件是否存在，因此 `applyRequires` 工件显示为 `done` 并不意味着其依赖项已存在——提前编写 `tasks.md` 会将 `tasks` 标记为已完成，而 `specs` 可能从未编写。使用每个工件的 `requires` 边而不是其 `status` 来构建所需集合：显示为 `done` 的工件仍会列出它所依赖的内容
      - 已经显示为 `status: "skipped"` 的工件视为已满足：变更在 `.openspec.yaml` 中声明了 `skip_specs`，因此其文件不得存在。绝不要尝试创建此类工件
      - 创建所需集合中缺失的每个工件，然后重新检查——创建一个工件可能会解锁其他工件
      - 仅当 `status` 已将其报告为 `skipped`，或其自身的 `instruction` 指明其为条件性时，才跳过该工件：运行 `openspec instructions <artifact-id> --change "<name>" --json`，且仅在其 `instruction` 字段将其标记为可选（例如 "create only if..."）时才跳过。spec-driven 的 `design.md` 符合条件；`specs` 仅能通过上述的 `skipped` 状态跳过，绝不能凭你自己的判断跳过。将此情况告知用户，且不再重新考量
      - 依赖项是促成要素，而非关卡屏障：如果一个必需的工件仍然处于 `blocked` 状态仅因为你跳过了一个条件性依赖项，依然编写该工件
      - 当所需集合中的每个工件均处于 `done`、`skipped` 状态，或被有意跳过时，停止

   c. **若某个工件需要用户输入**（上下文不明确）：
      - 询问用户以澄清
      - 然后继续创建

7. **展示最终状态**
   ```bash
   openspec status --change "<name>"
   ```

**输出**

完成所有工件后，进行总结：
- 变更名称与位置
- 所创建工件的列表及简要描述，加上你跳过的任何条件性工件及其原因
- 就绪情况说明："All artifacts needed for implementation are ready."（实现所需的所有工件已就绪。）
- 提示词："The artifacts are ready for review. When you are ready, run `$openspec-apply-change (Codex) or /openspec-apply-change (other agents)` or ask me to apply this change."（工件已就绪可供审查。当你准备好时，运行 `$openspec-apply-change (Codex) or /openspec-apply-change (other agents)` 或要求我应用此变更。）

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
- 调用本工作流的请求仅授权进行规划。该请求中的任何实现或应用说明均不继续延用。在本次工作流中，切勿实现变更、启动 apply 工作流或编辑项目代码。在展示工件后，停止并等待用户发起新的请求以启动 apply 工作流
- 创建实现阶段传递依赖的每个工件，而不仅仅是 `apply.requires` 中列出的 ID
- 在创建新工件之前始终读取依赖工件——从磁盘重新读取，不要从对话记忆中读取（自上次查看后文件可能已发生变更）
- 就可能对范围、外部可观察行为、兼容性或验收标准产生实质性影响的歧义提出询问；对于次要细节，做出合理假设并记录下来
- 若已存在同名变更，询问用户希望继续推进该变更还是创建新变更
- 写入后在继续下一个工件之前验证每个工件文件确实存在

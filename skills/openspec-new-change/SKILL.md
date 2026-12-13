---
name: openspec-new-change
description: 使用实验性工件工作流启动一个新的 OpenSpec 变更。当用户希望采用结构化、循序渐进的方式创建新功能、修复或修改时使用。当用户输入 "openspec new change" 或 "opsx new" 时也可使用。
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: 需要 openspec CLI。
metadata:
  author: openspec
  version: "1.0"
---

使用实验性的工件驱动方法启动一个新变更。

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

2. **确定工作流 Schema**

   使用默认 schema（省略 `--schema`），除非用户明确请求其他工作流。

   **仅在用户提及以下情况时使用其他 schema：**
   - 特定的 schema 名称 → 使用 `--schema <name>`
   - "show workflows" 或 "what workflows" → 运行 `openspec schemas --json` 并让用户选择

   **其他情况**：省略 `--schema` 以使用默认工作流。

3. **创建变更目录**

   新建前运行 `openspec instructions create --json`，保留已选 store，按项目检查处理错误和 `root`。先应用 `context`。若有 `lifecycleError`，展示 `issues` 与 `fix` 并停止。按本次返回的 `lifecycle.handling` 执行一次 `before`；创建成功后执行一次 `completed`。动作按各自 `instructions` 处理，缺省则跳过。创建失败立即停止。继续已有变更时直接查状态，跳过创建及其动作。

   ```bash
   openspec new change "<name>"
   ```
   仅在用户请求了特定工作流时才添加 `--schema <name>`。
   这将在 CLI 解析的规划主目录中创建一个带脚手架的变更。

4. **展示工件状态**
   ```bash
   openspec status --change "<name>" --json
   ```
   使用返回的 `planningHome`、`changeRoot`、`artifactPaths` 和 `nextSteps`，而不要假定本地仓库路径。

5. **获取第一个工件的说明**
   第一个工件取决于 schema（例如 spec-driven 对应 `proposal`）。
   检查 status 输出以找到第一个状态为 "ready" 的工件。
   ```bash
   openspec instructions <first-artifact-id> --change "<name>"
   ```
   此命令将输出创建第一个工件的模板与上下文。

6. **停止并等待用户指示**

**输出**

完成上述步骤后，进行总结：
- 变更名称与位置
- 正在使用的 Schema/工作流及其工件顺序
- 当前状态（已完成 0/N 个工件）
- 第一个工件的模板
- 提示词："Ready to create the first artifact? Just describe what this change is about and I'll draft it, or ask me to continue."（准备好创建第一个工件了吗？请描述该变更的核心内容，我将进行起草，或者指示我继续。）

**安全边界（Guardrails）**
- 先不要创建任何工件——仅展示说明
- 不要超出展示第一个工件模板的范围
- 若名称无效（非 kebab-case 格式），要求提供有效名称
- 若已存在同名变更，建议继续推进该变更
- 若使用非默认工作流，传入 --schema

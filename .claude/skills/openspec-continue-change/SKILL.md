---
name: openspec-continue-change
description: 通过创建下一个工件来继续推进 OpenSpec 变更。当用户希望推进变更、创建下一个工件或继续其工作流程时使用。当用户输入 "openspec continue" 或 "opsx continue" 时也可使用。
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: 需要 openspec CLI。
metadata:
  author: openspec
  version: "1.0"
  generatedBy: "1.13.2"
---

通过创建下一个工件来继续推进变更。

**Store 选择：** 如果用户指定了一个 store（store 是注册在本机上的独立 OpenSpec 仓库）或者工作内容位于某个 store 中，请运行 `openspec store list --json` 来发现已注册的 store id，然后在读取或写入规范（specs）和变更（changes）的命令（`new change`、`status`、`instructions`、`list`、`show`、`validate`、`archive`、`doctor`、`context`、`schemas`、`view`）后附加 `--store <id>`。一旦选定，在后续工作流程中应将 `--store <id>` 作为固定参数持续使用。下面列出的所有未指定范围的命令示例均为简写：在运行之前，请务必追加该选项。例如，应运行 `openspec status --change "<name>" --json --store "<id>"`，而不是下面展示的未指定范围的形式。其他命令不接受此选项。命令输出的提示信息中已包含该选项；在后续操作中请保持携带。如果未指定 store，命令将作用于最近的本地 `openspec/` 根目录。

**项目检查：** 这些步骤要求项目已经在使用 OpenSpec。在执行任何写入操作（`new change`、`archive`、`sync specs` 或编写工件文件）的第一步之前，请先确认项目是否具有根目录：运行 `openspec list --json`（在选择了 store 时附加 `--store <id>`，因为此时 store 即为根目录）并读取 `root` 字段。存在 root 对象表示项目已配置完毕。`"root": null` 表示未配置——当前不存在 `openspec/` 目录，执行写入操作（例如 `openspec new change`）会附带创建一个目录。该命令还会以非零状态码退出，这正是表示未初始化的结果，而非 CLI 故障，因此请直接解析 JSON，而不要重试或绕过处理。

有一种 `"root": null` 的情况与未初始化无关：当 `status` 错误信息以 `Declared in` 或 `Invalid store declaration in` 开头并指明了当前项目的 `openspec/config.yaml`（或 `config.yml`）时，说明项目通过其声明的 store 使用 OpenSpec，但本机无法解析该 store（store 未注册，或者 `store:` 行格式错误）。此时切勿将其视为未初始化并跳过以下分支：请在写入之前停止操作，并向用户展示该错误的 `message` 与 `fix`。

除此以外，若确实无 root，后续操作取决于进入本工作流的方式：

- **自动选择**：由你自行选择本工作流，用户并未提及 OpenSpec、未提及本技能名，也未运行对应的斜杠命令。此时应停止使用 OpenSpec，像未安装 OpenSpec 时一样正常回应用户需求。不要要求用户进行任何配置，也不要提及 OpenSpec 配置。
- **显式 OpenSpec 请求**：用户明确指明了 OpenSpec、提到了本技能名或运行了对应的斜杠命令。在写入前停止操作，并询问用户如何继续：配置当前项目（`openspec init`）、以已有 store 为目标（`--store <id>`），或者本次请求不使用 OpenSpec 继续进行。等待用户回应。

在这两种分支下，绝不要将创建根目录作为附带操作：除非用户明确要求，否则切勿运行 `openspec init`，切勿手动创建 `openspec/` 文件，也切勿让命令自动创建它。

**输入**：可选择指定变更名称。若省略，检查是否能从对话上下文中推断。若模糊或不明确，你必须提示用户选择可用的变更。

**步骤**

1. **选择变更**

   若提供了名称，直接使用。否则：
   - 从对话上下文中推断用户是否提及了某个变更
   - 若只有一个活跃变更，则自动选择
   - 若存在歧义，运行 `openspec list --json` 获取按最近修改时间排序的可用变更，并让用户选择一个

   提示时，展示按最近修改时间排序的前 3-4 个变更作为选项，显示：
   - 变更名称
   - 状态（例如 "0/5 tasks"、"complete"、"no tasks"）
   - 最近修改时间（来自 `lastModified` 字段）

   将最近修改的变更标记为 "(Recommended)"（推荐），因为这很可能是用户想要继续推进的变更。

   始终提示："Using change: <name>" 以及如何覆盖（例如 `$openspec-continue-change (Codex) or /openspec-continue-change (other agents) <other>`）。

2. **检查当前状态**
   ```bash
   openspec status --change "<name>" --json
   ```
   解析 JSON 以了解当前状态。响应包含：
   - `schemaName`：当前使用的流程 Schema（例如 "spec-driven"）
   - `artifacts`：工件数组及其状态（"done"、"skipped"、"ready"、"blocked"）
   - `isPlanningComplete`：布尔值，指示是否所有规划工件均已完成。旧版 CLI 将相同值以 `isComplete` 暴露。
   - `planningHome`、`changeRoot`、`artifactPaths` 和 `actionContext`：路径和范围上下文。使用这些信息，而不要假定本地仓库路径。

3. **根据状态执行操作**：

   ---

   **若所有规划工件均已完成（`isPlanningComplete: true` 或旧版 `isComplete: true`）**：
   - 祝贺用户
   - 展示最终状态，包括所使用的 schema
   - 建议："Planning is complete! You can now implement this change. Once implementation and any tracked work are complete, archive it."（规划已完成！你现在可以实现此变更。一旦实现及所有跟踪的工作完成，请将其归档。）
   - 停止（STOP）

   ---

   **若工件已准备好创建**（状态显示带有 `status: "ready"` 的工件）：
   - 从状态输出中选取第一个 `status: "ready"` 的工件
   - 获取其说明：
     ```bash
     openspec instructions <artifact-id> --change "<name>" --json
     ```
   - 解析 JSON。关键字段包括：
     - `context`：项目背景（针对你的约束——切勿包含在输出中）
     - `rules`：工件特定规则（针对你的约束——切勿包含在输出中）
     - `template`：用于输出文件的结构模板
     - `instruction`：特定于该 schema 的指导
     - `resolvedOutputPath`：写入工件的解析路径或模式
     - `dependencies`：需读取以获取上下文的已完成工件（带有 `skipped: true` 的条目没有文件——不要寻找它们）
     - `skipped`/`warning`：当变更声明了 skip_specs 且不得创建此工件时出现——选取另一个工件
   - **创建工件文件**：
     - 读取任何已完成的依赖文件以获取上下文——始终从磁盘重新读取，即使你在前面的对话中见过它们（用户可能编辑过它们）
     - 若 `instruction` 字段将创建委托给特定技能或命令，请调用它来生成工件，而不是自己编写文件，然后验证工件文件是否存在于 `resolvedOutputPath`
     - 否则使用 `template` 作为结构——填入各个章节
     - 在编写时将 `context` 和 `rules` 作为约束应用——但切勿将其复制到文件中
     - 写入说明中指定的 `resolvedOutputPath`。若其为 glob 模式，根据 schema 指导和变更上下文选择具体文件路径
   - 展示创建了什么以及当前解锁了什么
   - 创建单个工件后停止（STOP）

   ---

   **若没有工件处于就绪状态（全部处于 blocked 状态）**：
   - 在有效的 schema 下这不应该发生
   - 展示状态并建议检查潜在问题

4. **创建工件后，展示进度**
   ```bash
   openspec status --change "<name>"
   ```

**输出**

每次调用后，展示：
- 创建了哪个工件
- 正在使用的 Schema 工作流程
- 当前进度（N/M complete）
- 当前已解锁的工件
- 提示词："Want to continue? Just ask me to continue or tell me what to do next."

**工件创建指南**

工件类型及其用途取决于 schema。instructions 输出中的 `instruction` 字段是每个工件的权威指南——即使工件具有熟悉的名称（proposal.md、tasks.md 等），也应遵循该字段，因为自定义 schema 可能会为相同文件名定义不同的内容或流程。

若 `instruction` 字段指示你使用特定技能或命令来创建工件，请调用该技能或命令，而不是直接编写工件。

**安全边界（Guardrails）**
- 每次调用仅创建 1 个工件
- 在创建新工件之前始终读取依赖工件——从磁盘重新读取，不要从对话记忆中读取（自上次查看后文件可能已发生变更）
- 绝不跳过工件或乱序创建
- 若上下文不清晰，在创建前先询问用户
- 写入后在标记进度之前验证工件文件确实存在
- 使用 schema 的工件顺序，不要假定特定的工件名称
- **重要提示**：`context` 和 `rules` 是对你的约束，而不是文件内容
  - 切勿将 `<context>`、`<rules>`、`<project_context>` 块复制到工件中
  - 这些内容指导你编写什么，但绝不应出现在输出中

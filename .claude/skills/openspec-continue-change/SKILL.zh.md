通过创建下一个产物来继续处理更改。

**输入**：在 `/opsx:continue` 之后可选指定更改名称（例如 `/opsx:continue add-auth`）。如果省略，则检查是否可以从对话上下文中推断。如果模糊或不明确，您必须提示可用的更改。

**步骤**

1. **如果没有提供更改名称，提示进行选择**

   运行 `openspec list --json` 获取按最近修改时间排序的可用更改。然后使用 **AskUserQuestion 工具** 让用户选择要处理的更改。

   将最近修改的前 3-4 个更改作为选项呈现，显示：
   - 更改名称
   - 模式（如果存在，来自 `schema` 字段，否则为 "spec-driven"）
   - 状态（例如 "0/5 任务", "已完成", "无任务"）
   - 最近修改时间（来自 `lastModified` 字段）

   将最近修改的更改标记为 "(推荐)"，因为它很可能是用户想要继续的内容。

   **重要提示**：请勿猜测或自动选择更改。始终让用户选择。

2. **检查当前状态**
   ```bash
   openspec status --change "<name>" --json
   ```
   解析 JSON 以了解当前状态。响应包括：
   - `schemaName`：正在使用的模式（例如 "spec-driven"）
   - `artifacts`：产物数组及其状态（"done", "ready", "blocked"）
   - `isComplete`：布尔值，指示所有产物是否已完成

3. **基于状态采取行动**：

   ---

   **如果所有产物均已完成 (`isComplete: true`)**：
   - 祝贺用户
   - 显示包含所使用模式的最终状态
   - 建议：“所有产物已创建！您现在可以使用 `/opsx:apply` 实施此更改，或使用 `/opsx:archive` 将其归档。”
   - 停止

   ---

   **如果产物已准备好创建**（状态显示产物处于 `status: "ready"`）：
   - 从状态输出中选取第一个 `status: "ready"` 的产物
   - 获取其指令：
     ```bash
     openspec instructions <artifact-id> --change "<name>" --json
     ```
   - 解析 JSON。关键字段包括：
     - `context`：项目背景（对您的约束 - 不要包含在输出中）
     - `rules`：产物特定规则（对您的约束 - 不要包含在输出中）
     - `template`：用于输出文件的结构
     - `instruction`：模式特定指导
     - `outputPath`：产物的写入位置
     - `dependencies`：为获取上下文而需读取的已完成产物
   - **创建产物文件**：
     - 读取任何已完成的依赖文件以获取上下文
     - 使用 `template` 作为结构 - 填写其各个部分
     - 写作时将 `context` 和 `rules` 作为约束应用 - 但不要将它们复制到文件中
     - 写入指令中指定的输出路径
   - 显示已创建的内容以及现在已解锁的内容
   - 在创建 ONE 个产物后停止

   ---

   **如果没有产物准备就绪（全部被阻止）**：
   - 在有效的模式下不应发生这种情况
   - 显示状态并建议检查是否存在问题

4. **创建产物后显示进度**
   ```bash
   openspec status --change "<name>"
   ```

**输出**

每次调用后显示：
- 创建了哪个产物
- 正在使用的模式工作流
- 当前进度（N/M 已完成）
- 现在已解锁哪些产物
- 提示：“运行 `/opsx:continue` 创建下一个产物”

**产物创建指南**

产物类型及其目的取决于模式。使用指令输出中的 `instruction` 字段来了解要创建的内容。

常见的产物模式：

**spec-driven 模式** (proposal → specs → design → tasks)：
- **proposal.md**：如果不清楚，询问用户有关更改的信息。填写 Why（原因）、What Changes（有哪些更改）、Capabilities（能力）、Impact（影响）。
  - Capabilities 部分至关重要 - 列表中的每个 capability 都需要一个 spec 文件。
- **specs/<capability>/spec.md**：为 proposal 的 Capabilities 部分中列出的每个 capability 创建一个 spec（使用 capability 名称，而不是更改名称）。
- **design.md**：记录技术决策、架构和实施方法。
- **tasks.md**：将实施分解为带复选框的任务。

对于其他模式，请遵循 CLI 输出中的 `instruction` 字段。

**护栏**

- 每次调用仅创建 ONE 个产物
- 在创建新产物之前务必读取依赖产物
- 切勿跳过产物或不按顺序创建
- 如果上下文不明确，请在创建前询问用户
- 写入后，在标记进度前验证产物文件是否存在
- 使用模式的产物序列，不要假设特定的产物名称
- **重要提示**：`context` 和 `rules` 是对您的约束，而不是文件的内容
  - 不要将 `<context>`、`<rules>`、`<project_context>` 块复制到产物中
  - 这些指导您编写的内容，但不应出现在输出中

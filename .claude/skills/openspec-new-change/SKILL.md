---
name: openspec-new-change
description: Start a new OpenSpec change using the experimental artifact workflow. Use when the user wants to create a new feature, fix, or modification with a structured step-by-step approach.
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: "1.0"
  generatedBy: "1.3.0"
---

使用实验性的产物驱动方法开始新更改。

**输入**：`/opsx:new` 之后的参数是更改名称（kebab-case），或者是用户想要构建的内容描述。

**步骤**

1. **如果没有提供输入，询问他们想要构建什么**

   使用 **AskUserQuestion 工具**（开放式，无预设选项）询问：
   > "您想要进行什么更改？描述您想要构建或修复的内容。"

   根据他们的描述，推导出一个 kebab-case 名称（例如，“add user authentication” → `add-user-auth`）。

   **重要提示**：在不了解用户想要构建什么的情况下，请勿继续。

2. **确定工作流模式 (Schema)**

   除非用户明确要求不同的工作流，否则使用默认模式（省略 `--schema`）。

   **仅当用户提到以下内容时才使用不同的模式：**
   - 特定的模式名称 → 使用 `--schema <name>`
   - “显示工作流 (show workflows)”或“有哪些工作流 (what workflows)” → 运行 `openspec schemas --json` 并让他们选择

   **否则**：省略 `--schema` 以使用默认值。

3. **创建更改目录**
   ```bash
   openspec new change "<name>"
   ```
   仅当用户请求了特定工作流时才添加 `--schema <name>`。
   这将在 `openspec/changes/<name>/` 创建一个带有选定模式的脚手架更改。

4. **显示产物状态**
   ```bash
   openspec status --change "<name>"
   ```
   这将显示哪些产物需要创建，以及哪些已准备就绪（依赖项已满足）。

5. **获取第一个产物的指令**
   第一个产物取决于模式。检查状态输出以找到第一个状态为 "ready" 的产物。
   ```bash
   openspec instructions <first-artifact-id> --change "<name>"
   ```
   这将输出用于创建第一个产物的模板和上下文。

6. **停止并等待用户指令**

**输出**

完成上述步骤后，进行总结：
- 更改名称和位置
- 正在使用的模式/工作流及其产物序列
- 当前状态（0/N 个产物已完成）
- 第一个产物的模板
- 提示：“准备好创建第一个产物了吗？运行 `/opsx:continue`，或者直接描述此更改的内容，我将为您起草。”

**护栏**

- 此时不要创建任何产物 - 仅显示指令
- 不要超出显示第一个产物模板的范围
- 如果名称无效（不是 kebab-case），请求一个有效的名称
- 如果已存在具有该名称的更改，建议改用 `/opsx:continue`
- 如果使用非默认工作流，请传递 --schema

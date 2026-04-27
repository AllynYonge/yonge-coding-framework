提议新更改 - 一步创建更改并生成所有产物。

我将创建包含以下产物的更改：
- proposal.md (内容与原因)
- design.md (如何实现)
- tasks.md (实施步骤)

准备好实施时，请运行 /opsx:apply

---

**输入**：`/opsx:propose` 之后的参数是更改名称（kebab-case），或者是用户想要构建的内容描述。

**步骤**

1. **如果没有提供输入，询问他们想要构建什么**

   使用 **AskUserQuestion 工具**（开放式，无预设选项）询问：
   > "您想要进行什么更改？描述您想要构建或修复的内容。"

   根据他们的描述，推导出一个 kebab-case 名称（例如，“add user authentication” → `add-user-auth`）。

   **重要提示**：在不了解用户想要构建什么的情况下，请勿继续。

2. **创建更改目录**
   ```bash
   openspec new change "<name>"
   ```
   这将在 `openspec/changes/<name>/` 创建一个带有 `.openspec.yaml` 的脚手架更改。

3. **获取产物构建顺序**
   ```bash
   openspec status --change "<name>" --json
   ```
   解析 JSON 以获取：
   - `applyRequires`：实施前需要的产物 ID 数组（例如 `["tasks"]`）
   - `artifacts`：所有产物的列表及其状态和依赖关系

4. **按顺序创建产物，直到准备好实施**

   使用 **TodoWrite 工具** 跟踪产物的进度。

   按照依赖顺序循环遍历产物（首先是无挂起依赖关系的产物）：

   a. **对于每个处于 `ready` 状态（依赖关系已满足）的产物**：
      - 获取指令：
        ```bash
        openspec instructions <artifact-id> --change "<name>" --json
        ```
      - 指令 JSON 包括：
        - `context`：项目背景（对您的约束 - 不要包含在输出中）
        - `rules`：产物特定规则（对您的约束 - 不要包含在输出中）
        - `template`：用于输出文件的结构
        - `instruction`：此产物类型的模式特定指导
        - `outputPath`：产物的写入位置
        - `dependencies`：为获取上下文而需读取的已完成产物
      - 读取任何已完成的依赖文件以获取上下文
      - 使用 `template` 作为结构创建产物文件
      - 将 `context` 和 `rules` 作为约束应用 - 但不要将它们复制到文件中
      - 显示简要进度：“已创建 <artifact-id>”

   b. **继续直到所有 `applyRequires` 产物完成**
      - 创建每个产物后，重新运行 `openspec status --change "<name>" --json`
      - 检查 artifacts 数组中 `applyRequires` 中的每个产物 ID 是否具有 `status: "done"`
      - 当所有 `applyRequires` 产物完成后停止

   c. **如果产物需要用户输入**（上下文不明确）：
      - 使用 **AskUserQuestion 工具** 进行澄清
      - 然后继续创建

5. **显示最终状态**
   ```bash
   openspec status --change "<name>"
   ```

**输出**

完成所有产物后，进行总结：
- 更改名称 and 位置
- 已创建的产物列表及其简要说明
- 准备就绪状态：“所有产物已创建！准备好实施。”
- 提示：“运行 `/opsx:apply` 开始实施。”

**产物创建指南**

- 遵循每个产物类型的 `openspec instructions` 中的 `instruction` 字段
- 模式定义了每个产物应包含的内容 - 请遵循它
- 在创建新产物之前读取依赖产物以获取上下文
- 使用 `template` 作为输出文件的结构 - 填写其各个部分
- **重要提示**：`context` 和 `rules` 是对您的约束，而不是文件的内容
  - 不要将 `<context>`、`<rules>`、`<project_context>` 块复制到产物中
  - 这些指导您编写的内容，但不应出现在输出中

**护栏**

- 创建实施所需的所有产物（由模式的 `apply.requires` 定义）
- 在创建新产物之前务必读取依赖产物
- 如果上下文极不明确，请询问用户 - 但更倾向于做出合理的决定以保持动力
- 如果已存在具有该名称的更改，请询问用户是想要继续还是创建新更改
- 写入后，在继续下一步之前验证每个产物文件是否存在

---
name: openspec-bulk-archive-change
description: 一次性归档多个已完成的 OpenSpec 变更。在归档多个并行变更时使用。支持自动处理标准规范与功能模块冲突。当用户发出复数归档请求时也可使用——例如 "openspec bulk-archive"、"opsx bulk-archive"、"openspec archive all" 或 "openspec archive these changes"。
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: "1.0"
---

一次性归档多个已完成的 OpenSpec 变更。

**存储库（Store）选择：**如果用户指定了存储库（存储库是指在当前机器上注册的独立 OpenSpec 代码仓库）或当前工作位于其中，运行 `openspec store list --json` 来发现已注册的存储库 ID，然后在读取或写入规范及变更的命令（`new change`、`status`、`instructions`、`list`、`show`、`validate`、`archive`、`doctor`、`context`、`schemas`、`view`）后传入 `--store <id>`。一旦选定，在工作流的后续部分将 `--store <id>` 视为持久保留的参数。下文中所有未加限定范围的命令示例均为简写：在运行之前，请附加该标志。例如，应运行 `openspec status --change "<name>" --json --store "<id>"`，而不是下文所示的未限定形式。其他命令不接受该标志。命令打印的提示信息已带有该标志；请在后续操作中继续保留。如果不指定存储库，命令将在最近的本地 `openspec/` 根目录下执行。

**项目检查：** 写入前运行 `openspec list --json`，保留已选 `--store <id>`。即使退出码非零也要读 JSON。先处理错误，再判断 `root`。仅当 `root` 为对象时继续。

**错误恢复：** 对任一 OpenSpec 命令，`recovery: agent` 时按 `fix` 在授权范围内修复，说明操作并重试原命令。修复失败、权限不足或 `recovery: user` 时停止，展示 `message` 与 `fix`。

有一种 `"root": null` 与配置无关：当 `status` 错误消息以 `Declared in` 或 `Invalid store declaration in` 开头并指明本项目的 `openspec/config.yaml`（或 `config.yml`）时，说明该项目确实通过其声明的存储库使用了 OpenSpec，但当前机器无法解析该存储库（存储库未注册，或 `store:` 配置行格式错误）。切勿将其视为未初始化而跳过以下分支：在写入前停止操作，并向用户展示该错误的 `message` 与 `fix`。

否则，在没有根目录的情况下，后续操作取决于进入本工作流的方式：

- **自动选择**：由你自行选择本工作流，用户并未提及 OpenSpec、未提及本技能，也未运行其斜杠命令。停止使用 OpenSpec，按未安装 OpenSpec 的常规方式正常回答请求。不要要求用户进行任何配置，也不要提及 OpenSpec 配置。
- **显式 OpenSpec 请求**：用户指明了 OpenSpec、提及了本技能，或运行了其斜杠命令。在写入前停止操作，并询问用户后续如何处理：配置本项目（`openspec init`）、以用户已有的存储库为目标（`--store <id>`），或在本次请求中不使用 OpenSpec 继续进行。等待用户答复。

在这两个分支中，切勿顺带创建根目录：在用户明确要求之前不要运行 `openspec init`，不要手动创建 `openspec/` 文件，也不要让任何命令自动创建它。

**输入**：可指定变更名称列表（例如 `openspec-bulk-archive-change add-auth add-profile`）。若省略，列出所有活跃变更并让用户多选。
**提供的参数**：$@

**步骤**

1. **选择要归档的变更**

   若提供了名称列表，直接使用。否则：
   - 运行 `openspec list --json` 获取所有活跃变更
   - 展示变更清单（包含模式、任务完成状态）
   - 让用户多选要归档的变更（至少选择 1 个）

   若没有活跃变更，提示用户并停止。

   始终声明："批量归档 X 个变更：<name1>, <name2>, ..." 以及如何覆盖。

2. **加载批量归档输入**

   对每个选中的变更，运行：
   ```bash
   openspec instructions archive --change "<name>" --json
   ```
   保留已选 store。分别保存每个变更的返回值，结合 `context` 和 `operationGuidance` 判断。查询失败、缺失 `archive.mode` 或存在 `lifecycleError` 时报告原因和修复提示，阻塞该变更。其余变更继续。

3. **逐个归档**

   - **产出模式**（`archive.mode: outputs`）：按 `.openspec.yaml` 中的 `created` 从早到晚串行处理，以免覆盖共享产出。按 `archive.instruction` 指定的技能执行，PMCoder 使用 `pmcoder-archive-change`。传递名称、store 和步骤 2 的完整输入。由该技能独占前后置动作、目标冲突检查、移动、生成、校验及中断恢复。只有 `archive_state: done` 才算完成。不要再同步增量规范。
   - **内置模式**（`archive.mode: builtin`）：按所选变更的 `status --json` 检查工件、任务和目标目录。比较同一能力的增量规范，先厘清冲突和合并顺序，再依次调用 `openspec-archive-change`。传递步骤 2 的输入和已确认的顺序，由归档技能处理生命周期、规范同步和移动。暂停时等待用户决定。
   - 缺少对应技能时停止该项并指出所需技能。每个变更只处理一次。若归档失败，记录是否已移动、未完成的产出和恢复方式，再处理其余变更。

4. **显示批量结果**

   按变更列出归档模式、状态、实际路径和警告。单列失败、受阻或待恢复的变更，给出下一步。

---
name: openspec-verify-change
description: 验证实现是否与 OpenSpec 变更工件相匹配。当用户希望在归档前验证实现是否完整、正确且连贯时使用。当用户输入 "openspec verify" 或 "opsx verify" 时也可使用。
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: 需要 openspec CLI。
metadata:
  author: openspec
  version: "1.0"
  generatedBy: "1.13.2"
---

验证代码实现是否与变更工件（规范、任务、设计）相匹配。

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
   - 若存在歧义，运行 `openspec list --json` 获取可用变更并让用户选择一个

   提示时，展示 list 返回的所有活跃变更，包括带有 `status: "no-tasks"` 的变更。
   若可用，附带展示每个变更所使用的 schema。
   将带有未完成任务的变更标记为 "(In Progress)"。

   始终提示："Using change: <name>" 以及如何覆盖（例如 `$openspec-verify-change (Codex) or /openspec-verify-change (other agents) <other>`）。

2. **检查状态以了解 Schema**
   ```bash
   openspec status --change "<name>" --json
   ```
   解析 JSON 以了解：
   - `schemaName`：当前使用的工作流（例如 "spec-driven"）
   - `planningHome`、`changeRoot`、`artifactPaths` 和 `actionContext`：路径和范围上下文
   - 当前变更存在哪些工件

3. **获取规划上下文并载入工件**

   ```bash
   openspec instructions apply --change "<name>" --json
   ```

   此命令将返回变更目录、`contextFiles`（工件 ID -> 具体文件路径数组）、`taskTrackingConfigured`，以及从 schema 的 `apply.tracks` 配置所匹配且可读的每个具体文件中聚合得出的顶层 `tasks` 和 `progress`。从 `contextFiles` 读取所有可用的工件。

   将 apply 的 `state` 和 `instruction` 视为上下文，而非验证裁决。在验证过程中切勿实现任务或归档变更。

4. **初始化验证报告结构**

   创建包含三个维度的报告结构：
   - **完整性（Completeness）**：跟踪任务与规范覆盖度
   - **正确性（Correctness）**：跟踪需求实现与场景覆盖度
   - **连贯性（Coherence）**：跟踪设计依从性与代码模式一致性

   每个维度可以包含 CRITICAL、WARNING 或 SUGGESTION 级别的问题。

   验证仅供参考建议。尊重有意省略的内容，例如 `skip_specs: true`、可选的设计文档以及没有任务跟踪的 schema。切勿为了获得无缺陷的报告而强求或捏造可选或有意省略的工件。`Not verified`（未验证）描述的是本报告的局限，而非新的归档先决条件。归档流程保留其自身的检查与用户确认行为。

   将 schema 未定义的检查项，或 status 报告为有意跳过的工件标记为 **Not applicable**（不适用）。对于可读增量规范包含 REMOVED 或 RENAMED 需求但没有 ADDED 或 MODIFIED 需求的变更，其正确性检查也属于 **Not applicable**（见步骤 6）。将它们从跳过的检查计数和归档就绪度评估中排除。将 **Not verified** 仅保留给证据缺失或不可用的适用检查项。

   若对于适用检查项仅有任务证据可用，则仅验证任务完成情况，并将包括**代码模式一致性**在内的其余适用检查项标记为未验证，原因为 "Only task evidence available"（仅有任务证据可用）。

   若工件无法读取或不包含可用的需求、场景或设计决策，将受影响的检查项标记为未验证，并附带具体原因。继续进行其余证据支持的检查项，但仅部分检查的输入集不能算作完全验证的检查。缺失需求会影响 Spec Coverage 和 Requirement Implementation Mapping；缺失场景会影响 Scenario Coverage；缺失设计决策会影响 Design Adherence。

5. **验证完整性（Completeness）**

   **任务完成情况（Task Completion）**：
   - 若 `taskTrackingConfigured` 为 false，报告 **Task Completion** 为不适用。不要将空的 `tasks` 视作证据缺失。
   - 否则，使用顶层的 `tasks` 和 `progress` 字段。它们已聚合了由 `apply.tracks` 匹配的每个可读具体文件，不论跟踪工件的 ID 为何；不要从 `contextFiles` 键中推断跟踪。
   - 若 `unavailableTrackingFiles` 非空，将 **Task Completion** 标记为未验证，并包含每个不可用路径和原因。继续使用任何可读的任务证据，但不要从不完整的 `tasks` 和 `progress` 字段推断完成情况。
   - 若 `taskTrackingConfigured` 为 true 且 `tasks` 为空，将 **Task Completion** 标记为未验证，并记录来自 apply 的 `state` 和 `instruction` 的原因。仅凭非零总数不能确立可评估的任务描述。
   - 从 `progress` 报告已完成任务数对比总任务数。
   - 若 `progress.remaining` 大于 0：
     - 为列出的每个未完成任务添加 CRITICAL 问题。若剩余数量超过列出的未完成任务，也请报告没有描述的未勾选复选框，并建议添加描述并完成它们。切勿仅从列出的任务推断完成情况。
     - 建议："Complete task: <description>" 或 "Mark as done if already implemented"

   **规范覆盖度（Spec Coverage）**：
   - 若 status 将规范工件标记为由 `skip_specs: true` 跳过，或者 schema 没有定义规范工件，报告依赖规范的检查项为不适用。
   - 否则，`contextFiles` 以工件 ID 为键，且工件 ID 来自活跃的 schema。若 `contextFiles.specs` 缺失或为空，将 **Spec Coverage**、**Requirement Implementation Mapping** 和 **Scenario Coverage** 标记为未验证；切勿将其中任何一项视为无缺陷。
   - 若 `contextFiles.specs` 中存在增量规范：
     - 提取所有需求（标记为 "### Requirement:"，或在 `## RENAMED Requirements` 下列出的 `FROM:`/`TO:` 对），并记录每个需求所属的增量章节：`## ADDED`、`## MODIFIED`、`## REMOVED` 或 `## RENAMED Requirements`。章节决定了检查寻找的内容。
     - 针对每个 ADDED 或 MODIFIED 需求（对于 MODIFIED，检查增量中的文本，而非旧表述）：
       - 在代码库中搜索与需求相关的关键字
       - 评估实现是否可能已存在
     - 若 ADDED 或 MODIFIED 需求看似未实现：
       - 添加 CRITICAL 问题："Requirement not found: <requirement name>"
       - 建议："Implement requirement X: <description>"
     - 针对每个 REMOVED 需求，变更要求移除该行为，因此执行反向检查：
       - 在代码库中搜索已移除的行为。仅在 `openspec/` 工件、文档中匹配，或仅服务于迁移说明（Migration note）或 ADDED 需求的代码匹配，本身不能作为证据。报告任何仍提供已移除行为的代码路径，包括与 ADDED 需求共享的代码路径。
       - 未找到实现是符合预期的结果。绝不要将 REMOVED 需求报告为 "Requirement not found" 或建议实现它。
       - 若该行为仍然存在：
         - 添加 CRITICAL 问题："Removed requirement still implemented: <requirement name>"
         - 建议："Remove the remaining implementation at <file>:<lines>, following the requirement's Migration note if it has one"
     - 针对每个 RENAMED 条目（`FROM:`/`TO:`），名称改变但行为保留，因此检查 TO 需求的未变行为：
       - 不要将 FROM 名称报告为缺失，也不要要求对代码符号、标识符或文件名进行重命名。
       - 若 TO 名称也出现在 MODIFIED 下，其行为已在该处对照 MODIFIED 文本进行检查；在此跳过它。
       - 否则，在 `<planningHome.root>/openspec/specs/<capability-path>/spec.md` 处读取主规范中的基线需求，使用与增量规范相同的能力路径：读取 FROM 名称下的需求，或者仅当主规范已同步导致 FROM 名称缺失时读取 TO 名称下的需求。其正文和场景是 TO 需求保留行为的证据。
       - 在代码库中搜索该行为并评估其是否仍已实现。
       - 若其看似未实现：
         - 添加 CRITICAL 问题："Renamed requirement not found: <TO name>"
         - 建议："Restore the behavior of <TO name> (renamed from <FROM name>); a rename must not change behavior"
       - 若基线需求找不到或无法读取，将该条目的 **Spec Coverage** 标记为未验证并说明原因。绝不要将未检查的重命名计为通过。

6. **验证正确性（Correctness）**

   若增量规范可读且包含至少一个 REMOVED 或 RENAMED 需求但没有 ADDED 或 MODIFIED 需求（即变更仅移除或重命名需求），报告 **Requirement Implementation Mapping** 和 **Scenario Coverage** 为 **Not applicable**。Spec Coverage 下的 REMOVED 和 RENAMED 检查是此类变更的充分证据（每个 RENAMED 条目均已对照其基线行为进行了检查），因此不要将这两项检查标记为未验证。完全没有可解析需求的增量规范属于不可用证据，而非仅移除的变更：将这些检查标记为未验证。

   **需求实现映射（Requirement Implementation Mapping）**：
   - 针对来自增量规范的每个 ADDED 或 MODIFIED 需求（REMOVED 条目以及没有 MODIFIED 块的 RENAMED 条目已在 Spec Coverage 下处理完毕）：
     - 在代码库中搜索实现证据
     - 若找到，记录文件路径与行范围
     - 评估实现是否符合需求意图
     - 若检测到分歧：
       - 添加 WARNING："Implementation may diverge from spec: <details>"
       - 建议："Review <file>:<lines> against requirement X"

   **场景覆盖度（Scenario Coverage）**：
   - 针对增量规范中 ADDED 或 MODIFIED 需求下的每个场景（标记为 "#### Scenario:"）：
     - 检查代码中是否处理了相应条件
     - 检查是否存在覆盖该场景的测试
     - 若场景看似未覆盖：
       - 添加 WARNING："Scenario not covered: <scenario name>"
       - 建议："Add test or implementation for scenario: <description>"
   - 跳过 REMOVED 需求下的场景；该行为旨在被移除。

7. **验证连贯性（Coherence）**

   **设计依从性（Design Adherence）**：
   - 若 schema 未定义设计工件，报告 **Design Adherence** 为不适用。
   - 若 `contextFiles.design` 存在：
     - 提取关键决策（寻找诸如 "Decision:"、"Approach:"、"Architecture:" 的章节）
     - 验证实现是否遵循这些决策
     - 若检测到矛盾：
       - 添加 WARNING："Design decision not followed: <decision>"
       - 建议："Update implementation or revise design.md to match reality"
   - 否则，若 `contextFiles.design` 缺失或为空：将 **Design Adherence** 标记为未验证。在有其他支持工件的情况下，**Code Pattern Consistency** 仍会运行；仅有任务的情况仍限于任务完成。

   **代码模式一致性（Code Pattern Consistency）**：
   - 若无法识别实现变更，将 **Code Pattern Consistency** 标记为未验证并说明缺失证据。
   - 否则，审查新代码与项目模式的一致性
   - 检查文件命名、目录结构、编码风格
   - 若发现显著偏差：
     - 添加 SUGGESTION："Code pattern deviation: <details>"
     - 建议："Consider following project pattern: <example>"

8. **生成验证报告**

   **汇总记分卡**：
   ```markdown
   ## Verification Report: <change-name>

   ### Summary
   | Dimension    | Status           |
   |--------------|------------------|
   | Completeness | X/Y tasks, N reqs|
   | Correctness  | M/N reqs covered |
   | Coherence    | Followed/Issues  |
   ```

   在每个 Status 单元格中，报告运行的检查结果，并对每个跳过的检查项报告 `Not verified (<reason>)`。若某一维度中的所有检查均被跳过，以 `Not verified` 开头。绝不要将跳过的检查判定为通过。在最终评估中，将每个未验证或部分验证的检查均视作已跳过。在 N 中仅统计 ADDED 和 MODIFIED 需求，并分别报告 REMOVED 和 RENAMED 需求（例如 "1 removal confirmed, 1 rename verified"）。对于仅移除或重命名需求的变更，Correctness 单元格显示为 `Not applicable (no ADDED or MODIFIED requirements)`。

   **按优先级列出问题**：

   1. **CRITICAL**（归档前必须修复）：
      - 未完成的任务
      - 缺失的需求实现
      - 已移除的需求仍然被实现
      - 行为不再被实现的重命名需求
      - 每一项均附带具体的、可操作的建议

   2. **WARNING**（应当修复）：
      - 规范/设计分歧
      - 缺失的场景覆盖
      - 每一项均附带具体建议

   3. **SUGGESTION**（优化项）：
      - 代码模式不一致
      - 次要改进
      - 每一项均附带具体建议

   **最终评估**：
   - 若存在 CRITICAL 问题："X critical issue(s) found. Fix before archiving." 若有任何检查被跳过，同时列出每个跳过的检查及其原因。
   - 若无 CRITICAL 问题，存在一个或多个警告，且没有检查被跳过："No critical issues. Y warning(s) to consider. Ready for archive (with noted improvements)."
   - 若仅有建议且没有检查被跳过："No critical issues or warnings. Z suggestion(s) to consider. Ready for archive (with noted improvements)."
   - 若无任何问题且没有检查被跳过："All checks passed. Ready for archive."
   - 若有任何检查被跳过且无 CRITICAL 问题：不要声明就绪。应陈述 "No critical issues found in the checks that ran. <check(s)> not verified: <reason>." 并在非零时包含警告计数。
   - 在每次最终评估中，只要建议计数非零，均包含建议计数。

**验证启发式准则（Verification Heuristics）**

- **完整性**：关注客观清单项（复选框、需求列表）
- **正确性**：使用关键字搜索、文件路径分析、合理解释——不强求绝对确定性
- **连贯性**：寻找明显的矛盾不一致，不要吹毛求疵挑剔风格
- **误报处理**：不确定时，优先定为 SUGGESTION 而非 WARNING，定为 WARNING 而非 CRITICAL
- **可操作性**：每个问题必须有具体的建议，适当时附带文件/行号引用

**输出格式**

使用清晰的 Markdown 结构：
- 用于汇总记分卡的表格
- 按级别分组的问题列表（CRITICAL/WARNING/SUGGESTION）
- 格式为 `file.ts:123` 的代码引用
- 具体、可操作的建议
- 避免诸如 "consider reviewing" 之类的模糊建议

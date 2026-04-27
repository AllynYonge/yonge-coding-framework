在单个操作中归档多个已完成的更改。

此技能允许您批量归档更改，通过检查代码库以确定实际实施的内容，从而智能地处理 spec 冲突。

**输入**：无需输入（提示进行选择）

**步骤**

1. **获取活动更改**

   运行 `openspec list --json` 获取所有活动更改。

   如果不存在活动更改，通知用户并停止。

2. **提示进行更改选择**

   使用带有多选功能的 **AskUserQuestion 工具** 让用户选择更改：
   - 显示每个更改及其模式
   - 包含“所有更改”选项
   - 允许选择任意数量（1 个以上即可，2 个以上是典型用例）

   **重要提示**：请勿自动选择。始终让用户选择。

3. **批量验证 - 收集所有选定更改的状态**

   对于每个选定的更改，收集：

   a. **产物状态** - 运行 `openspec status --change "<name>" --json`
      - 解析 `schemaName` 和 `artifacts` 列表
      - 记录哪些产物处于 `done` 状态，哪些处于其他状态

   b. **任务完成情况** - 读取 `openspec/changes/<name>/tasks.md`
      - 统计 `- [ ]`（未完成）与 `- [x]`（已完成）的数量
      - 如果任务文件不存在，记为“无任务”

   c. **Delta specs** - 检查 `openspec/changes/<name>/specs/` 目录
      - 列出存在的 capability specs
      - 对于每个 spec，提取需求名称（匹配 `### Requirement: <name>` 的行）

4. **检测 spec 冲突**

   构建 `capability -> [涉及它的更改]` 的映射：

   ```
   auth -> [change-a, change-b]  <- 冲突（2 个及以上更改）
   api  -> [change-c]            <- 正常（仅 1 个更改）
   ```

   当 2 个及以上选定的更改具有针对相同 capability 的 delta spec 时，即存在冲突。

5. **以 Agent 方式解决冲突**

   **针对每个冲突**，调查代码库：

   a. **读取 delta specs**：从每个有冲突的更改中读取，了解每个更改声称添加/修改的内容

   b. **在代码库中搜索**：寻找实施证据：
      - 寻找实施每个 delta spec 中需求的早期代码
      - 检查相关的文件、函数或测试

   c. **确定解决方法**：
      - 如果实际只实施了一个更改 -> 仅同步该更改的 specs
      - 如果两者都已实施 -> 按时间顺序应用（旧的优先，新的覆盖）
      - 如果两者都未实施 -> 跳过 spec 同步，警告用户

   d. **记录解决方法**：针对每个冲突记录：
      - 应用哪个更改的 specs
      - 以何种顺序（如果两者都要应用）
      - 理由（在代码库中发现了什么）

6. **显示综合状态表**

   显示总结所有更改的表格：

   ```
   | 更改                | 产物   | 任务   | Specs   | 冲突      | 状态   |
   |---------------------|--------|--------|---------|-----------|--------|
   | schema-management   | 完成   | 5/5    | 2 delta | 无        | 就绪   |
   | project-config      | 完成   | 3/3    | 1 delta | 无        | 就绪   |
   | add-oauth           | 完成   | 4/4    | 1 delta | auth (!)  | 就绪*  |
   | add-verify-skill    | 剩余 1 | 2/5    | 无      | 无        | 警告   |
   ```

   对于冲突，显示解决方法：
   ```
   * 冲突解决方法：
     - auth spec：将应用 add-oauth 然后应用 add-jwt（两者都已实施，按时间顺序）
   ```

   对于未完成的更改，显示警告：
   ```
   警告：
   - add-verify-skill：1 个未完成的产物，3 个未完成的任务
   ```

7. **确认批量操作**

   使用 **AskUserQuestion 工具** 进行单次确认：

   - “归档 N 个更改？”并根据状态提供选项
   - 选项可能包括：
     - “归档所有 N 个更改”
     - “仅归档 N 个就绪更改（跳过未完成的）”
     - “取消”

   如果存在未完成的更改，请明确告知它们将带着警告被归档。

8. **为每个确认的更改执行归档**

   按照确定的顺序处理更改（遵循冲突解决方法）：

   a. **同步 specs**（如果存在 delta specs）：
      - 使用 openspec-sync-specs 方法（agent 驱动的智能合并）
      - 对于冲突，按解决后的顺序应用
      - 跟踪是否完成了同步

   b. **执行归档**：
      ```bash
      mkdir -p openspec/changes/archive
      mv openspec/changes/<name> openspec/changes/archive/YYYY-MM-DD-<name>
      ```

   c. **跟踪结果**：记录每个更改的归档情况：
      - 成功：归档成功
      - 失败：归档过程中出错（记录错误）
      - 跳过：用户选择不归档（如果适用）

9. **显示总结**

   显示最终结果：

   ```
   ## 批量归档完成

   已归档 3 个更改：
   - schema-management-cli -> archive/2026-01-19-schema-management-cli/
   - project-config -> archive/2026-01-19-project-config/
   - add-oauth -> archive/2026-01-19-add-oauth/

   已跳过 1 个更改：
   - add-verify-skill (用户选择不归档未完成的更改)

   Spec 同步总结：
   - 4 个 delta specs 已同步到主要 specs
   - 1 个冲突已解决（auth：按时间顺序应用了两者）
   ```

   如果存在任何失败：
   ```
   失败 1 个更改：
   - some-change：归档目录已存在
   ```

**冲突解决方法示例**

示例 1：仅实施了一个
```
冲突：specs/auth/spec.md 被 [add-oauth, add-jwt] 修改

正在检查 add-oauth：
- Delta 添加了 "OAuth Provider Integration" 需求
- 正在搜索代码库... 发现 src/auth/oauth.ts 实施了 OAuth 流程

正在检查 add-jwt：
- Delta 添加了 "JWT Token Handling" 需求
- 正在搜索代码库... 未发现 JWT 实施

解决方法：仅实施了 add-oauth。将仅同步 add-oauth 的 specs。
```

示例 2：两者都已实施
```
冲突：specs/api/spec.md 被 [add-rest-api, add-graphql] 修改

正在检查 add-rest-api（创建于 2026-01-10）：
- Delta 添加了 "REST Endpoints" 需求
- 正在搜索代码库... 发现 src/api/rest.ts

正在检查 add-graphql（创建于 2026-01-15）：
- Delta 添加了 "GraphQL Schema" 需求
- 正在搜索代码库... 发现 src/api/graphql.ts

解决方法：两者都已实施。将先应用 add-rest-api 的 specs，
然后应用 add-graphql 的 specs（按时间顺序，较新的优先）。
```

**成功时的输出**

```
## 批量归档完成

已归档 N 个更改：
- <change-1> -> archive/YYYY-MM-DD-<change-1>/
- <change-2> -> archive/YYYY-MM-DD-<change-2>/

Spec 同步总结：
- N 个 delta specs 已同步到主要 specs
- 无冲突（或：M 个冲突已解决）
```

**部分成功时的输出**

```
## 批量归档完成（部分）

已归档 N 个更改：
- <change-1> -> archive/YYYY-MM-DD-<change-1>/

已跳过 M 个更改：
- <change-2>（用户选择不归档未完成的更改）

失败 K 个更改：
- <change-3>：归档目录已存在
```

**无更改时的输出**

```
## 无可归档的更改

未发现活动更改。创建一个新更改以开始。
```

**护栏**

- 允许任意数量的更改（1 个以上即可，2 个以上是典型用例）
- 始终提示进行选择，严禁自动选择
- 尽早检测 spec 冲突，并通过检查代码库来解决
- 当两个更改都已实施时，按时间顺序应用 specs
- 仅在缺少实施时跳过 spec 同步（警告用户）
- 在确认之前显示清晰的每个更改的状态
- 对整个批次使用单次确认
- 跟踪并报告所有结果（成功/跳过/失败）
- 移动到归档时保留 .openspec.yaml
- 归档目录目标使用当前日期：YYYY-MM-DD-<name>
- 如果归档目标已存在，则该更改失败，但继续处理其他更改

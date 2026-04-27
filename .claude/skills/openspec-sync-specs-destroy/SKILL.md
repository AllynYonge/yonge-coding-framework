将 delta specs 从更改同步到主要 specs。

这是一次**由 agent 驱动**的操作——您将读取 delta specs，并直接编辑主要 specs 以应用这些更改。这允许智能合并（例如，在不复制整个需求的情况下添加场景）。

**输入**：在 `/opsx:sync` 之后可选指定更改名称（例如 `/opsx:sync add-auth`）。如果省略，则检查是否可以从对话上下文中推断。如果模糊或不明确，您必须提示可用的更改。

**步骤**

1. **如果没有提供更改名称，提示进行选择**

   运行 `openspec list --json` 获取可用更改。使用 **AskUserQuestion 工具** 让用户选择。

   显示具有 delta specs（位于 `specs/` 目录下）的更改。

   **重要提示**：请勿猜测或自动选择更改。始终让用户选择。

2. **查找 delta specs**

   在 `openspec/changes/<name>/specs/*/spec.md` 查找 delta spec 文件。

   每个 delta spec 文件包含以下章节：
   - `## ADDED Requirements` - 要添加的新需求
   - `## MODIFIED Requirements` - 对现有需求的更改
   - `## REMOVED Requirements` - 要删除的需求
   - `## RENAMED Requirements` - 要重命名的需求（格式为 FROM:/TO:）

   如果未发现 delta specs，通知用户并停止。

3. **对于每个 delta spec，将更改应用到主要 specs**

   对于每个在 `openspec/changes/<name>/specs/<capability>/spec.md` 具有 delta spec 的 capability：

   a. **读取 delta spec** 以了解预期的更改

   b. **读取主要 spec**，路径为 `openspec/specs/<capability>/spec.md`（可能尚不存在）

   c. **智能应用更改**：

      **ADDED Requirements:**
      - 如果主要 spec 中不存在该需求 → 添加它
      - 如果需求已存在 → 更新它以匹配（视为隐式的 MODIFIED）

      **MODIFIED Requirements:**
      - 在主要 spec 中找到该需求
      - 应用更改 - 这可以是：
        - 添加新场景（不需要复制现有场景）
        - 修改现有场景
        - 更改需求描述
      - 保留 delta 中未提及的场景/内容

      **REMOVED Requirements:**
      - 从主要 spec 中删除整个需求块

      **RENAMED Requirements:**
      - 找到 FROM 需求，重命名为 TO

   d. **创建新的主要 spec**（如果 capability 尚不存在）：
      - 创建 `openspec/specs/<capability>/spec.md`
      - 添加 Purpose（目的）部分（可以很简短，标记为 TBD）
      - 添加包含 ADDED 需求的 Requirements 部分

4. **显示总结**

   应用所有更改后，进行总结：
   - 更新了哪些 capability
   - 进行了哪些更改（添加/修改/删除/重命名的需求）

**Delta Spec 格式参考**

```markdown
## ADDED Requirements

### Requirement: New Feature
系统应当 (SHALL) 执行一些新操作。

#### Scenario: Basic case
- **当 (WHEN)** 用户执行 X
- **那么 (THEN)** 系统执行 Y

## MODIFIED Requirements

### Requirement: Existing Feature
#### Scenario: New scenario to add
- **当 (WHEN)** 用户执行 A
- **那么 (THEN)** 系统执行 B

## REMOVED Requirements

### Requirement: Deprecated Feature

## RENAMED Requirements

- FROM: `### Requirement: Old Name`
- TO: `### Requirement: New Name`
```

**核心原则：智能合并**

与程序化的合并不同，您可以应用**部分更新**：
- 要添加场景，只需在 MODIFIED 下包含该场景即可 - 不要复制现有场景
- delta 代表*意图*，而不是整体替换
- 使用您的判断力明智地合并更改

**成功时的输出**

```
## Specs 已同步：<change-name>

已更新主要 specs：

**<capability-1>**：
- 已添加需求："New Feature"
- 已修改需求："Existing Feature"（添加了 1 个场景）

**<capability-2>**：
- 已创建新的 spec 文件
- 已添加需求："Another Feature"

主要 specs 现在已更新。更改仍处于活动状态 - 实施完成后请进行归档。
```

**护栏**

- 在进行更改之前，读取 delta 和主要 specs
- 保留 delta 中未提及的现有内容
- 如果有任何不清楚的地方，请请求澄清
- 边做边显示您正在更改的内容
- 操作应该是幂等的 - 运行两次应产生相同的结果

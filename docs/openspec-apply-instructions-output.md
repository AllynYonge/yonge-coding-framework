# OpenSpec apply 指令拼接规则

> 结论来自实测（`openspec` 1.15.0）与源码对照：`src/commands/workflow/instructions.ts` 的 `generateApplyInstructions` / `printApplyInstructionsText`、`src/core/project-config.ts` 的 `loadOperationInputs`。
> 示例变更：`project-rename-copy`，schema：`pmcoder-spec-driven`。
> 实跑方式：仓库里 `tasks.md` 尚未生成，因此在 `/tmp` 复制一份 openspec 目录，分别造出 blocked / ready / all_done 三种状态实测。

## 一、输出形状

`openspec instructions apply` 走 `printApplyInstructionsText`，输出 **Markdown 报告**，与 artifact 指令的 XML 信封完全不同：没有 `<artifact>`、没有 `<template>`、没有 `<success_criteria>`。schema 的 `apply` 段没有 `template` 字段，`instruction` 只作为兜底文案使用。

## 二、实际拼接结果

### 2.1 blocked：tasks.md 尚未创建

```text
- Generating apply instructions...
## Apply: project-rename-copy
Schema: pmcoder-spec-driven

### ⚠️ Blocked

Missing artifacts: tasks
Not created yet, in build order: data-model, api-design, test-spec, tasks

### Context Files
- proposal: /…/openspec/changes/project-rename-copy/proposal.md
- impl-spec: /…/openspec/changes/project-rename-copy/specs/mixer-service-project/spec.md
- impl-spec: /…/openspec/changes/project-rename-copy/specs/mixer-view-project-list/spec.md

### Instruction
Cannot apply this change yet. Missing artifacts: tasks.
Not created yet, in build order: data-model, api-design, test-spec, tasks. Build the ones this change needs before applying - the schema says which are conditional.
Create each with `openspec instructions <artifact> --change project-rename-copy` (`openspec status --change project-rename-copy` shows what is left).

No project context or operation guidance configured.
```

### 2.2 ready：tasks.md 存在且有未完成任务

```text
## Apply: project-rename-copy
Schema: pmcoder-spec-driven

### Context Files
- proposal: /…/proposal.md
- impl-spec: /…/specs/x/spec.md
- data-model: /…/data-model.md
- api-design: /…/api-spec.md
- test-spec: /…/test-spec.md
- tasks: /…/tasks.md

### Progress
1/2 complete

### Tasks
- [x] 1.1 已完成
- [ ] 1.2 待办

### Instruction
调用 `pmcoder-subagent-apply-change`）按 `tasks.md` 推进实现。

### Project Context (required instruction input)
技术栈：TypeScript + Electron

### Operation Guidance (advisory)
- 每完成一个任务就勾选
```

末两块只在 `openspec/config.yaml` 配了 `context` / `operations.apply.guidance` 时出现；本项目未配置，所以实际只到 `### Instruction`，再加一行 `No project context or operation guidance configured.`。

### 2.3 all_done：复选框全部勾选

```text
### Progress
2/2 complete ✓

### Instruction
All tracked tasks are complete.
Review or verify the change as appropriate before archiving.
```

## 三、各块来源

| 块 | 数据来源 | 备注 |
|:---|:---|:---|
| `## Apply:` / `Schema:` | change 名 / schema 名 | 固定表头 |
| `### ⚠️ Blocked` | `state === 'blocked'` 且有缺失工件 | 只在 `apply.requires` 声明的产物文件不存在时出现 |
| `### ⚠️ Warnings` | 元数据异常 + 无 delta specs 检查 | 见第五节 |
| `### Context Files` | 所有**已存在**的工件 | 不只 `requires` 里的；每个工件一行，多个文件多行 |
| `### Progress` | `tracks` 指向文件里的复选框统计 | `all_done` 时后缀 `✓`；文件里一个复选框都没有时整块不出现 |
| `### Tasks` | 同一份文件的复选框逐条 | 无描述的裸 `- [ ]` 被过滤掉，但仍计入 Progress |
| `### Instruction` | 随状态切换的五个分支之一 | 见第四节 |
| `### Project Context` | `config.yaml` 的 `context` | 原文打印，不转义 |
| `### Operation Guidance` | `config.yaml` 的 `operations.apply.guidance[]` | 标注 advisory；与 schema 说明冲突时以 schema 为准 |

## 四、`apply.instruction` 只在一个分支生效

`apply.instruction` 是兜底文案，被五分支状态机覆盖，只有 `ready` 状态才原样输出：

| 状态 | 触发条件 | 实际输出的 `### Instruction` |
|:---|:---|:---|
| `blocked` | `apply.requires` 中某产物文件不存在 | `Cannot apply this change yet. Missing artifacts: …` + 构建顺序提示 + 补救命令 |
| `blocked` | `tracks` 指向的文件不存在 | `The tasks.md file is missing and must be created.` + 补救命令 |
| `blocked` | tasks 文件存在但无可读任务（空文件、只有标题、只有裸 `- [ ]`） | `The tasks.md file exists but contains no tasks to work on.` + 补救命令 |
| `all_done` | 复选框全部勾选且总数大于零 | `All tracked tasks are complete. Review or verify the change as appropriate before archiving.` |
| `ready` | 上述都不命中 | **schema.yaml 的 `instruction` 原文** |

因此只有任务清单存在、且还有未勾选项时，agent 才会看到 schema 里写的「调用 `pmcoder-subagent-apply-change` 按 `tasks.md` 推进实现」。

### `requires` 只做准入门槛

`apply.requires: [tasks]` 只检查 `tasks.md` 是否存在。`data-model`、`api-design`、`test-spec` 缺失不会阻断 apply，只出现在 `missingPrerequisites` 字段和 Blocked 块的「Not created in build order」提示里。设计意图：schema 里这些产物可能是条件性的，CLI 不替 agent 判断。

## 五、两个附带机制

### 无 delta specs 警告

变更没有 `specs/**/spec.md` 且未声明 `skip_specs: true` 时，额外插入：

```text
### ⚠️ Warnings

- This change has no delta specs and does not declare `skip_specs: true`, so `openspec validate <change>` fails on it. Write the delta specs before implementing (`openspec instructions impl-spec --change <change>`), or add `skip_specs: true` to …/.openspec.yaml if this change really changes no specified behavior.
```

只有当 apply 已过自身准入门槛时才检查；变更还没走到 tasks 时缺失的 specs 属于下一步而非警告。

### 不转义

`### Instruction` 与 `### Project Context` 都是原文直出。artifact 信封那套 `escapeEnvelopeTags` 在这里不生效，schema 里写什么就原样到 agent 眼前。

## 六、JSON 模式

`--json` 拆成字段，供技能精确取值：

```json
{
  "changeName": "project-rename-copy",
  "changeDir": "…/openspec/changes/project-rename-copy",
  "schemaName": "pmcoder-spec-driven",
  "contextFiles": {
    "proposal": ["…/proposal.md"],
    "impl-spec": ["…/specs/x/spec.md"],
    "data-model": ["…/data-model.md"],
    "api-design": ["…/api-spec.md"],
    "test-spec": ["…/test-spec.md"],
    "tasks": ["…/tasks.md"]
  },
  "progress": { "total": 2, "complete": 1, "remaining": 1 },
  "tasks": [
    { "id": "1", "description": "1.1 已完成", "done": true,  "sourcePath": "…/tasks.md", "line": 3 },
    { "id": "2", "description": "1.2 待办",   "done": false, "sourcePath": "…/tasks.md", "line": 4 }
  ],
  "taskTrackingConfigured": true,
  "state": "ready",
  "missingPrerequisites": ["impl-spec", "data-model", "api-design", "test-spec"],
  "instruction": "调用 `pmcoder-subagent-apply-change`）按 `tasks.md` 推进实现。",
  "root": { "path": "…", "source": "nearest" }
}
```

`missingArtifacts`、`warnings`、`context`、`operationGuidance`、`unavailableTrackingFiles` 无内容时字段整体不出现，不做空数组占位。

`skills/openspec-apply-change`、`skills/openspec-verify-change`、`skills/pmcoder-subagent-apply-change` 都只读 JSON。

## 七、当前 schema 的一处文案残留

`openspec/schemas/pmcoder-spec-driven/schema.yaml` 第 68 行：

```yaml
    调用 `pmcoder-subagent-apply-change`）按 `tasks.md` 推进实现。
```

句首的原文已被删改，右括号 `）` 留在原地。这句话会原样进入 agent 看到的 `### Instruction`。

## 重新生成

```bash
openspec instructions apply --change <change-name>
openspec instructions apply --change <change-name> --json
```

非 `--json` 模式下 `- Generating apply instructions...` 这行 spinner 写的是 **stdout**，会污染管道内容，且不在 stderr。要机器解析一律用 `--json`。
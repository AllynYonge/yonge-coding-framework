# OpenSpec 指令拼接规则：artifact 与 archive 的两种输出形状

> 结论来自实测（`openspec` 1.15.0）与源码对照：`src/commands/workflow/instructions.ts`、`src/core/artifact-graph/instruction-loader.ts`、`src/core/references.ts`。
> 示例变更：`project-rename-copy`，schema：`pmcoder-spec-driven`。

OpenSpec 的 `instructions` 命令有三条分流路径，输出形状互相独立：

| 命令 | 构造函数 | 输出形状 |
|:---|:---|:---|
| `openspec instructions <artifact-id>` | `printInstructionsText` | XML 风格信封（`<artifact>` 包裹 11 个块） |
| `openspec instructions apply` | `printApplyInstructionsText` | Markdown 报告（`## Apply:`） |
| `openspec instructions archive` | `printArchiveInstructionsText` | Markdown 报告（`## Archive Inputs:`） |

## 一、artifact 指令的实际拼接结果

`openspec instructions impl-spec --change project-rename-copy`（文本模式）实跑输出 165 行 / 6612 字节，块顺序固定，不可调整：

```text
- Generating instructions...          ← ora spinner，写 stdout
<artifact id="impl-spec" change="project-rename-copy" schema="pmcoder-spec-driven">

<task>
Create the impl-spec artifact for change "project-rename-copy".
功能实现单元规范与交互原型
</task>

<schemaDir>
/absolute/path/to/openspec/schemas/pmcoder-spec-driven
</schemaDir>

<dependencies>
Read the current contents of these files before creating this artifact (re-read them from disk even if you saw them earlier - they may have been edited):

<dependency id="proposal" status="done">
  <path>/…/openspec/changes/project-rename-copy/proposal.md</path>
  <description>业务与方案设计文档</description>
</dependency>
</dependencies>

<output>
Write to: /…/openspec/changes/project-rename-copy/specs/**/*.{md,html}
</output>

<instruction>
**CRITICAL**: 调用 `pmcoder-write-implspec` 技能为 `proposal.md### 5.1 实现单元`  中的每个实现单元创建实现规范（`specs/<unit-id>/spec.md` 及 `view` 单元的 `specs/<unit-id>/prototype.html`）。
</instruction>

<template>
<!-- Use this as the structure for your output file. Fill in the sections. -->
…templates/impl.md 全文（3133 字符，view 块 + service 块）…
</template>

<success_criteria>
<!-- To be defined in schema validation rules -->
</success_criteria>

<unlocks>
Completing this artifact enables: data-model, api-design, test-spec, tasks
</unlocks>

</artifact>
```

### 各块来源

| 块 | 数据来源 | 备注 |
|:---|:---|:---|
| `<artifact …>` 属性 | 产物 id / change 目录名 / `.openspec.yaml` 的 `schema` | 属性值对 `& < > "` 全转义 |
| `<warning>` | 依赖未完成、`skip_specs` 跳过、元数据异常 | 插在信封开头；`skip_specs` 时整份指令只剩 warning，不输出 task 与 template |
| `<task>` | 固定句式 + schema 的 `description` | `功能实现单元规范与交互原型` |
| `<schemaDir>` | `getSchemaDir()` 解析的绝对路径 | schema 未找到时整块不出现；内容为纯路径，与 JSON 的同名字段一致。用于引用 schema 目录下的资源（参考材料、脚本等） |
| `<project_context>` | `openspec/config.yaml` 的 `context` | 本项目未配置 → 整块不出现 |
| `<rules>` | `openspec/config.yaml` 的 `rules.<artifact-id>` | 本项目未配置 → 整块不出现 |
| `<dependencies>` | schema 的 `requires: [proposal]` | 展开为绝对路径；未完成时 `status="missing"`；`skip_specs` 依赖标为 `status="skipped"` 并明示没有文件可读 |
| `<output>` | `generates` + `changeDir` | 是 glob 时原样输出 `specs/**/*.{md,html}`，不展开成具体文件 |
| `<instruction>` | schema.yaml 中该工件的 `instruction` 原文 | 逐字保留，仅中和信封标签 |
| `<template>` | `templates/impl.md` 全文 | 前插一行 `<!-- Use this as the structure for your output file. Fill in the sections. -->` |
| `<success_criteria>` | 硬编码占位 | 永远是空的 TODO 注释，CLI 不填 |
| `<unlocks>` | 反向依赖计算 | 由 `requires` 反推：`data-model`、`api-design`、`test-spec`、`tasks` |

### 内容中和规则

任何块内若出现信封自己的 14 个标签名（`artifact`、`dependencies`、`dependency`、`description`、`instruction`、`output`、`path`、`project_context`、`rules`、`success_criteria`、`task`、`template`、`unlocks`、`warning`），会被替换为实体形式（`<template>` → `&lt;template&gt;`），防止内容伪造出有权威感的块。

只针对这组固定词汇，普通尖括号（`Result<T, E>`、`<details>`、`### Requirement: <name>`）原样保留。

### JSON 模式

`--json` 把这些块拆成字段，供技能精确取值：

```json
{
  "artifactId": "impl-spec",
  "changeName": "project-rename-copy",
  "schemaName": "pmcoder-spec-driven",
  "schemaDir": "/path/to/openspec/schemas/pmcoder-spec-driven",
  "changeDir": "…/openspec/changes/project-rename-copy",
  "planningHome": { "kind": "repo", "changesDir": "…/openspec/changes", "defaultSchema": "spec-driven" },
  "outputPath": "specs/**/*.{md,html}",
  "resolvedOutputPath": "…/openspec/changes/project-rename-copy/specs/**/*.{md,html}",
  "existingOutputPaths": ["…/specs/mixer-service-project/spec.md"],
  "description": "功能实现单元规范与交互原型",
  "instruction": "**CRITICAL**: 调用 `pmcoder-write-implspec` …",
  "template": "<3133 字符>",
  "dependencies": [{ "id": "proposal", "done": true, "path": "proposal.md", "description": "业务与方案设计文档" }],
  "unlocks": ["data-model", "api-design", "test-spec", "tasks"],
  "root": { "path": "…", "source": "nearest" }
}
```

本仓库的技能只走 JSON：`skills/pmcoder/SKILL.md` 按 `instruction` 判断负责技能，`skills/pmcoder-write-implspec/SKILL.md` 从 `template` 取骨架。

## 二、归档指令的拼接形状

`docs/archive-instructions.txt` 来自 `openspec instructions archive`，走 `printArchiveInstructionsText`，输出为 Markdown 报告：

```text
## Archive Inputs: <change>
### Project Context / ### Operation Guidance
### Archive Mode: outputs (schema: pmcoder-spec-driven)
- Schema directory / Specs root / Change root / Archive target
### Scripts              ← $MERGE / $BUILD / $CHECK_VIEW / $CHECK_SVC，{schemaDir} 已替换为绝对路径
### Archive Instruction (from schema)   ← schema.archive.instruction
### Outputs              ← 每个 output 一段：Generates / Expand / Template / Requires(present|missing) / When missing / Check / instruction
```

### 与 artifact 指令的关键差别

- **数据源不同**：归档读 `schema.archive.outputs`，与 `schema.artifacts` 是两套独立声明，互不影响。
- **占位符不填值**：`{module}`、`{unit-id}`、`{targetName}` 由 CLI 输出成独立的 `Expand:` 行，留给 agent 自行展开；artifact 指令的 `<output>` 则已拼好 changeDir 绝对路径。
- **有脚本解析**：`archive.scripts` 中的 `{schemaDir}` 在输出前替换成真实路径，agent 拿到的 `$MERGE`、`$BUILD` 可直接执行。
- **有存在性标注**：`Requires: impl-spec (present)` 是 CLI 对变更目录实际检查的结果，`missing` 时配合 `When missing: skip` 决定跳过还是生成。

## 三、实操注意

- 非 `--json` 模式下，`- Generating instructions...` 这行 spinner 写的是 **stdout**，直接喂管道会污染内容，且不在 stderr，`2>/dev/null` 去不掉。要机器解析一律用 `--json`。

## 重新生成示例

```bash
openspec instructions impl-spec --change project-rename-copy
openspec instructions impl-spec --change project-rename-copy --json
openspec instructions archive --change <change-name> --json > docs/archive-instructions.json
openspec instructions archive --change <change-name> > docs/archive-instructions.txt
```
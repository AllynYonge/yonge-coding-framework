# OpenSpec 共用上下文：一份内容注入所有工件的写法定

> 结论来自阅读源码（`openspec` 1.15.0）：`src/core/artifact-graph/types.ts`、`src/core/artifact-graph/instruction-loader.ts`、`src/core/project-config.ts`、`src/commands/workflow/instructions.ts`；YAML 锚点行为在本地实跑验证。

想在 proposal / specs / design / tasks 每个工件上都带同一段上下文时，**不要**在每个 artifact 里各抄一遍。OpenSpec 已经有一处专门负责"对所有工件生效"的位置。

## 一张表看清五种注入点

| 写在哪 | 字段 | 作用范围 | 源码依据 |
|:---|:---|:---|:---|
| `openspec/config.yaml` | `context:` | 所有工件 + apply + archive | `instruction-loader.ts` `generateInstructions()` 无条件赋值 |
| `openspec/config.yaml` | `rules.<artifact-id>:` | 只有该 artifact | `Object.hasOwn(projectConfig.rules, artifactId)` |
| `openspec/config.yaml` | `operations.apply/archive.guidance` | 只有 apply / archive 阶段 | `project-config.ts` `loadOperationInputs()` |
| `schema.yaml` 的 artifact 项 | `instruction:` | 只有该 artifact，不与别处共享 | `types.ts` `ArtifactSchema` |
| 每个 artifact 的指令信封 | `<schemaDir>绝对路径</schemaDir>`（JSON 的同名字段 `schemaDir`） | 所有工件，只给路径、不含内容 | `instructions.ts` `printInstructionsText()` |

关键点是 `context` 的注入逻辑没有按 artifact 过滤：

```ts
// src/core/artifact-graph/instruction-loader.ts
const configContext = projectConfig?.context?.trim() || undefined;
// ...
return {
  // ...
  context: configContext,   // 每个 artifact 都拿同一份
  rules: configRules,       // rules 才按 artifact 过滤
};
```

## 标准写法

```yaml
# openspec/config.yaml
schema: spec-driven

context: |
  Tech stack: TypeScript + PostgreSQL
  所有产物统一遵守：先读现有 spec 再动手；破坏性变更必须标注 BREAKING
```

这一段会以 `<project_context>` 信封渲染（文本模式），或作为 JSON 的 `context` 字段（`--json` 模式）：

```
<project_context>
<!-- This is background information for you. Do NOT include this in your output. -->
Tech stack: TypeScript + PostgreSQL
...
</project_context>
```

对应源码：`src/commands/workflow/instructions.ts` 的 `printInstructionsText()`。

几条需要注意的性质：

- **不进产物文件。** 各工作流模板里都写死了"不要抄 `<context>` / `<rules>` / `<project_context>`"，它是约束，不是内容。
- **有大小上限。** `MAX_CONTEXT_SIZE = 50 * 1024` 字节，超了会打印警告并整段忽略。
- **apply / archive 也吃同一份。** 两者走 `loadOperationInputs()`，渲染成 Markdown 的 `### Project Context (required instruction input)`。
- **优先级。** CLI `--schema` > 变更目录的 `.openspec.yaml` > 项目 `config.yaml` > 默认 `spec-driven`；但 `context` 只有项目配置这一个来源，没有变更级覆盖。

## 想要"比全局窄、又跨多个工件"的共享块

这种粒度 OpenSpec 没有"共享块"这种一等公民写法。三个可行路径，按推荐顺序排列。

### 方案一：YAML 锚点 + 别名

`schema.yaml` 是普通 YAML，`yaml` 库会展开别名（实跑确认）：

```yaml
artifacts:
  - id: proposal
    instruction: &shared |
      共享上下文正文……
      proposal 独有要求……
  - id: specs
    instruction: *shared
```

限制很实在：别名是**整段复制**，做不到"共享块 + 各自独有部分"拼接。如果独有部分各不相同，写出来比直接抄更难维护。共享内容本身是全局性质时，回到 `config.yaml` 的 `context` 更简单。

### 方案二：按工件逐个写 rules

如果这段内容其实是"必须遵守的约束"而不是"背景信息"，语义上属于 `rules`：

```yaml
rules:
  proposal:
    - 先读现有 spec 再动手
  specs:
    - 先读现有 spec 再动手
```

代价是重复。`rules` 的设计意图就是按工件区分，不要拿它当共享块用。

### 方案三：共享内容放进 schema 目录，用 `<schemaDir>` 指路（推荐）

OpenSpec 1.15.0 起，每个 artifact 的指令信封里都会带一个 `<schemaDir>` 块，内容是当前生效 schema 目录的绝对路径：

```xml
<schemaDir>
/path/to/openspec/schemas/my-workflow
</schemaDir>
```

`--json` 模式下对应同名顶层字段 `schemaDir`。这意味着共享内容可以**只写一份**放在 schema 目录里：

```text
openspec/schemas/my-workflow/
├── schema.yaml
├── templates/
└── reference/
    └── shared-context.md     ← 共享内容只存一份
```

每个 artifact 的 `instruction` 只写一句指路，不复制正文：

```yaml
artifacts:
  - id: proposal
    instruction: |
      动笔前先读 <schemaDir> 块给出的目录，
      再读该目录下的 reference/shared-context.md。
      然后按下方要求写 proposal。
  - id: specs
    instruction: |
      动笔前先读 <schemaDir> 块给出的目录，
      再读该目录下的 reference/shared-context.md。
      然后按下方要求写 spec delta。
```

注意 `<schemaDir>` 只是一个装着路径的块，没有 `<schemaDir>/xxx` 这种展开语法——它是让 agent 读到绝对路径后自己去拼。所有工件里这段指路文字长得一样，所以也可以再抽一次：用 YAML 锚点共享这段指令本身（只能共享一小段，不再是共享整篇正文）。

优点：

- 共享内容只有一份，改一处全部生效，没有 YAML 别名那种整段复制的维护负担。
- 不受 `config.yaml` 的 `context` 上限（50KB）约束，也不会被强制注入到用不上的工件里。
- `schema fork` 会把整个目录一起搬走，`<schemaDir>` 自动跟着变，路径不会失效。

限制：读文件是 agent 的动作，`<schemaDir>` 块本身不内联文件内容。如果希望内容**直接出现在提示词里**、不依赖 agent 去读，仍然要用 `config.yaml` 的 `context`。

## 一个静默失败点

不要在 `schema.yaml` 的 artifact 下自定义 `context:` 字段：

```yaml
artifacts:
  - id: proposal
    context: |        # ← 存不住
      这段不会生效
```

`ArtifactSchema` 是普通 `z.object()`，没有 `.strict()`，未知键会被**静默剥离**——不报错、不警告、不生效（已实跑验证 `safeParse` 返回 `{success: true, data: {id: 'x'}}`）。`openspec schema validate` 也查不出来，因为校验的对象是剥离之后的结果。

判断字段是否真的被支持，看 `src/core/artifact-graph/types.ts` 里的 schema 定义，不要凭直觉加。